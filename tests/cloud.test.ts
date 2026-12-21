import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearOwner, db, execute, getDocument, reconcile } from '../src/data/database';
import { initialState, type Command } from '../src/domain/model';
const fixture = vi.hoisted(() => ({ owner: 'user-a' as string | null, signUp: vi.fn(async () => ({ data: { session: {} }, error: null })) }));
vi.mock('@supabase/supabase-js', () => ({ createClient: () => ({ auth: { signUp: fixture.signUp, getSession: async () => ({ data: { session: fixture.owner ? { user: { id: fixture.owner }, access_token: 'test-token' } : null } }) } }) }));
let cloud: typeof import('../src/services/cloud');
beforeEach(async () => {
  vi.stubEnv('VITE_SUPABASE_URL', 'https://auth.example'); vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'public-test-key'); vi.stubEnv('VITE_API_URL', 'https://api.example');
  fixture.signUp.mockClear();
  vi.stubGlobal('navigator', { onLine: true }); fixture.owner = 'user-a';
  cloud = await import('../src/services/cloud');
  await db.documents.clear(); await db.outbox.clear();
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
const command = (): Command => ({ id: crypto.randomUUID(), at: Date.now(), action: { type: 'goal.add', id: crypto.randomUUID(), title: 'Private goal' } });
describe('account sync boundaries', () => {
  it.each([
    [500, 'A server error has occurred\nFUNCTION_INVOCATION_FAILED'],
    [502, '<html>Bad gateway</html>'],
    [200, '<html>Wrong route: application shell</html>'],
    [200, 'null'],
  ])('keeps pending progress when sync returns an invalid response (%s)', async (status, body) => {
    const c = command(); await execute('user-a', c);
    const before = await db.documents.get('user-a');
    vi.stubGlobal('fetch', vi.fn(async () => new Response(body, { status })));
    await expect(cloud.syncAccount('user-a')).rejects.toThrow('Your saved progress has not been replaced');
    expect(await db.documents.get('user-a')).toEqual(before);
    expect(await db.outbox.get(c.id)).toBeDefined();
  });
  it.each([undefined, 10, 8])('keeps queued changes intact on HTTP 426 and reports required protocol %s', async (requiredProtocol) => {
    const c = command(); await execute('user-a', c); const before = await db.documents.get('user-a');
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: 'Update required', requiredProtocol }, { status: 426 })));
    await expect(cloud.syncAccount('user-a')).rejects.toMatchObject({ name: 'SyncProtocolError', serverOlder: requiredProtocol === 8 });
    expect(await db.documents.get('user-a')).toEqual(before); expect(await db.outbox.get(c.id)).toBeDefined();
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ protocol: 9, state: before!.state, revision: 1, accepted: [c.id], rejected: [] })));
    await cloud.syncAccount('user-a'); expect(await db.outbox.get(c.id)).toBeUndefined();
    expect((await getDocument('user-a')).state.goals).toEqual(before!.state.goals);
  });
  it('preserves useful JSON service errors', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: 'Your session expired. Sign in again.' }, { status: 401 })));
    await expect(cloud.api('/sync', {})).rejects.toThrow('Your session expired');
  });
  it('discards private generated output if the account changes during a request', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { fixture.owner = 'user-b'; return Response.json({ privateAnswer: 'Only for user-a' }); }));
    await expect(cloud.api('/learning/ask', { question: 'My private topic' }, undefined, undefined, 'user-a')).rejects.toThrow('account changed');
  });
  it('never sends one account’s pending commands with another account’s token', async () => {
    await execute('user-a', command()); fixture.owner = 'user-b';
    const fetch = vi.fn(); vi.stubGlobal('fetch', fetch);
    await expect(cloud.syncAccount('user-a')).rejects.toThrow('account changed');
    expect(fetch).not.toHaveBeenCalled(); expect(await db.outbox.count()).toBe(1);
  });
  it('does not send private assistant context after switching accounts', async () => {
    fixture.owner = 'user-b'; const fetch = vi.fn(); vi.stubGlobal('fetch', fetch);
    const { requestAssistant } = await import('../src/services/assistant');
    await expect(requestAssistant({ topic: 'Private draft', minutes: 15, mode: 'next-step' }, new AbortController().signal, 'user-a')).rejects.toThrow('account changed');
    expect(fetch).not.toHaveBeenCalled();
  });
  it('does not recreate a cleared account when a sync response arrives late', async () => {
    const c = command(); await execute('user-a', c);
    vi.stubGlobal('fetch', vi.fn(async () => { await clearOwner('user-a'); return Response.json({ protocol: 9, state: initialState(), revision: 1, accepted: [c.id], rejected: [] }); }));
    await cloud.syncAccount('user-a');
    expect(await db.documents.get('user-a')).toBeUndefined(); expect(await db.outbox.count()).toBe(0);
  });
  it('does not acknowledge or reject another account’s outbox rows', async () => {
    const a = command(), b = command(); await execute('user-a', a); await execute('user-b', b);
    const doc = await getDocument('user-a');
    await reconcile('user-a', { ...doc, revision: 1 }, [b.id], [{ id: b.id, error: 'foreign rejection' }]);
    expect((await db.outbox.get(b.id))?.error).toBeUndefined(); expect(await db.outbox.get(b.id)).toBeDefined();
    await expect(reconcile('user-a', { ...doc, owner: 'user-b', revision: 2 }, [])).rejects.toThrow('mismatch');
  });
  it('rejects obsolete protocol responses without acknowledging pending work', async () => {
    const c = command(); await execute('user-a', c);
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ protocol: 4, state: initialState(), revision: 1, accepted: [c.id], rejected: [] })));
    await expect(cloud.syncAccount('user-a')).rejects.toMatchObject({ name: 'SyncProtocolError', serverOlder: true, requiredProtocol: 4 }); expect(await db.outbox.get(c.id)).toBeDefined();
  });
  it('checks the owner before queueing a purchase', async () => {
    await getDocument('user-a'); fixture.owner = 'user-b';
    await expect(cloud.purchaseOnline('user-a', { id: crypto.randomUUID(), at: Date.now(), action: { type: 'wallet.buy', item: 'fern' } })).rejects.toThrow('account changed');
    expect(await db.outbox.count()).toBe(0);
  });
});

describe('signup without sending email', () => {
  it.each([
    { mailer_autoconfirm: false, external: { email: true } },
    { external: { email: true } },
    { mailer_autoconfirm: true, external: { email: false } },
    { mailer_autoconfirm: true, external: { email: true }, disable_signup: true },
  ])('blocks signup when settings do not explicitly allow signup without email: %j', async (settings) => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json(settings)));
    await expect(cloud.signUpWithoutEmail('ada@example.test', 'test-password')).rejects.toMatchObject({ code: 'no_email_signup_unavailable' });
    expect(fixture.signUp).not.toHaveBeenCalled();
  });
  it('fails closed if auth settings cannot be checked', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 503 })));
    await expect(cloud.signUpWithoutEmail('ada@example.test', 'test-password')).rejects.toThrow();
    expect(fixture.signUp).not.toHaveBeenCalled();
  });
  it('uses ordinary password signup only after verifying auto-confirm is enabled', async () => {
    const fetcher = vi.fn(async () => Response.json({ mailer_autoconfirm: true, external: { email: true } }));
    vi.stubGlobal('fetch', fetcher);
    await cloud.signUpWithoutEmail('ada@example.test', 'test-password');
    expect(fixture.signUp).toHaveBeenCalledWith({ email: 'ada@example.test', password: 'test-password' });
    expect(fetcher.mock.calls).toHaveLength(1);
  });
});
