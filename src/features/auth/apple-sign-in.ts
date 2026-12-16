import { AuthServiceError } from './auth-service';

export type AppleCredential = { identityToken: string | null };

export type AppleSignInDeps = {
  isAvailable: () => Promise<boolean>;
  randomNonce: () => string;
  sha256Hex: (value: string) => Promise<string>;
  requestCredential: (hashedNonce: string) => Promise<AppleCredential>;
  exchangeIdToken: (token: string, rawNonce: string) => Promise<{ session: unknown | null; error: { message?: string } | null }>;
};

/** True when the user dismissed Apple's sheet; callers treat this as a quiet no-op. */
export function isAppleCancel(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { code?: string }).code === 'ERR_REQUEST_CANCELED';
}

/**
 * Existing-account sign-in only. Apple receives the SHA-256 of the nonce and Supabase
 * the raw nonce, so a replayed identity token cannot be accepted. Returns false if
 * the user cancelled.
 */
export async function signInWithAppleFlow(deps: AppleSignInDeps): Promise<boolean> {
  if (!(await deps.isAvailable())) {
    throw new AuthServiceError('Sign in with Apple is not available on this device.');
  }
  const rawNonce = deps.randomNonce();
  let credential: AppleCredential;
  try {
    credential = await deps.requestCredential(await deps.sha256Hex(rawNonce));
  } catch (error) {
    if (isAppleCancel(error)) return false;
    throw new AuthServiceError('Sign in with Apple failed. Try again or use an email code.');
  }
  if (!credential.identityToken) {
    throw new AuthServiceError('Apple did not return an identity token. Try again or use an email code.');
  }
  const result = await deps.exchangeIdToken(credential.identityToken, rawNonce);
  if (result.error || !result.session) {
    throw new AuthServiceError(result.error?.message ?? 'Sign in with Apple failed. Try again or use an email code.');
  }
  return true;
}
