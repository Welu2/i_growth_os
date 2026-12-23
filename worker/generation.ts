import { z } from 'zod';
import { HttpError, positiveLimit, reserve, supabase, type Env } from './platform.js';
import { geminiQuotaFeedback } from './quotaFeedback.js';

const cooldowns = new Map<string, { until: number; message: string }>();

/** All AI routes share the same atomic allowance and expiring concurrency lease. */
export async function generateContent(request: Request, env: Env, user: string, instruction: string, context: unknown, schema: unknown, maxOutputTokens = 5000, tools?: unknown[]) {
  if (!env.GEMINI_API_KEY || !env.GEMINI_MODEL || !/^[a-zA-Z0-9.-]+$/.test(env.GEMINI_MODEL)) throw new HttpError(503, 'Live AI is not configured. Your saved practice is still available.');
  if (request.signal.aborted) throw new HttpError(408, 'Request cancelled.');
  const quotaKey = JSON.stringify([env.GEMINI_API_KEY, env.GEMINI_MODEL]);
  for (const [key, cooldown] of cooldowns) if (cooldown.until <= Date.now()) cooldowns.delete(key);
  const cooldown = cooldowns.get(quotaKey);
  if (cooldown) throw new HttpError(429, cooldown.message);
  const requestId = crypto.randomUUID();
  if (await supabase(env, '/rest/v1/rpc/claim_growth_ai_slot', 'POST', { p_owner: user, p_request: requestId }) !== true) throw new HttpError(429, 'An AI request is already running. Please try again shortly.');
  const controller = new AbortController();
  const abort = () => controller.abort();
  request.signal.addEventListener('abort', abort);
  const timer = setTimeout(abort, maxOutputTokens > 5000 ? 35_000 : 18_000);
  try {
    if (request.signal.aborted) throw new HttpError(408, 'Request cancelled.');
    await reserve(env, user, 'ai', positiveLimit(env.AI_USER_DAILY_LIMIT, 10, 100), positiveLimit(env.AI_GLOBAL_DAILY_LIMIT, 100, 10000));
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${env.GEMINI_MODEL}:generateContent`, {
      method: 'POST', signal: controller.signal, headers: { 'Content-Type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
      redirect: 'manual',
      body: JSON.stringify({ ...(tools ? { tools } : {}), systemInstruction: { parts: [{ text: instruction }] }, contents: [{ role: 'user', parts: [{ text: typeof context === 'string' ? context : JSON.stringify(context) }] }], generationConfig: { ...(schema ? { responseMimeType: 'application/json', responseSchema: schema } : {}), maxOutputTokens, temperature: 0.2 } }),
    });
    if (tools && response.status === 400) throw new HttpError(503, 'Web research is unavailable for the configured AI model. The app owner must configure a model with URL Context support.');
    if (response.status === 404) throw new HttpError(503, 'The configured AI model is unavailable. The app owner needs to update GEMINI_MODEL.');
    if (response.status === 429) {
      const feedback = geminiQuotaFeedback(await response.json().catch(() => undefined));
      if (cooldowns.size >= 20) cooldowns.delete(cooldowns.keys().next().value!);
      cooldowns.set(quotaKey, { until: Date.now() + feedback.retrySeconds * 1000, message: feedback.message });
      throw new HttpError(429, feedback.message);
    }
    if (!response.ok) throw new HttpError(503, 'Gemini is temporarily unavailable. Your saved work is unchanged. Try again later.');
    const reader = response.body?.getReader();
    if (!reader) throw new HttpError(502, 'Empty AI response.');
    let size = 0; const chunks: Uint8Array[] = [];
    for (;;) { const { value, done } = await reader.read(); if (done) break; size += value.byteLength; if (size > (maxOutputTokens > 5000 ? 131072 : 65536)) { await reader.cancel(); throw new HttpError(502, 'AI output exceeded its limit.'); } chunks.push(value); }
    const bytes = new Uint8Array(size); let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
    const provider = z.object({ candidates: z.array(z.object({ finishReason: z.string(), content: z.object({ parts: z.array(z.object({ text: z.string().optional(), thought: z.boolean().optional() })) }), urlContextMetadata: z.unknown().optional() })).min(1) }).parse(JSON.parse(new TextDecoder().decode(bytes)));
    const candidate = provider.candidates[0];
    if (candidate.finishReason !== 'STOP') throw new HttpError(502, 'AI output was incomplete. Try fewer days or simpler sources.');
    return { text: candidate.content.parts.filter((p) => !p.thought).map((p) => p.text ?? '').join(''), urlContextMetadata: candidate.urlContextMetadata };
  } catch (error) {
    if (controller.signal.aborted) throw new HttpError(504, 'The AI request timed out or was cancelled. Your saved course is unchanged; retry this step.');
    throw error;
  } finally {
    clearTimeout(timer); request.signal.removeEventListener('abort', abort);
    await supabase(env, '/rest/v1/rpc/release_growth_ai_slot', 'POST', { p_owner: user, p_request: requestId }).catch(() => undefined);
  }
}

export async function generateJson(request: Request, env: Env, user: string, instruction: string, context: unknown, schema: unknown, maxOutputTokens = 5000): Promise<unknown> {
  const result = await generateContent(request, env, user, instruction, context, schema, maxOutputTokens);
  try { return JSON.parse(result.text); } catch { throw new HttpError(502, 'The AI returned unreadable material. Retry this step; your saved course is unchanged.'); }
}
