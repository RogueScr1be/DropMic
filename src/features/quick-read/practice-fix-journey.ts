import { createTakeIdentity, type TakeIdentity } from './attempt-identity';
import type { RecordingDuration } from '@/features/recording/recording-machine';
import { GENERIC_FALLBACK_NEXT_DRILL } from '../../../supabase/functions/_shared/dropmic-rubric';

export const PRACTICE_FIX_DURATION_SECONDS: RecordingDuration = 30;

export type PracticeFixTake = {
  cue: string;
  duration: RecordingDuration;
  identity: TakeIdentity;
  topicId: string;
};

export function createPracticeFixTake(input: {
  cue: string;
  topicId: string;
  createId?: () => string;
}): PracticeFixTake {
  return {
    cue: input.cue,
    duration: PRACTICE_FIX_DURATION_SECONDS,
    identity: createTakeIdentity(input.createId),
    topicId: input.topicId,
  };
}

/**
 * Free users only: Plus keeps scored Take Two instead. Gated on an in-progress
 * baseline (Take Two already owns that slot) and on there being an actual
 * server-verified drill to practice — never offered from a stale/local guess,
 * and never for the server's own generic fallback text (no criterion scored
 * low enough with verified evidence to anchor a personalized fix), which is
 * not "one supported improvement cue" even though it is non-empty.
 */
export function canOfferPracticeFix(input: {
  nextDrill: string | null;
  plusEligibilityResolved: boolean;
  plusEligible: boolean;
  takeTwoBaselineRunId: string | null;
}): boolean {
  return Boolean(
    input.plusEligibilityResolved &&
    !input.plusEligible &&
    !input.takeTwoBaselineRunId &&
    input.nextDrill &&
    input.nextDrill.trim().length > 0 &&
    input.nextDrill.trim() !== GENERIC_FALLBACK_NEXT_DRILL,
  );
}
