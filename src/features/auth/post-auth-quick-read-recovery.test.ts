import { describe, expect, it } from '@jest/globals';

import type { UnclaimedAttempt } from './auth-recovery';
import type { PendingQuickReadIntent } from './post-auth-quick-read-intent';
import { findRecoverableQuickReadTake } from './post-auth-quick-read-recovery';
import type { SavedDrop } from '@/features/recording/saved-drops';

const attempt: UnclaimedAttempt = {
  audioRetained: false,
  clientAttemptId: 'take-1',
  completedAt: '2026-12-03T12:00:00.000Z',
  completedDurationSeconds: 30,
  selectedDurationSeconds: 30,
  topicId: 'topic-1',
};

const intent: PendingQuickReadIntent = {
  clientAttemptId: 'take-1',
  createdAt: Date.parse('2026-12-03T12:01:00.000Z'),
  localAudioUri: 'file:///documents/ExpoAudio/take-1.m4a',
  preAuthOwnerId: 'anonymous-owner',
  quickReadIdempotencyKey: 'quick-read-1',
};

const drop: SavedDrop = {
  ...attempt,
  category: 'Debate',
  localUri: intent.localAudioUri,
  ownerId: 'anonymous-owner',
  prompt: 'What did you learn?',
  quickReadIdempotencyKey: intent.quickReadIdempotencyKey,
  savedDropId: attempt.clientAttemptId,
  version: 1,
};

describe('post-auth Quick Read recovery', () => {
  it('restores only the exact owner-scoped take authorized before relaunch', () => {
    expect(findRecoverableQuickReadTake({ attempt, intent, drops: [drop] })).toEqual(drop);
  });

  it('fails closed when the saved audio is no longer hydrated', () => {
    expect(findRecoverableQuickReadTake({ attempt, intent, drops: [] })).toBeNull();
  });

  it.each([
    ['missing intent', { intent: null }],
    ['expired intent', { intent: null }],
    ['different owner', { intent: { ...intent, preAuthOwnerId: 'other-owner' } }],
    ['different take', { intent: { ...intent, clientAttemptId: 'take-2' } }],
    ['different audio', { intent: { ...intent, localAudioUri: 'file:///documents/ExpoAudio/other.m4a' } }],
    ['different idempotency key', { intent: { ...intent, quickReadIdempotencyKey: 'quick-read-2' } }],
    ['different completion', { attempt: { ...attempt, completedAt: '2026-12-03T12:02:00.000Z' } }],
  ])('fails closed for %s', (_reason, overrides: { attempt?: UnclaimedAttempt; intent?: PendingQuickReadIntent | null }) => {
    expect(findRecoverableQuickReadTake({
      attempt: overrides.attempt ?? attempt,
      intent: overrides.intent === undefined ? intent : overrides.intent,
      drops: [drop],
    })).toBeNull();
  });

  it('does not treat a mismatched hydrated owner as a recoverable take', () => {
    expect(findRecoverableQuickReadTake({
      attempt,
      intent,
      drops: [{ ...drop, ownerId: 'different-owner' }],
    })).toBeNull();
  });
});
