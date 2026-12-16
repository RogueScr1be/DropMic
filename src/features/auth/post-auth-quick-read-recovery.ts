import type { UnclaimedAttempt } from './auth-recovery';
import type { PendingQuickReadIntent } from './post-auth-quick-read-intent';
import type { SavedDrop } from '@/features/recording/saved-drops';

/**
 * `getSavedDrops(ownerId)` has already checked the local audio file. Keep this
 * matcher strict so a relaunch can only restore the exact take that authorized
 * the pending Quick Read upload.
 */
export function findRecoverableQuickReadTake(input: {
  attempt: UnclaimedAttempt | null;
  intent: PendingQuickReadIntent | null;
  drops: SavedDrop[];
}): SavedDrop | null {
  const { attempt, intent } = input;
  if (!attempt || !intent || !intent.preAuthOwnerId) {
    return null;
  }

  return input.drops.find((drop) => (
    drop.ownerId === intent.preAuthOwnerId &&
    drop.savedDropId === attempt.clientAttemptId &&
    drop.clientAttemptId === attempt.clientAttemptId &&
    drop.clientAttemptId === intent.clientAttemptId &&
    drop.quickReadIdempotencyKey === intent.quickReadIdempotencyKey &&
    drop.localUri === intent.localAudioUri &&
    drop.topicId === attempt.topicId &&
    drop.selectedDurationSeconds === attempt.selectedDurationSeconds &&
    drop.completedDurationSeconds === attempt.completedDurationSeconds &&
    drop.completedAt === attempt.completedAt
  )) ?? null;
}
