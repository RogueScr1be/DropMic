import AsyncStorage from '@react-native-async-storage/async-storage';
import { beforeEach, expect, it } from '@jest/globals';

import {
  canResumeQuickReadAfterAuth,
  clearPendingQuickReadIntent,
  getPendingQuickReadIntent,
  savePendingQuickReadIntent,
} from './post-auth-quick-read-intent';

const identity = { clientAttemptId: 'take-one', quickReadIdempotencyKey: 'key-one' };

beforeEach(async () => { await AsyncStorage.clear(); });

it('persists only the take identity and expires stale authorization', async () => {
  await savePendingQuickReadIntent(identity, 1_000);
  expect(await getPendingQuickReadIntent(2_000)).toEqual({ ...identity, createdAt: 1_000 });
  expect(await getPendingQuickReadIntent(1_202_000)).toBeNull();
  await clearPendingQuickReadIntent();
  expect(await getPendingQuickReadIntent(2_000)).toBeNull();
});

it('allows only the completed local take claimed by the current signed-in owner', () => {
  const input = {
    intent: { ...identity, createdAt: 1_000 },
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
    { claimedOwnerId: 'owner-two' },
    { sessionOwnerId: null },
    { intent: null },
  ]) expect(canResumeQuickReadAfterAuth({ ...input, ...changed })).toBe(false);
});
