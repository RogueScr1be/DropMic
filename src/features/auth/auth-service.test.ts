import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

/* eslint-disable import/first */

const mockSession = { user: { id: 'user-1' }, access_token: 'token' };
const mockSupabase: any = {
  auth: {
    getSession: jest.fn(),
    signInAnonymously: jest.fn(),
    signInWithPassword: jest.fn(),
    updateUser: jest.fn(),
    setSession: jest.fn(),
    verifyOtp: jest.fn(),
    signInWithOtp: jest.fn(),
    signOut: jest.fn(),
    linkIdentity: jest.fn(),
  },
  from: jest.fn(),
  rpc: jest.fn(),
};

jest.mock('./auth-client', () => ({ isSupabaseConfigured: true, supabase: mockSupabase }));

const mockAppleSignInAsync = jest.fn<(options: unknown) => Promise<any>>();
const mockAppleIsAvailableAsync = jest.fn<() => Promise<boolean>>();
jest.mock('expo-apple-authentication', () => ({
  AppleAuthenticationScope: { EMAIL: 1, FULL_NAME: 0 },
  isAvailableAsync: () => mockAppleIsAvailableAsync(),
  signInAsync: (options: unknown) => mockAppleSignInAsync(options),
}));

jest.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
  digestStringAsync: jest.fn<() => Promise<string>>().mockResolvedValue('hashed-nonce'),
  randomUUID: jest.fn<() => string>().mockReturnValue('raw-nonce'),
}));

import AsyncStorage from '@react-native-async-storage/async-storage';
// The mocked client must be loaded after the module mock is registered.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const authService = require('./auth-service') as typeof import('./auth-service');
import { getPendingAuth, savePendingAuth, saveUnclaimedAttempt } from './auth-recovery';

describe('auth service', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    await AsyncStorage.clear();
    mockSupabase.auth.getSession.mockResolvedValue({ data: { session: mockSession }, error: null });
    mockSupabase.auth.signInAnonymously.mockResolvedValue({ data: { session: mockSession }, error: null });
    mockSupabase.auth.signInWithPassword.mockResolvedValue({ data: { session: { ...mockSession, user: { ...mockSession.user, is_anonymous: false } } }, error: null });
    mockSupabase.auth.updateUser.mockResolvedValue({ data: { user: mockSession.user }, error: null });
    mockSupabase.auth.setSession.mockResolvedValue({ data: { session: mockSession }, error: null });
    mockSupabase.auth.verifyOtp.mockResolvedValue({ data: { session: mockSession }, error: null });
    mockSupabase.auth.signInWithOtp.mockResolvedValue({ data: {}, error: null });
    mockSupabase.auth.signOut.mockResolvedValue({ error: null });
    mockSupabase.auth.linkIdentity.mockResolvedValue({ data: { session: mockSession, user: mockSession.user }, error: null });
    mockAppleIsAvailableAsync.mockResolvedValue(true);
    mockAppleSignInAsync.mockResolvedValue({ identityToken: 'apple-identity-token' });
    mockSupabase.rpc.mockResolvedValue({ data: null, error: null });
    mockSupabase.from.mockImplementation(() => ({
      upsert: jest.fn<() => { select: () => { single: () => Promise<any> } }>().mockReturnValue({
        select: jest.fn<() => { single: () => Promise<any> }>().mockReturnValue({
          single: jest.fn<() => Promise<any>>().mockResolvedValue({ data: { id: 'attempt-1' }, error: null }),
        }),
      }),
      update: jest.fn<() => { eq: () => Promise<any> }>().mockReturnValue({ eq: jest.fn<() => Promise<any>>().mockResolvedValue({ error: null }) }),
    }));
  });

  it('creates an anonymous session only when one is absent', async () => {
    mockSupabase.auth.getSession.mockResolvedValueOnce({ data: { session: null }, error: null });

    await expect(authService.ensureAnonymousSession()).resolves.toEqual(mockSession);

    expect(mockSupabase.auth.signInAnonymously).toHaveBeenCalledTimes(1);
  });

  it('converts the current anonymous user and verifies an email-change OTP', async () => {
    await authService.beginEmailConversion(' Person@Example.com ');
    await authService.verifyEmailConversion('Person@Example.com', '123456');

    expect(mockSupabase.auth.updateUser).toHaveBeenCalledWith({ email: 'person@example.com' });
    expect(mockSupabase.auth.verifyOtp).toHaveBeenCalledWith({ email: 'person@example.com', token: '123456', type: 'email_change' });
    await expect(getPendingAuth()).resolves.toBeNull();
  });

  describe('Sign in with Apple', () => {
    it('reports availability from the native module, swallowing an exception as unavailable', async () => {
      await expect(authService.isAppleSignInAvailable()).resolves.toBe(true);
      mockAppleIsAvailableAsync.mockResolvedValueOnce(false);
      await expect(authService.isAppleSignInAvailable()).resolves.toBe(false);
      mockAppleIsAvailableAsync.mockRejectedValueOnce(new Error('not on this platform'));
      await expect(authService.isAppleSignInAvailable()).resolves.toBe(false);
    });

    it('links the current anonymous session to the Apple identity using a hashed/raw nonce pair', async () => {
      await expect(authService.beginAppleSignIn()).resolves.toEqual(mockSession);

      expect(mockSupabase.auth.signInAnonymously).not.toHaveBeenCalled();
      expect(mockAppleSignInAsync).toHaveBeenCalledWith(expect.objectContaining({ nonce: 'hashed-nonce' }));
      expect(mockSupabase.auth.linkIdentity).toHaveBeenCalledWith({
        nonce: 'raw-nonce',
        provider: 'apple',
        token: 'apple-identity-token',
      });
    });

    it('creates an anonymous session first when none exists yet', async () => {
      mockSupabase.auth.getSession.mockResolvedValueOnce({ data: { session: null }, error: null });

      await authService.beginAppleSignIn();

      expect(mockSupabase.auth.signInAnonymously).toHaveBeenCalledTimes(1);
    });

    it('returns null without throwing when the user dismisses the Apple sheet', async () => {
      mockAppleSignInAsync.mockRejectedValueOnce({ code: 'ERR_REQUEST_CANCELED' });

      await expect(authService.beginAppleSignIn()).resolves.toBeNull();
      expect(mockSupabase.auth.linkIdentity).not.toHaveBeenCalled();
    });

    it('translates any other native failure into a generic retry message', async () => {
      mockAppleSignInAsync.mockRejectedValueOnce(new Error('ASAuthorizationError 1000'));

      await expect(authService.beginAppleSignIn()).rejects.toThrow('not completed');
    });

    it('rejects when Apple returns no identity token', async () => {
      mockAppleSignInAsync.mockResolvedValueOnce({ identityToken: null });

      await expect(authService.beginAppleSignIn()).rejects.toThrow('did not return a sign-in token');
      expect(mockSupabase.auth.linkIdentity).not.toHaveBeenCalled();
    });

    it('surfaces a Supabase link conflict (e.g. identity already linked elsewhere) as an error', async () => {
      mockSupabase.auth.linkIdentity.mockResolvedValueOnce({ data: { session: null, user: null }, error: { message: 'Identity is already linked to another user' } });

      await expect(authService.beginAppleSignIn()).rejects.toThrow('already linked');
    });

    it('clears any pending email-auth state once Apple sign-in succeeds', async () => {
      await savePendingAuth({ intent: 'existing-sign-in', email: 'stale@example.com', createdAt: 1000 });

      await authService.beginAppleSignIn();

      await expect(getPendingAuth()).resolves.toBeNull();
    });
  });

  it('rejects an email conversion that returns a different owner UUID', async () => {
    await authService.beginEmailConversion('person@example.com');
    mockSupabase.auth.verifyOtp.mockResolvedValueOnce({
      data: { session: { user: { id: 'existing-user' }, access_token: 'token-b' } },
      error: null,
    });

    await expect(authService.verifyEmailConversion('person@example.com', '123456')).rejects.toThrow('existing account');
    await expect(getPendingAuth()).resolves.toMatchObject({
      intent: 'anonymous-conversion',
      anonymousUserId: 'user-1',
    });
  });

  it('records the anonymous identity when an email conversion OTP is requested', async () => {
    await authService.beginEmailConversion('person@example.com');

    await expect(getPendingAuth()).resolves.toMatchObject({
      intent: 'anonymous-conversion',
      email: 'person@example.com',
      anonymousUserId: 'user-1',
    });
  });

  it('records the existing-account intent when a sign-in OTP is requested', async () => {
    await authService.beginEmailSignIn('person@example.com');

    await expect(getPendingAuth()).resolves.toMatchObject({
      intent: 'existing-sign-in',
      email: 'person@example.com',
    });

    await authService.verifyEmailSignIn('person@example.com', '123456');

    await expect(getPendingAuth()).resolves.toBeNull();
    expect(mockSupabase.auth.verifyOtp).toHaveBeenCalledWith({ email: 'person@example.com', token: '123456', type: 'email' });
  });

  it('keeps the recovery path open when an OTP is invalid', async () => {
    mockSupabase.auth.verifyOtp.mockResolvedValueOnce({ data: { session: null }, error: { message: 'Token has expired' } });

    await expect(authService.verifyEmailConversion('person@example.com', '000000')).rejects.toThrow('Token has expired');
  });

  it('establishes a callback session once and treats a duplicate as idempotent', async () => {
    const callback = { accessToken: 'callback-token', refreshToken: 'callback-refresh-token' };
    const callbackSession = { ...mockSession, access_token: 'callback-token' };
    await savePendingAuth({ intent: 'anonymous-conversion', email: 'stale@example.com', createdAt: 1000 });
    mockSupabase.auth.getSession.mockResolvedValueOnce({ data: { session: null }, error: null });
    mockSupabase.auth.getSession.mockResolvedValueOnce({ data: { session: callbackSession }, error: null });
    mockSupabase.auth.setSession.mockResolvedValueOnce({ data: { session: callbackSession }, error: null });

    await expect(authService.completeAuthCallback(callback)).resolves.toEqual(callbackSession);
    await expect(authService.completeAuthCallback(callback)).resolves.toEqual(callbackSession);

    expect(mockSupabase.auth.setSession).toHaveBeenCalledTimes(1);
    expect(mockSupabase.auth.setSession).toHaveBeenCalledWith({ access_token: 'callback-token', refresh_token: 'callback-refresh-token' });
    await expect(getPendingAuth()).resolves.toBeNull();
  });

  it('clears pending auth when a callback already has a persisted authenticated session', async () => {
    await savePendingAuth({ intent: 'anonymous-conversion', email: 'stale@example.com', createdAt: 1000 });

    await expect(authService.completeAuthCallback()).resolves.toEqual(mockSession);
    await expect(getPendingAuth()).resolves.toBeNull();
  });

  it('rejects a callback without a payload when no persisted session exists', async () => {
    mockSupabase.auth.getSession.mockResolvedValueOnce({ data: { session: null }, error: null });

    await expect(authService.completeAuthCallback()).rejects.toThrow('invalid or expired');
  });

  it('claims the same client attempt idempotently and never stores audio', async () => {
    const attempt = {
      audioRetained: false as const,
      clientAttemptId: 'client-attempt-1',
      completedAt: new Date(1000).toISOString(),
      completedDurationSeconds: 30,
      selectedDurationSeconds: 30 as const,
      topicId: 'topic-1',
    };
    await saveUnclaimedAttempt(attempt);

    await expect(authService.claimUnclaimedAttempt(attempt)).resolves.toBe('attempt-1');
    await expect(authService.claimUnclaimedAttempt(attempt)).resolves.toBe('attempt-1');

    const attemptsTables: any[] = mockSupabase.from.mock.results.map((result: any) => result.value);
    const upserts = attemptsTables.flatMap((table) => table.upsert.mock.calls);
    expect(mockSupabase.from).toHaveBeenCalledWith('attempts');
    expect(upserts).toHaveLength(2);
    expect(upserts[0][0]).not.toHaveProperty('audioUri');
  });

  it('writes onboarding metadata and supports sign out and deletion', async () => {
    await authService.saveOnboarding({ ageGateConfirmed: true, blockers: ['I ramble'], freeTextGoal: '', goals: ['Be concise'] });
    await authService.beginEmailSignIn('person@example.com');
    await authService.signOut();
    await authService.deleteAccount();

    expect(mockSupabase.from).toHaveBeenCalledWith('profiles');
    expect(mockSupabase.from).toHaveBeenCalledWith('speaking_preferences');
    expect(mockSupabase.auth.signInWithOtp).toHaveBeenCalledWith({ email: 'person@example.com', options: { shouldCreateUser: false } });
    expect(mockSupabase.rpc).toHaveBeenCalledWith('delete_my_account');
    expect(mockSupabase.auth.signOut).toHaveBeenCalledTimes(2);
  });

  describe('development test login', () => {
    const originalDevFlag = process.env.EXPO_PUBLIC_DROPMIC_DEV_TEST_LOGIN;
    const originalDev = (globalThis as { __DEV__?: boolean }).__DEV__;

    beforeEach(() => {
      Object.defineProperty(globalThis, '__DEV__', { configurable: true, value: true, writable: true });
      delete process.env.EXPO_PUBLIC_DROPMIC_DEV_TEST_LOGIN;
    });

    afterEach(() => {
      if (originalDevFlag === undefined) {
        delete process.env.EXPO_PUBLIC_DROPMIC_DEV_TEST_LOGIN;
      } else {
        process.env.EXPO_PUBLIC_DROPMIC_DEV_TEST_LOGIN = originalDevFlag;
      }
      Object.defineProperty(globalThis, '__DEV__', { configurable: true, value: originalDev, writable: true });
    });

    it('requires both the development runtime and explicit flag', async () => {
      expect(authService.isDevTestLoginEnabled()).toBe(false);
      process.env.EXPO_PUBLIC_DROPMIC_DEV_TEST_LOGIN = '0';
      expect(authService.isDevTestLoginEnabled()).toBe(false);
      process.env.EXPO_PUBLIC_DROPMIC_DEV_TEST_LOGIN = '1';
      expect(authService.isDevTestLoginEnabled()).toBe(true);
      Object.defineProperty(globalThis, '__DEV__', { configurable: true, value: false, writable: true });
      expect(authService.isDevTestLoginEnabled()).toBe(false);
      await expect(authService.signInWithDevTestAccount('person@example.com', 'owner-input')).rejects.toThrow('unavailable');
      expect(mockSupabase.auth.signInWithPassword).not.toHaveBeenCalled();
    });

    it('signs in only to a permanent account and clears pending OTP state', async () => {
      process.env.EXPO_PUBLIC_DROPMIC_DEV_TEST_LOGIN = '1';
      await savePendingAuth({ intent: 'existing-sign-in', email: 'pending@example.com', createdAt: 1000 });
      await expect(authService.signInWithDevTestAccount(' Person@Example.com ', 'owner-input')).resolves.toMatchObject({ user: { is_anonymous: false } });
      expect(mockSupabase.auth.signInWithPassword).toHaveBeenCalledWith({ email: 'person@example.com', password: 'owner-input' });
      await expect(getPendingAuth()).resolves.toBeNull();
    });

    it('translates failures, preserves the current session, and rejects anonymous results', async () => {
      process.env.EXPO_PUBLIC_DROPMIC_DEV_TEST_LOGIN = '1';
      mockSupabase.auth.signInWithPassword.mockResolvedValueOnce({ data: { session: null }, error: { message: 'provider detail' } });
      await expect(authService.signInWithDevTestAccount('person@example.com', 'owner-input')).rejects.toThrow('Check the credentials');
      expect(mockSupabase.auth.signOut).not.toHaveBeenCalled();
      mockSupabase.auth.signInWithPassword.mockResolvedValueOnce({ data: { session: { ...mockSession, user: { ...mockSession.user, is_anonymous: true } } }, error: null });
      await expect(authService.signInWithDevTestAccount('person@example.com', 'owner-input')).rejects.toThrow('permanent account');
    });

    it('does not call signup or create a user', async () => {
      process.env.EXPO_PUBLIC_DROPMIC_DEV_TEST_LOGIN = '1';
      await authService.signInWithDevTestAccount('person@example.com', 'owner-input');
      expect(mockSupabase.auth.signInWithPassword).toHaveBeenCalledTimes(1);
      expect(mockSupabase.auth.signUp).toBeUndefined();
    });
  });
});
