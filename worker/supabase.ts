/** Secret API keys are not JWTs; only legacy service-role keys use Bearer auth. */
export function adminHeaders(key: string): Record<string, string> {
  return { apikey: key, 'Content-Type': 'application/json', ...(key.startsWith('sb_secret_') ? {} : { Authorization: `Bearer ${key}` }) };
}

/** Format check only. Supabase still authenticates the actual credential on every request. */
export function backendKeyReady(key: string | undefined): boolean {
  if (!key) return false;
  if (key.startsWith('sb_secret_')) return key.length > 10;
  try {
    const payload = key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(payload)).role === 'service_role';
  } catch { return false; }
}
