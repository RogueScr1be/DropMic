import { describe, expect, it } from '@jest/globals';

import { UNVERIFIED_FIX_DRILL } from '../../../supabase/functions/_shared/dropmic-rubric';
import { canBeginPracticeFix, hasVerifiedFix, planResultCtas, practiceFixBannerText, PRACTICE_FIX_DURATION_SECONDS } from './practice-fix';

const VERIFIED_DRILL = 'On your next Drop, answer the prompt directly before adding a reason.';

describe('hasVerifiedFix', () => {
  it('is false for the exact server fallback string (no response-field change needed to detect it)', () => {
    expect(hasVerifiedFix(UNVERIFIED_FIX_DRILL)).toBe(false);
  });

  it('is true for any other drill text', () => {
    expect(hasVerifiedFix(VERIFIED_DRILL)).toBe(true);
  });
});

describe('planResultCtas', () => {
  const base = {
    currentRunId: 'run-1',
    nextDrill: VERIFIED_DRILL,
    hasTakeTwoBaseline: false,
    plusEligibilityResolved: true,
    plusEligible: false,
  };

  it('shows Practice this fix for a Free user with a verified fix and no Take Two baseline', () => {
    expect(planResultCtas(base)).toEqual({ showPlusUpsell: true, showPracticeFix: true, showTakeTwo: false });
  });

  it('never shows Practice this fix when the server could not verify a specific weakness', () => {
    const plan = planResultCtas({ ...base, nextDrill: UNVERIFIED_FIX_DRILL });
    expect(plan.showPracticeFix).toBe(false);
    expect(plan.showPlusUpsell).toBe(true);
  });

  it('shows Take Two, never Practice this fix, for a Plus user', () => {
    const plan = planResultCtas({ ...base, plusEligible: true });
    expect(plan).toEqual({ showPlusUpsell: false, showPracticeFix: false, showTakeTwo: true });
  });

  it('shows neither Practice this fix nor Take Two while a Take Two pair is already in progress', () => {
    const plan = planResultCtas({ ...base, hasTakeTwoBaseline: true });
    expect(plan.showPracticeFix).toBe(false);
    expect(plan.showTakeTwo).toBe(false);
  });

  it('shows neither Practice this fix nor Take Two without a run to continue from', () => {
    const plan = planResultCtas({ ...base, currentRunId: null, plusEligible: true });
    expect(plan.showPracticeFix).toBe(false);
    expect(plan.showTakeTwo).toBe(false);
  });

  it('shows neither action CTA while Plus eligibility has not resolved yet (no fabricated state)', () => {
    const plan = planResultCtas({ ...base, plusEligibilityResolved: false });
    expect(plan).toEqual({ showPlusUpsell: false, showPracticeFix: false, showTakeTwo: false });
  });

  it('a Plus user with a verified fix still gets Take Two, never Practice this fix', () => {
    const plan = planResultCtas({ ...base, plusEligible: true, nextDrill: VERIFIED_DRILL });
    expect(plan.showPracticeFix).toBe(false);
    expect(plan.showTakeTwo).toBe(true);
  });
});

describe('canBeginPracticeFix', () => {
  it('allows the request when it names the currently active take', () => {
    expect(canBeginPracticeFix({ currentTakeId: 'take-1', requestTakeId: 'take-1' })).toBe(true);
  });

  it('rejects a stale request naming a take that is no longer active', () => {
    expect(canBeginPracticeFix({ currentTakeId: 'take-2', requestTakeId: 'take-1' })).toBe(false);
  });

  it('rejects an empty request take id', () => {
    expect(canBeginPracticeFix({ currentTakeId: 'take-1', requestTakeId: '' })).toBe(false);
  });
});

describe('practiceFixBannerText', () => {
  it('embeds the exact improvement cue so the practice framing is never generic', () => {
    expect(practiceFixBannerText('Answer the prompt directly before adding a reason.'))
      .toBe('PRACTICE THIS FIX · Answer the prompt directly before adding a reason.');
  });
});

describe('PRACTICE_FIX_DURATION_SECONDS', () => {
  it('is fixed at 30 seconds, never the original take\'s own selected duration', () => {
    expect(PRACTICE_FIX_DURATION_SECONDS).toBe(30);
  });
});
