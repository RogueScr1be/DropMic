import AsyncStorage from '@react-native-async-storage/async-storage';
import { beforeEach, expect, it } from '@jest/globals';

import {
  canResumeQuickReadAfterAuth,
  clearPendingQuickReadIntent,
  getPendingQuickReadIntent,
  savePendingQuickReadIntent,
} from './post-auth-quick-read-intent';

const identity = { clientAttemptId: 'take-one', quickReadIdempotencyKey: 'key-one' };
const intent = { ...identity, localAudioUri: 'file:///saved.m4a', preAuthOwnerId: 'owner-one', createdAt: 1_000 };

beforeEach(async () => { await AsyncStorage.clear(); });

it('persists only the take identity and expires stale authorization', async () => {
  await savePendingQuickReadIntent(identity, intent.localAudioUri, intent.preAuthOwnerId, 1_000);
  expect(await getPendingQuickReadIntent(2_000)).toEqual(intent);
  expect(await getPendingQuickReadIntent(1_202_000)).toBeNull();
  await clearPendingQuickReadIntent();
  expect(await getPendingQuickReadIntent(2_000)).toBeNull();
});

it('allows only the completed local take claimed by the current signed-in owner', () => {
  const input = {
    intent,
    currentIdentity: identity,
    currentAttemptId: identity.clientAttemptId,
    recordingCompleted: true,
    localAudioUri: 'file:///saved.m4a',
    claimedAttemptId: 'server-one',
    claimedOwnerId: 'owner-one',
    sessionOwnerId: 'owner-one',
  };
  expect(canResumeQuickReadAfterAuth(input)).toBe(true);
  for (const changed of [
    { currentIdentity: { ...identity, clientAttemptId: 'take-two' } },
    { currentIdentity: { ...identity, quickReadIdempotencyKey: 'key-two' } },
    { currentAttemptId: 'take-two' },
    { recordingCompleted: false },
    { localAudioUri: null },
    { localAudioUri: 'file:///different.m4a' },
    { claimedOwnerId: 'owner-two' },
    { sessionOwnerId: null },
    { intent: { ...intent, preAuthOwnerId: 'different-owner' } },
    { intent: null },
  ]) expect(canResumeQuickReadAfterAuth({ ...input, ...changed })).toBe(false);
});

it('allows an explicitly verified existing-account sign-in to claim the anonymous take', () => {
  const input = {
    intent: { ...intent, preAuthOwnerId: 'anonymous-owner' },
    currentIdentity: identity,
    currentAttemptId: identity.clientAttemptId,
    recordingCompleted: true,
    localAudioUri: intent.localAudioUri,
    claimedAttemptId: 'server-one',
    claimedOwnerId: 'existing-owner',
    sessionOwnerId: 'existing-owner',
  };
  expect(canResumeQuickReadAfterAuth({ ...input, authPath: 'existing_sign_in' })).toBe(true);
  expect(canResumeQuickReadAfterAuth({ ...input, authPath: 'anonymous_conversion' })).toBe(false);
  expect(canResumeQuickReadAfterAuth({ ...input, authPath: null })).toBe(false);
  expect(canResumeQuickReadAfterAuth({ ...input, sessionOwnerId: 'different-owner', authPath: 'existing_sign_in' })).toBe(false);
});
