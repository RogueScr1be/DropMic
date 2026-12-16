import { describe, expect, it } from '@jest/globals';

import { EMAIL_OTP_LENGTH, isOtpComplete, sanitizeOtpInput } from './otp-input';

describe('otp input', () => {
  it('strips non-digits and caps at the configured length', () => {
    expect(sanitizeOtpInput('1234 5678')).toBe('12345678');
    expect(sanitizeOtpInput('12-34-56-78-99')).toBe('12345678');
    expect(sanitizeOtpInput('abc')).toBe('');
  });

  it('is complete only at exactly the configured length', () => {
    expect(isOtpComplete('1234567')).toBe(false);
    expect(isOtpComplete('12345678')).toBe(true);
    expect(isOtpComplete('123456', 6)).toBe(true);
    expect(EMAIL_OTP_LENGTH).toBe(8);
  });
});
