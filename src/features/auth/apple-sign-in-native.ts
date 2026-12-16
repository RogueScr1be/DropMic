import * as AppleAuthentication from 'expo-apple-authentication';

import { isSupabaseConfigured, supabase } from './auth-client';
import { signInWithAppleFlow } from './apple-sign-in';
import { AuthServiceError } from './auth-service';

/** Native wiring for the Sign in with Apple button (existing-account sign-in only). */
// expo-crypto's native module throws at import time on a build made before it was added, so load it lazily.
function loadCrypto(): typeof import('expo-crypto') {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('expo-crypto');
}

export function signInWithApple(): Promise<boolean> {
  if (!isSupabaseConfigured || !supabase) {
    throw new AuthServiceError('Account setup is not configured yet. Your recording remains on this device.');
  }
  const client = supabase;
  return signInWithAppleFlow({
    isAvailable: () => AppleAuthentication.isAvailableAsync(),
    randomNonce: () => loadCrypto().randomUUID(),
    sha256Hex: (value) => {
      const crypto = loadCrypto();
      return crypto.digestStringAsync(crypto.CryptoDigestAlgorithm.SHA256, value);
    },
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
