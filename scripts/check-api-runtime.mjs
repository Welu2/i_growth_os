import { mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

// Load emitted JavaScript in plain Node, without Vite's import resolution.
// This catches deployment startup failures that source-level tests cannot see.
const root = resolve(import.meta.dirname, '..');
const output = await mkdtemp(join(tmpdir(), 'growth-api-check-'));
try {
  execFileSync(process.execPath, [join(root, 'node_modules/typescript/bin/tsc'), '-p', 'api/tsconfig.json', '--noEmit', 'false', '--outDir', output, '--rootDir', root], { cwd: root, stdio: 'inherit' });
  await writeFile(join(output, 'package.json'), JSON.stringify({ type: 'module' }));
  await symlink(join(root, 'node_modules'), join(output, 'node_modules'), 'junction');
  const entry = pathToFileURL(join(output, 'api/[...path].js')).href;
  const smokeTest = join(output, 'smoke.mjs');
  await writeFile(smokeTest, `
      import assert from 'node:assert/strict';
      import handler from ${JSON.stringify(entry)};
      process.env.SUPABASE_URL = 'https://fixture.supabase.co';
      process.env.SUPABASE_SERVICE_ROLE_KEY = 'sb_secret_fixture';
      process.env.ALLOWED_ORIGIN = 'https://growth.example';
      globalThis.fetch = async (url) => {
        const path = new URL(url).pathname;
        if (path === '/auth/v1/user') return Response.json({ id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' });
        if (path === '/rest/v1/rpc/reserve_growth_budget') return Response.json(true);
        if (path === '/rest/v1/growth_documents') return Response.json([]);
        throw new Error('Unexpected outbound request in runtime check');
      };
      const health = await handler.fetch(new Request('https://growth.example/api/health'));
      assert.equal(health.status, 200);
      assert.equal((await health.json()).protocol, 9);
      for (const [origin, token, status] of [
        ['https://growth.example', '', 401],
        ['https://foreign.example', 'Bearer fixture', 403],
        ['https://growth.example', 'Bearer fixture', 200],
      ]) {
        const response = await handler.fetch(new Request('https://growth.example/api/sync', {
          method: 'POST', headers: { Origin: origin, Authorization: token, 'Content-Type': 'application/json' },
          body: JSON.stringify({ protocol: 9, commands: [] }),
        }));
        assert.equal(response.status, status);
        const body = await response.json();
        if (status === 200) { assert.equal(body.protocol, 9); assert.deepEqual(body.accepted, []); }
      }
      for (const path of ['learning/discover', 'learning/plan', 'learning/ask', 'learning/course', 'learning/material', 'learning/revise', 'youtube/search']) {
        // Import each actual file-based deployment entry, not just the shared handler.
        const { default: nested } = await import('./api/' + path + '.js');
        for (const [origin, token, status] of [
          ['https://growth.example', '', 401],
          ['https://foreign.example', 'Bearer fixture', 403],
          ['https://growth.example', 'Bearer fixture', 400],
        ]) {
          const response = await nested.fetch(new Request('https://growth.example/api/' + path, {
            method: 'POST', headers: { Origin: origin, Authorization: token, 'Content-Type': 'application/json' },
            body: '{}',
          }));
          assert.equal(response.status, status, path);
          assert.equal(typeof (await response.json()).error, 'string');
        }
      }
      console.log('Compiled API runtime: health, authorization, origin, sync and nested route checks passed.');
    `);
  execFileSync(process.execPath, [smokeTest], { cwd: output, stdio: 'inherit' });
} finally {
  await rm(output, { recursive: true, force: true });
}
