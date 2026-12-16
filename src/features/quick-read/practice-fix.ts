import { UNVERIFIED_FIX_DRILL } from '../../../supabase/functions/_shared/dropmic-rubric';

/**
 * Free unscored "Practice this fix" continuation — pure decision logic only.
 *
 * Product contract (see docs/decision-log.md, 2026-12-01): after a Quick
 * Read, a Free user may start a separate, unscored 30-second recording on
 * the exact same prompt, framed around the one supported improvement cue
 * the result already surfaced. It must never auto-upload, request another
 * Quick Read, consume a scored allowance, or enter Plus Take Two comparison.
 * Plus keeps its existing scored Take Two CTA unchanged.
 */

export type ResultCtaPlan = {
  /** Free users only: a direct, unscored continuation tied to the result's own verified fix. */
  showPracticeFix: boolean;
  /** Shown to any user whose Plus eligibility has resolved to false. */
  showPlusUpsell: boolean;
  /** Plus users only: the existing scored second-take comparison. */
  showTakeTwo: boolean;
};

/**
 * `QuickReadResult` has no `fixCriterion` field over the wire (it's a
 * server-internal rubric detail — see dropmic-rubric.ts's own comment on
 * `UNVERIFIED_FIX_DRILL`), so "was a specific weakness verified" is derived
 * here, client-side, by comparing against that exact fallback string. This
 * avoids needing a new response field, and therefore a function redeploy,
 * just to gate this one CTA.
 */
export function hasVerifiedFix(nextDrill: string): boolean {
  return nextDrill !== UNVERIFIED_FIX_DRILL;
}

/**
 * One function governs the whole post-result CTA hierarchy, so the three
 * cards can never contradict each other (e.g. showing both Practice and
 * Take Two, or Practice with no verified fix to practice).
 */
export function planResultCtas(input: {
  currentRunId: string | null;
  nextDrill: string;
  hasTakeTwoBaseline: boolean;
  plusEligibilityResolved: boolean;
  plusEligible: boolean;
}): ResultCtaPlan {
  const baseEligible = !input.hasTakeTwoBaseline && input.currentRunId !== null && input.plusEligibilityResolved;
  return {
    showPlusUpsell: input.plusEligibilityResolved && !input.plusEligible,
    showPracticeFix: baseEligible && !input.plusEligible && hasVerifiedFix(input.nextDrill),
    showTakeTwo: baseEligible && input.plusEligible,
  };
}

/**
 * Owner/take identity guard: a practice request must still name the take
 * that is actually active right now — mirrors the existing Take Two guard
 * in `beginTakeTwo` (index.tsx), which rejects a stale baseline the same way.
 */
export function canBeginPracticeFix(input: {
  currentTakeId: string;
  requestTakeId: string;
}): boolean {
  return Boolean(input.requestTakeId) && input.currentTakeId === input.requestTakeId;
}

/** The fixed practice duration — never the Quick Read take's own selected duration. */
export const PRACTICE_FIX_DURATION_SECONDS = 30;

/** Banner text shown on the duration/record screen while practicing — same slot Take Two's own "TAKE TWO · SAME PROMPT AND CLOCK" note uses. */
export function practiceFixBannerText(cue: string): string {
  return `PRACTICE THIS FIX · ${cue}`;
}
