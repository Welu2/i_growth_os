import backend from '../worker/index.js';
import type { Env } from '../worker/platform.js';

/** Same authenticated backend on Vercel; only explicitly named server variables are passed. */
export default {
  fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    url.pathname = url.pathname.replace(/^\/api(?=\/|$)/, '') || '/';
    const env: Env = {
      SUPABASE_URL: process.env.SUPABASE_URL ?? '',
      SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY ?? '',
      ALLOWED_ORIGIN: process.env.ALLOWED_ORIGIN ?? '',
      GEMINI_API_KEY: process.env.GEMINI_API_KEY,
      GEMINI_MODEL: process.env.GEMINI_MODEL,
      YOUTUBE_API_KEY: process.env.YOUTUBE_API_KEY,
      AI_USER_DAILY_LIMIT: process.env.AI_USER_DAILY_LIMIT,
      AI_GLOBAL_DAILY_LIMIT: process.env.AI_GLOBAL_DAILY_LIMIT,
    };
    return backend.fetch(new Request(url, request), env);
  },
};
