import * as AppleAuthentication from 'expo-apple-authentication';

import {
  clearPendingAuth,
  clearUnclaimedAttempt,
  getPendingAuth,
  getUnclaimedAttempt,
  savePendingAuth,
  type UnclaimedAttempt,
} from './auth-recovery';
import type { AuthCallbackPayload } from './auth-callback';
import { isSupabaseConfigured, supabase } from './auth-client';

export type OnboardingInput = {
  ageGateConfirmed: boolean;
  goals: string[];
  blockers: string[];
  freeTextGoal: string;
};

export class AuthServiceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AuthServiceError';
  }
}

function requireClient() {
  if (!isSupabaseConfigured || !supabase) {
    throw new AuthServiceError('Account setup is not configured yet. Your recording remains on this device.');
  }
  return supabase;
}

function throwIfError(error: { message?: string } | null) {
  if (error) {
    throw new AuthServiceError(error.message ?? 'Account setup failed.');
  }
}

export async function getSession() {
  const client = requireClient();
  const result = await client.auth.getSession();
  throwIfError(result.error);
  return result.data.session;
}

export async function completeAuthCallback(payload?: AuthCallbackPayload | null) {
  const client = requireClient();
  const currentSession = await getSession();

  if (!payload) {
    if (!currentSession) {
      throw new AuthServiceError('This verification link is invalid or expired.');
    }
    await assertConversionContinuity(currentSession);
    await clearPendingAuth();
    return currentSession;
  }

  if (currentSession?.access_token === payload.accessToken) {
    await assertConversionContinuity(currentSession);
    await clearPendingAuth();
    return currentSession;
  }

  const result = await client.auth.setSession({
    access_token: payload.accessToken,
    refresh_token: payload.refreshToken,
  });
  throwIfError(result.error);
  if (!result.data.session) {
    throw new AuthServiceError('This verification link is invalid or expired.');
  }
  await assertConversionContinuity(result.data.session);
  await clearPendingAuth();
  return result.data.session;
}

export async function ensureAnonymousSession() {
  const client = requireClient();
  const current = await client.auth.getSession();
  throwIfError(current.error);
  if (current.data.session) {
    return current.data.session;
  }

  const result = await client.auth.signInAnonymously();
  throwIfError(result.error);
  if (!result.data.session) {
    throw new AuthServiceError('Anonymous session was not created.');
  }
  return result.data.session;
}

export async function beginEmailConversion(email: string) {
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail.includes('@')) {
    throw new AuthServiceError('Enter a valid email address.');
  }
  const client = requireClient();
  const anonymousSession = await ensureAnonymousSession();
  const result = await client.auth.updateUser({ email: normalizedEmail });
  throwIfError(result.error);
  await savePendingAuth({
    intent: 'anonymous-conversion',
    email: normalizedEmail,
    anonymousUserId: anonymousSession.user.id,
    createdAt: Date.now(),
  });
}

export async function verifyEmailConversion(email: string, token: string) {
  const client = requireClient();
  const result = await client.auth.verifyOtp({ email: email.trim().toLowerCase(), token: token.trim(), type: 'email_change' });
  throwIfError(result.error);
  if (!result.data.session) {
    throw new AuthServiceError('The code was accepted but no session was returned.');
  }
  await assertConversionContinuity(result.data.session);
  await clearPendingAuth();
  return result.data.session;
}

export async function beginEmailSignIn(email: string) {
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail.includes('@')) {
    throw new AuthServiceError('Enter a valid email address.');
  }
  const client = requireClient();
  const result = await client.auth.signInWithOtp({
    email: normalizedEmail,
    options: { shouldCreateUser: false },
  });
  throwIfError(result.error);
  await savePendingAuth({
    intent: 'existing-sign-in',
    email: normalizedEmail,
    createdAt: Date.now(),
  });
}

export async function verifyEmailSignIn(email: string, token: string) {
  const client = requireClient();
  const result = await client.auth.verifyOtp({ email: email.trim().toLowerCase(), token: token.trim(), type: 'email' });
  throwIfError(result.error);
  if (!result.data.session) {
    throw new AuthServiceError('The code was accepted but no session was returned.');
  }
  await clearPendingAuth();
  return result.data.session;
}

/** Whether this device can present the Apple Sign In sheet at all (iOS 13+, and never on the Simulator's older iOS runtimes or on Android/web). Check this before offering the button. */
export async function isAppleSignInAvailable() {
  try {
    return await AppleAuthentication.isAvailableAsync();
  } catch {
    return false;
  }
}

/**
 * Links the signed-in Apple identity onto the CURRENT session rather than
 * starting a new one — same continuity goal as `beginEmailConversion`:
 * convert anonymous-with-local-attempts into a permanent account without
 * losing that user's id. Supabase's own conflict handling (an identity
 * already linked elsewhere) surfaces as `result.error`, not a silent
 * swap to a different account, so no extra continuity check is needed
 * here the way `assertConversionContinuity` covers the email OTP's
 * separate-round-trip gap.
 */
export async function beginAppleSignIn() {
  const client = requireClient();
  await ensureAnonymousSession();

  // expo-crypto's native module throws the instant it's required, unlike
  // expo-apple-authentication's own graceful (requireOptionalNativeModule)
  // fallback — a module-level `import` would crash every caller of this
  // whole file on any binary built before this module was linked in.
  // Loading it only here, once this function actually runs (which in
  // practice means isAppleSignInAvailable() already gated the button that
  // calls it), keeps that failure contained to this one call instead. A
  // plain `require` (not dynamic `import()`, which Jest only supports
  // behind an experimental flag this project doesn't enable) is lazy in
  // exactly the way that matters here: it isn't evaluated until this line
  // actually runs.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const Crypto: typeof import('expo-crypto') = require('expo-crypto');

  // Apple's nonce flow: a random value is generated here and its SHA-256
  // hash is what Apple actually sees; the ORIGINAL (unhashed) value is what
  // Supabase re-hashes and compares against the identity token's own nonce
  // claim, to prove this token was minted for this exact request.
  const rawNonce = Crypto.randomUUID();
  const hashedNonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, rawNonce);

  let credential: AppleAuthentication.AppleAuthenticationCredential;
  try {
    credential = await AppleAuthentication.signInAsync({
      nonce: hashedNonce,
      requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME, AppleAuthentication.AppleAuthenticationScope.EMAIL],
    });
  } catch (appleError) {
    const code = appleError && typeof appleError === 'object' && 'code' in appleError ? String((appleError as { code: unknown }).code) : null;
    if (code === 'ERR_REQUEST_CANCELED') {
      // The user dismissed Apple's own sheet — not a failure to surface.
      return null;
    }
    throw new AuthServiceError('Sign in with Apple was not completed. Try again.');
  }

  if (!credential.identityToken) {
    throw new AuthServiceError('Apple did not return a sign-in token. Try again.');
  }

  const result = await client.auth.linkIdentity({
    nonce: rawNonce,
    provider: 'apple',
    token: credential.identityToken,
  });
  throwIfError(result.error);
  if (!result.data.session) {
    throw new AuthServiceError('Apple sign-in was accepted but no session was returned.');
  }
  await clearPendingAuth();
  return result.data.session;
}

export function isDevTestLoginEnabled() {
  const devTestLoginEnabled =
    __DEV__ &&
    process.env.EXPO_PUBLIC_DROPMIC_DEV_TEST_LOGIN === '1';
  return devTestLoginEnabled;
}

export async function signInWithDevTestAccount(email: string, password: string) {
  if (!isDevTestLoginEnabled()) {
    throw new AuthServiceError('Development test login is unavailable.');
  }
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail.includes('@') || password.length === 0) {
    throw new AuthServiceError('Enter the development test account credentials.');
  }
  const client = requireClient();
  const result = await client.auth.signInWithPassword({ email: normalizedEmail, password });
  if (result.error) {
    throw new AuthServiceError('Development test login failed. Check the credentials.');
  }
  if (!result.data.session || result.data.session.user.is_anonymous !== false) {
    throw new AuthServiceError('The development test account must be a permanent account.');
  }
  await clearPendingAuth();
  return result.data.session;
}

export async function saveOnboarding(input: OnboardingInput) {
  if (!input.ageGateConfirmed || input.goals.length === 0 || input.blockers.length === 0) {
    throw new AuthServiceError('Choose your age confirmation, at least one goal, and one blocker.');
  }
  const client = requireClient();
  const session = await getSession();
  if (!session?.user) {
    throw new AuthServiceError('Your session expired. Start account setup again.');
  }
  const now = new Date().toISOString();
  const profile = await client.from('profiles').upsert({
    user_id: session.user.id,
    age_gate_confirmed_at: now,
    updated_at: now,
  });
  throwIfError(profile.error);
  const preferences = await client.from('speaking_preferences').upsert({
    user_id: session.user.id,
    goals: input.goals,
    blockers: input.blockers,
    free_text_goal: input.freeTextGoal.trim() || null,
    updated_at: now,
  });
  throwIfError(preferences.error);
  const completed = await client.from('profiles').update({ onboarding_completed_at: now, updated_at: now }).eq('user_id', session.user.id);
  throwIfError(completed.error);
}

export async function claimUnclaimedAttempt(attempt?: UnclaimedAttempt | null) {
  const client = requireClient();
  const session = await getSession();
  if (!session?.user) {
    throw new AuthServiceError('Your session expired. Your local take is still recoverable.');
  }
  const localAttempt = attempt ?? (await getUnclaimedAttempt());
  if (!localAttempt) {
    return false;
  }
  const result = await client
    .from('attempts')
    .upsert(
      {
        owner_id: session.user.id,
        client_attempt_id: localAttempt.clientAttemptId,
        topic_id: localAttempt.topicId,
        selected_duration_seconds: localAttempt.selectedDurationSeconds,
        completed_duration_seconds: localAttempt.completedDurationSeconds,
        completed_at: localAttempt.completedAt,
        audio_retained: false,
      },
      { onConflict: 'client_attempt_id' },
    )
    .select('id')
    .single();
  throwIfError(result.error);
  if (!result.data?.id) {
    throw new AuthServiceError('The attempt was saved without a server identity. Try again.');
  }
  await clearUnclaimedAttempt();
  return result.data.id;
}

export async function getOwnedAttemptId(clientAttemptId: string) {
  const client = requireClient();
  const session = await getSession();
  if (!session?.user || session.user.is_anonymous) {
    return null;
  }
  const result = await client
    .from('attempts')
    .select('id')
    .eq('client_attempt_id', clientAttemptId)
    .eq('owner_id', session.user.id)
    .maybeSingle();
  throwIfError(result.error);
  return typeof result.data?.id === 'string' ? result.data.id : null;
}

export async function claimChallengeAttempt(attempt: UnclaimedAttempt, challengeToken: string) {
  const client = requireClient();
  const session = await getSession();
  if (!session?.user) {
    throw new AuthServiceError('Your session expired. Your local response is still recoverable.');
  }
  const result = await client.rpc('claim_challenge_attempt', {
    p_client_attempt_id: attempt.clientAttemptId,
    p_topic_id: attempt.topicId,
    p_selected_duration_seconds: attempt.selectedDurationSeconds,
    p_completed_duration_seconds: attempt.completedDurationSeconds,
    p_completed_at: attempt.completedAt,
    p_challenge_token: challengeToken,
  });
  throwIfError(result.error);
  const payload = result.data as { status?: unknown; attempt_id?: unknown } | null;
  if (payload?.status === 'creator_cannot_accept') {
    throw new AuthServiceError('You cannot respond to your own challenge.');
  }
  if (payload?.status !== 'claimed' || typeof payload.attempt_id !== 'string') {
    throw new AuthServiceError('This challenge response could not be saved. The challenge may have expired.');
  }
  await clearUnclaimedAttempt();
  return payload.attempt_id;
}

export async function signOut() {
  const client = requireClient();
  const result = await client.auth.signOut({ scope: 'local' });
  throwIfError(result.error);
  await clearPendingAuth();
}

export async function deleteAccount() {
  const client = requireClient();
  const result = await client.rpc('delete_my_account');
  throwIfError(result.error);
  await clearUnclaimedAttempt();
  await clearPendingAuth();
  await client.auth.signOut({ scope: 'local' });
}

async function assertConversionContinuity(session: { user?: { id?: string } } | null) {
  const pendingAuth = await getPendingAuth();
  if (pendingAuth?.intent !== 'anonymous-conversion' || !pendingAuth.anonymousUserId) {
    return;
  }
  if (session?.user?.id === pendingAuth.anonymousUserId) {
    return;
  }
  throw new AuthServiceError(
    'That email belongs to an existing account. Use the returning-user sign-in path before recording a new Drop; this saved take stays on this device.',
  );
}
