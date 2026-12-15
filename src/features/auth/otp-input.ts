/** Length of the numeric email code the Supabase project sends (Auth → Email → OTP length). Keep in step with `supabase/config.toml`. */
export const EMAIL_OTP_LENGTH = 8;

/** Keeps only digits and caps at the configured length, so a pasted "1234 5678" or a code with stray whitespace still lands cleanly. */
export function sanitizeOtpInput(raw: string, length: number = EMAIL_OTP_LENGTH): string {
  return raw.replace(/\D/g, '').slice(0, length);
}

export function isOtpComplete(code: string, length: number = EMAIL_OTP_LENGTH): boolean {
  return code.length === length && /^\d+$/.test(code);
}
