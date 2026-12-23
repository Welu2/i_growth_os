/** Only expose allow-listed quota categories and a bounded retry delay, never provider messages. */
export function geminiQuotaFeedback(raw: unknown) {
  const details = raw && typeof raw === 'object' && 'error' in raw && raw.error && typeof raw.error === 'object' && 'details' in raw.error && Array.isArray(raw.error.details) ? raw.error.details : [];
  let daily = false, zero = false, retrySeconds = 60;
  for (const detail of details.slice(0, 20)) {
    if (!detail || typeof detail !== 'object') continue;
    if (typeof detail.retryDelay === 'string' && /^\d+(\.\d+)?s$/.test(detail.retryDelay)) retrySeconds = Math.min(3600, Math.max(1, Math.ceil(parseFloat(detail.retryDelay))));
    if (Array.isArray(detail.violations)) for (const violation of detail.violations.slice(0, 20)) {
      if (!violation || typeof violation !== 'object') continue;
      daily ||= typeof violation.quotaId === 'string' && /perday|per_day/i.test(violation.quotaId);
      zero ||= violation.quotaValue === '0' || violation.quotaValue === 0;
    }
  }
  return { retrySeconds, message: zero
    ? 'Gemini reports no quota for this model on your project. Check its free-tier availability in Google AI Studio. Your saved work is unchanged.'
    : daily ? 'Gemini’s daily allowance is used up. Keep learning from saved lessons and retry after its daily reset. Your outline progress is kept.'
      : `Gemini’s rate limit was reached. Wait ${retrySeconds} seconds, then retry this step. Completed outline work is kept.` };
}
