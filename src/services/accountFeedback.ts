export type AccountMode = 'signin' | 'signup';
export type AccountFields = { email: string; password: string; confirm: string };
export function validateAccount(mode: AccountMode, fields: AccountFields) {
  const errors: Partial<Record<keyof AccountFields, string>> = {};
  const email = fields.email.trim();
  if (!email) errors.email = 'Enter your email address.';
  else if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = 'Enter a valid email address, such as name@example.com.';
  if (!fields.password) errors.password = 'Enter your password.';
  else if (mode === 'signup' && fields.password.length < 8) errors.password = 'Use at least 8 characters.';
  else if (fields.password.length > 128) errors.password = 'Use no more than 128 characters.';
  if (mode === 'signup' && fields.confirm !== fields.password) errors.confirm = 'The passwords must match.';
  return errors;
}
export function accountFeedback(error: unknown) {
  const info = error && typeof error === 'object' ? error as { code?: string; status?: number; message?: string } : {};
  const emailLimited = info.code === 'over_email_send_rate_limit' || /email.*rate.*limit/i.test(info.message ?? '');
  if (emailLimited) return { limited: true, message: 'Account email settings need attention. Contact the app owner to enable signup without confirmation emails.' };
  if (info.status === 429 || info.code === 'over_request_rate_limit') return { limited: true, message: 'Too many requests. Please wait before trying again.' };
  const messages: Record<string, string> = {
    no_email_signup_unavailable: 'Account creation without email confirmation is not enabled yet. The app owner needs to turn off Confirm Email in Supabase. No signup request was sent.',
    invalid_credentials: 'The email or password is incorrect. Check both and try again.',
    email_not_confirmed: 'This account still needs approval in the account service. Contact the app owner; no confirmation email will be requested.',
    weak_password: 'Choose a stronger password with at least 8 characters, including letters, numbers and symbols.',
    user_already_exists: 'An account already uses this email. Sign in with your password.',
    email_address_invalid: 'This email address cannot be used. Check it and try again.',
    email_address_not_authorized: 'Email delivery is not available for this address yet. Contact the app owner.',
    signup_disabled: 'New account registration is currently unavailable. Existing accounts can still sign in.',
  };
  return { limited: false, message: messages[info.code ?? ''] ?? 'We could not complete this request. Check your connection and try again.' };
}
