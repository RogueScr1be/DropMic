import { describe, expect, it } from '@jest/globals';

import { canOfferPracticeFix, createPracticeFixTake, PRACTICE_FIX_DURATION_SECONDS } from './practice-fix-journey';
import { GENERIC_FALLBACK_NEXT_DRILL } from '../../../supabase/functions/_shared/dropmic-rubric';

describe('createPracticeFixTake', () => {
  it('builds an unscored 30-second take carrying the supplied cue and a fresh identity', () => {
    const take = createPracticeFixTake({ cue: 'Answer the prompt directly before adding a reason.', topicId: 'topic-1' });
    expect(take.duration).toBe(PRACTICE_FIX_DURATION_SECONDS);
    expect(take.duration).toBe(30);
    expect(take.cue).toBe('Answer the prompt directly before adding a reason.');
    expect(take.topicId).toBe('topic-1');
    expect(take.identity.clientAttemptId).toEqual(expect.any(String));
    expect(take.identity.quickReadIdempotencyKey).toEqual(expect.any(String));
  });

  it('gives each call its own identity so two practice takes never collide', () => {
    const first = createPracticeFixTake({ cue: 'Fix one.', topicId: 'topic-1' });
    const second = createPracticeFixTake({ cue: 'Fix one.', topicId: 'topic-1' });
    expect(first.identity.clientAttemptId).not.toBe(second.identity.clientAttemptId);
  });
});

describe('canOfferPracticeFix', () => {
  const base = {
    nextDrill: 'On your next Drop, answer the prompt directly before adding a reason.',
    plusEligibilityResolved: true,
    plusEligible: false,
    takeTwoBaselineRunId: null,
  };

  it('offers it to a resolved Free user with a real drill and no Take Two in progress', () => {
    expect(canOfferPracticeFix(base)).toBe(true);
  });

  it('never offers it to a Plus user — Plus keeps scored Take Two instead', () => {
    expect(canOfferPracticeFix({ ...base, plusEligible: true })).toBe(false);
  });

  it('withholds it until Plus eligibility actually resolves, never defaulting to shown', () => {
    expect(canOfferPracticeFix({ ...base, plusEligibilityResolved: false })).toBe(false);
  });

  it('never offers it while a Take Two baseline already owns this result', () => {
    expect(canOfferPracticeFix({ ...base, takeTwoBaselineRunId: 'run-1' })).toBe(false);
  });

  it('never offers it without a verified drill to practice', () => {
    expect(canOfferPracticeFix({ ...base, nextDrill: null })).toBe(false);
    expect(canOfferPracticeFix({ ...base, nextDrill: '   ' })).toBe(false);
  });

  it('never offers it for the server\'s generic no-criterion-verified fallback text, even though it is non-empty', () => {
    expect(canOfferPracticeFix({ ...base, nextDrill: GENERIC_FALLBACK_NEXT_DRILL })).toBe(false);
    expect(canOfferPracticeFix({ ...base, nextDrill: `  ${GENERIC_FALLBACK_NEXT_DRILL}  ` })).toBe(false);
  });
});
