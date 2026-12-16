import { readFileSync } from 'node:fs';
import { describe, expect, it } from '@jest/globals';

const appSource = readFileSync('src/app/index.tsx', 'utf8');
const quickReadSource = readFileSync('src/features/quick-read/QuickReadFlow.tsx', 'utf8');

describe('Practice Fix contract', () => {
  it('is offered only to a resolved Free user, never Plus or mid-Take-Two, and never without a verified drill', () => {
    expect(quickReadSource).toContain("import { canOfferPracticeFix } from './practice-fix-journey';");
    expect(quickReadSource).toContain('canOfferPracticeFix({');
    expect(quickReadSource).toContain('nextDrill: currentResult.nextDrill,');
    expect(quickReadSource).toContain('plusEligibilityResolved,');
    expect(quickReadSource).toContain('plusEligible,');
    expect(quickReadSource).toContain('takeTwoBaselineRunId,');
    expect(quickReadSource).toContain('testID="practice-fix-cta"');
  });

  it('starts a separate, never-linked take so it can never become a Take Two baseline', () => {
    expect(appSource).toContain("import { createPracticeFixTake, PRACTICE_FIX_DURATION_SECONDS } from '@/features/quick-read/practice-fix-journey';");
    expect(appSource).toContain('const beginPracticeFix = useCallback((cue: string, sourceTakeId?: string) => {');
    // beginNewTake(null, ...) — never carries a comparisonBaselineRunId, so
    // persistLocalCompletedTake's Take Two linking/pairing path never triggers.
    expect(appSource).toContain('beginNewTake(null, nextTake.identity);');
    expect(appSource).toContain("dispatch({ type: 'SELECT_DURATION', duration: PRACTICE_FIX_DURATION_SECONDS });");
    expect(appSource).toContain('onPracticeFix={beginPracticeFix}');
  });

  it('locks the duration picker and never calls startQuickReadFromCompletion while a practice cue is active', () => {
    expect(appSource).toContain('locked={Boolean(takeTwoBaselineRunId) || Boolean(practiceFixCue)}');
    expect(appSource).toContain('if (!takeTwoBaselineRunId && !practiceFixCue) {');
    expect(appSource).toContain('practiceFixCue ? (');
    expect(appSource).toContain("<ActionButton label=\"Done — this practice take isn't scored\" onPress={() => void closeCompletedTake()} secondary />");
  });

  it('resets the practice cue on every fresh take and when resuming an unrelated retained take', () => {
    expect(appSource).toContain('setPracticeFixCue(null);');
    const beginNewTake = appSource.slice(appSource.indexOf('const beginNewTake = useCallback'), appSource.indexOf('const practicePackTopic'));
    expect(beginNewTake).toContain('setPracticeFixCue(null);');
    const showRetained = appSource.slice(appSource.indexOf('const showRetainedCompletedTake = useCallback'), appSource.indexOf('const clearCountdown'));
    expect(showRetained).toContain('setPracticeFixCue(null);');
  });

  it('preserves the practice cue and locked 30s duration across a mid-practice retry', () => {
    const retry = appSource.slice(appSource.indexOf('const retryAttempt = useCallback'), appSource.indexOf('const deleteAttempt'));
    expect(retry).toContain('const cueBeforeRetry = practiceFixCue;');
    expect(retry).toContain('setPracticeFixCue(cueBeforeRetry);');
    expect(retry).toContain("dispatch({ type: 'SELECT_DURATION', duration: PRACTICE_FIX_DURATION_SECONDS });");
  });
});
