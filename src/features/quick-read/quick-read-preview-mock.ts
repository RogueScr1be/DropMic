import type { QuickReadProcessingStage } from './quick-read-service';
import type { QuickReadResult } from '../../../supabase/functions/_shared/quick-read-contract';
import type { TakeTwoComparison } from '../../../supabase/functions/_shared/take-two';

/**
 * Dev-only stand-in for `startQuickRead`, built to drive `QuickReadFlow`'s
 * real loader and result-reveal animations from `QuickReadPreviewHarness`
 * without a real Edge Function call or consuming a daily Quick Read. Same
 * signature as the real function (`onStage` calls at the same realistic
 * points, same resolved shape) so every bit of `QuickReadFlow` downstream of
 * this call — the loader's stage announcements, the surge into "ready", the
 * score card, `ScoreReveal`'s dimension bars — runs completely unmodified.
 *
 * `clarity`/`structure`/`specificity`/`concision` are 0–1 fractions (see
 * `dimensionFraction` in ScoreReveal.tsx and the no-`rubricScores` fallback
 * in drop-score.ts) — NOT 0–100.
 */
export function makePreviewQuickReadResult(overrides: Partial<QuickReadResult> = {}): QuickReadResult {
  return {
    clarity: 0.82,
    structure: 0.74,
    specificity: 0.91,
    concision: 0.68,
    strength: 'Your opening line stated the main point immediately, so the point of the Drop was never in doubt.',
    improvement: 'A couple of sentences near the middle repeat the same idea — trimming those would tighten the pacing.',
    nextDrill: 'Record a 30-second version of the same prompt and see how much of the core message survives the cut.',
    taskMet: true,
    ...overrides,
  };
}

const STAGE_SEQUENCE: { delayMs: number; stage: QuickReadProcessingStage }[] = [
  { delayMs: 400, stage: 'preparing' },
  { delayMs: 650, stage: 'uploading' },
  { delayMs: 900, stage: 'waiting' },
];

function wait(ms: number) {
  return new Promise<void>((resolve) => { setTimeout(resolve, ms); });
}

export async function mockStartQuickRead(input: {
  attemptId: string;
  audioUri: string;
  audioExtension: 'm4a' | 'mp4' | 'webm' | 'wav' | 'ogg';
  idempotencyKey: string;
  retryFailed?: boolean;
  onStage?: (stage: QuickReadProcessingStage) => void;
}): Promise<{ runId: string; result: QuickReadResult }> {
  for (const step of STAGE_SEQUENCE) {
    await wait(step.delayMs);
    input.onStage?.(step.stage);
  }
  await wait(500);
  return { runId: `preview-run-${Date.now()}`, result: makePreviewQuickReadResult() };
}

/** A mock that always fails, with `retryAvailable` so the retry button shows. */
export async function mockStartQuickReadFailure(input: {
  attemptId: string;
  audioUri: string;
  audioExtension: 'm4a' | 'mp4' | 'webm' | 'wav' | 'ogg';
  idempotencyKey: string;
  retryFailed?: boolean;
  onStage?: (stage: QuickReadProcessingStage) => void;
}): Promise<{ runId: string; result: QuickReadResult }> {
  for (const step of STAGE_SEQUENCE) {
    await wait(step.delayMs);
    input.onStage?.(step.stage);
  }
  await wait(400);
  const error = new Error("Quick Read couldn't finish. Your recording was kept for retry.") as Error & { code: string; retryAvailable: boolean };
  error.code = 'preview_mock_failure';
  error.retryAvailable = true;
  throw error;
}

/**
 * Dev-only stand-in for `compareTakeTwo`, built to drive `TakeTwoCompare`
 * from `QuickReadPreviewHarness` without a real Edge Function call, a real
 * authenticated session, or a second Quick Read. Same signature and resolved
 * shape as the real service call, so `TakeTwoCompare`'s reveal animation,
 * before/after tracks, and Details rows run completely unmodified.
 *
 * Scores here are 0–1 fractions (same convention as `QuickReadResult` —
 * see `dimensionFraction` in ScoreReveal.tsx), deliberately mixed (two up,
 * one down, one flat) so every branch of `changeWords` renders at once.
 */
export function makePreviewTakeTwoComparison(overrides: Partial<TakeTwoComparison> = {}): TakeTwoComparison {
  const baseline: TakeTwoComparison['baseline'] = {
    runId: 'preview-run-baseline',
    attemptId: 'preview-attempt',
    createdAt: new Date(Date.now() - 5 * 60 * 1000).toISOString(),
    scores: { clarity: 0.62, structure: 0.58, specificity: 0.79, concision: 0.51 },
    metrics: { wordCount: 96, wordsPerMinute: 148, fillerWordCount: 7 },
  };
  const followUp: TakeTwoComparison['followUp'] = {
    runId: 'preview-run-followup',
    attemptId: 'preview-attempt',
    createdAt: new Date().toISOString(),
    scores: { clarity: 0.81, structure: 0.74, specificity: 0.7, concision: 0.51 },
    metrics: { wordCount: 88, wordsPerMinute: 162, fillerWordCount: 3 },
  };
  return {
    baseline,
    followUp,
    deltas: {
      scores: {
        clarity: followUp.scores.clarity - baseline.scores.clarity,
        structure: followUp.scores.structure - baseline.scores.structure,
        specificity: followUp.scores.specificity - baseline.scores.specificity,
        concision: followUp.scores.concision - baseline.scores.concision,
      },
      metrics: {
        wordCount: followUp.metrics.wordCount - baseline.metrics.wordCount,
        wordsPerMinute: followUp.metrics.wordsPerMinute - baseline.metrics.wordsPerMinute,
        fillerWordCount: followUp.metrics.fillerWordCount - baseline.metrics.fillerWordCount,
      },
    },
    ...overrides,
  };
}

export async function mockCompareTakeTwo(_input: { baselineRunId: string; followUpRunId: string }): Promise<TakeTwoComparison> {
  await wait(300);
  return makePreviewTakeTwoComparison();
}
