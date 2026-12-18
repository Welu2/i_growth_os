// Values are deliberately never printed. Vercel builds must not silently disable accounts.
const required = ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY', 'VITE_API_URL', 'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'ALLOWED_ORIGIN', 'GEMINI_API_KEY', 'GEMINI_MODEL'];
const missing = required.filter((key) => !process.env[key]?.trim());
if (missing.length) {
  console.error(`Missing Vercel environment variables: ${missing.join(', ')}. See README: Vercel setup. Import them in Project Settings → Environment Variables, then redeploy.`);
  process.exit(1);
}
const url = (key) => { try { return new URL(process.env[key]); } catch { return null; } };
const supabase = url('SUPABASE_URL');
const frontend = url('VITE_SUPABASE_URL');
const origin = url('ALLOWED_ORIGIN');
if (!supabase || !frontend || supabase.protocol !== 'https:' || frontend.origin !== supabase.origin || !origin || origin.protocol !== 'https:' || origin.origin !== process.env.ALLOWED_ORIGIN || process.env.VITE_API_URL !== '/api') {
  console.error('Vercel setup needs matching HTTPS Supabase URLs, an exact HTTPS ALLOWED_ORIGIN, and VITE_API_URL=/api.');
  process.exit(1);
}
console.log('Vercel configuration is populated. Live connectivity still needs verification.');
