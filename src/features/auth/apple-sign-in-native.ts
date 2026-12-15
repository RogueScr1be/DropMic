import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';

import { isSupabaseConfigured, supabase } from './auth-client';
import { signInWithAppleFlow } from './apple-sign-in';
import { AuthServiceError } from './auth-service';

/** Native wiring for the Sign in with Apple button (existing-account sign-in only). */
export function signInWithApple(): Promise<boolean> {
  if (!isSupabaseConfigured || !supabase) {
    throw new AuthServiceError('Account setup is not configured yet. Your recording remains on this device.');
  }
  const client = supabase;
  return signInWithAppleFlow({
    isAvailable: () => AppleAuthentication.isAvailableAsync(),
    randomNonce: () => Crypto.randomUUID(),
    sha256Hex: (value) => Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, value),
    requestCredential: (hashedNonce) =>
      AppleAuthentication.signInAsync({
        requestedScopes: [AppleAuthentication.AppleAuthenticationScope.EMAIL],
        nonce: hashedNonce,
      }),
    exchangeIdToken: async (token, rawNonce) => {
      const result = await client.auth.signInWithIdToken({ provider: 'apple', token, nonce: rawNonce });
      return { session: result.data.session, error: result.error };
    },
  });
}
