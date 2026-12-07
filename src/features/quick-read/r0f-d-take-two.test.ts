import React from 'react';
import { Animated, AppState, Text } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import { createTakeTwoTake } from './take-two-journey';
import { RUBRIC_CRITERION_IDS } from '../../../supabase/functions/_shared/dropmic-rubric';
import type { QuickReadResult } from '../../../supabase/functions/_shared/quick-read-contract';

/* eslint-disable import/first */

jest.mock('./quick-read-service', () => ({
  startQuickRead: jest.fn(),
}));
jest.mock('./take-two-service', () => ({
  compareTakeTwo: jest.fn(),
}));
jest.mock('@/features/billing/plus-display', () => ({
  getPlusDisplayEligibility: jest.fn(),
  subscribeToPlusDisplaySession: jest.fn(() => jest.fn()),
}));

// QuickReadFlow now transitively imports SolariTransitionOverlay's own
// completion-clack sound, which reaches for expo-audio's native module.
jest.mock('expo-audio', () => ({
  setAudioModeAsync: jest.fn(() => Promise.resolve()),
  setIsAudioActiveAsync: jest.fn(() => Promise.resolve()),
  useAudioPlayer: jest.fn(() => ({ pause: jest.fn(), play: jest.fn(), seekTo: jest.fn(() => Promise.resolve()) })),
}));

import { QuickReadFlow } from './QuickReadFlow';
import { resetRevealedScoresForTests } from './ScoreReveal';
import { resetRevealedComparisonsForTests } from './TakeTwoCompare';
import { getPlusDisplayEligibility, subscribeToPlusDisplaySession } from '@/features/billing/plus-display';
import { startQuickRead } from './quick-read-service';
import { compareTakeTwo } from './take-two-service';

const mockedStart = startQuickRead as jest.MockedFunction<typeof startQuickRead>;
const mockedEligibility = getPlusDisplayEligibility as jest.MockedFunction<typeof getPlusDisplayEligibility>;
const mockedCompare = compareTakeTwo as jest.MockedFunction<typeof compareTakeTwo>;
const mockedSubscribe = subscribeToPlusDisplaySession as jest.MockedFunction<typeof subscribeToPlusDisplaySession>;

const result = {
  clarity: 0.8,
  structure: 0.7,
  specificity: 0.6,
  concision: 0.9,
  strength: 'Clear opening.',
  improvement: 'Add one example.',
  nextDrill: 'Answer with one example and a closing sentence.',
};

const rubricResult: QuickReadResult = {
  ...result,
  clarity: 1,
  structure: 1,
  specificity: 0.875,
  concision: 1,
  rubricVersion: 'dropmic-message-v1',
  taskProfileVersion: 'dropmic-task-profile-v1',
  evaluatorPromptVersion: 'dropmic-quick-read-prompt-v1',
  rubricScores: Object.fromEntries(RUBRIC_CRITERION_IDS.map((id) => [id, id === 'support' ? 1 : 2])) as NonNullable<QuickReadResult['rubricScores']>,
  rubricEvidence: Object.fromEntries(RUBRIC_CRITERION_IDS.map((id) => [id, {
    excerpt: 'School should start later because tired students cannot focus.',
    rationale: 'You connect the recommendation to a reason the listener can follow.',
    reasonCode: id === 'support' ? 'support_incomplete' : 'none',
  }])) as NonNullable<QuickReadResult['rubricEvidence']>,
};

const comparison = {
  baseline: {
    runId: 'run-a', attemptId: 'attempt-a', createdAt: '2026-09-01T10:00:00.000Z',
    scores: { clarity: 0.6, structure: 0.7, specificity: 0.8, concision: 0.9 },
    metrics: { wordCount: 100, wordsPerMinute: 100, fillerWordCount: 4 },
  },
  followUp: {
    runId: 'run-b', attemptId: 'attempt-b', createdAt: '2026-09-01T11:00:00.000Z',
    scores: { clarity: 0.8, structure: 0.8, specificity: 0.9, concision: 1 },
    metrics: { wordCount: 120, wordsPerMinute: 120, fillerWordCount: 2 },
  },
  deltas: {
    scores: { clarity: 0.2, structure: 0.1, specificity: 0.1, concision: 0.1 },
    metrics: { wordCount: 20, wordsPerMinute: 20, fillerWordCount: -2 },
  },
};

function props(overrides: Partial<React.ComponentProps<typeof QuickReadFlow>> = {}): React.ComponentProps<typeof QuickReadFlow> {
  return {
    attemptId: 'server-a',
    audioExtension: 'wav',
    audioUri: 'blob:a',
    idempotencyKey: 'key-a',
    onClose: jest.fn(),
    onTakeTwo: jest.fn(),
    prompt: 'What is a small joy you make time for?',
    reducedMotion: true,
    takeId: 'take-a',
    visible: true,
    ...overrides,
  };
}

function renderFlow(overrides: Partial<React.ComponentProps<typeof QuickReadFlow>> = {}): ReactTestRenderer {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(React.createElement(QuickReadFlow, props(overrides)));
  });
  return renderer;
}

async function press(renderer: ReactTestRenderer, label: string): Promise<void> {
  await act(async () => {
    renderer.root.findByProps({ accessibilityLabel: label }).props.onPress();
    await Promise.resolve();
  });
}

// The score card now renders collapsed by default — ScoreReveal (and
// everything this file asserts through it: Drop Score/dimension
// accessibility labels, Plus evidence, etc.) only mounts once it's tapped
// open. Every assertion that depends on ScoreReveal's own output expands it
// first.
function expandScoreCard(renderer: ReactTestRenderer): void {
  act(() => { renderer.root.findByProps({ testID: 'score-card-collapsed' }).props.onPress(); });
}

describe('R0F-D local Take Two journey', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    resetRevealedScoresForTests();
    resetRevealedComparisonsForTests();
    // Confirm a default anonymous owner synchronously — matching the real
    // app's near-instant session resolution — so every test below behaves
    // exactly as it did before the owner-confirmation gate below existed.
    // Tests exercising that gate itself override this locally.
    mockedSubscribe.mockImplementation((callback) => {
      callback(null);
      return jest.fn();
    });
    mockedStart.mockResolvedValue({ runId: 'run-b', result });
    mockedEligibility.mockResolvedValue(true);
    mockedCompare.mockResolvedValue(comparison);
  });

  it('auto-starts completion entry once while Saved Drop entry keeps consent', async () => {
    let resolveRun!: (value: Awaited<ReturnType<typeof startQuickRead>>) => void;
    mockedStart.mockReturnValueOnce(new Promise((resolve) => {
      resolveRun = resolve;
    }));
    const completion = renderFlow({ autoStart: true });
    act(() => { completion.root.findAll((node) => String(node.type) === 'Modal')[0].props.onShow(); });

    await act(async () => {
      await Promise.resolve();
    });
    expect(mockedStart).toHaveBeenCalledTimes(1);
    expect(completion.root.findByProps({ testID: 'dropmic-liquid-loader' })).toBeTruthy();

    await act(async () => {
      completion.update(React.createElement(QuickReadFlow, props({ autoStart: true })));
    });
    expect(mockedStart).toHaveBeenCalledTimes(1);
    resolveRun({ runId: 'run-b', result });
    await act(async () => {
      await Promise.resolve();
    });

    const savedDrop = renderFlow();
    expect(savedDrop.root.findByProps({ accessibilityLabel: 'Upload & get my Quick Read' })).toBeTruthy();
    expect(mockedStart).toHaveBeenCalledTimes(1);
  });

  it('shows a single Plus upsell (not a separate Take Two lock) for Free and anonymous users', async () => {
    mockedEligibility.mockResolvedValue(false);
    const free = renderFlow({ onOpenPlus: jest.fn() });
    await press(free, 'Upload & get my Quick Read');
    expect(free.root.findAllByProps({ accessibilityLabel: 'Take Two' })).toHaveLength(0);
    // One upsell card, one CTA — not the old separate "Unlock full Quick Read
    // with Plus" button stacked on top of its own "take-two-locked" card with
    // its own "Unlock Take Two with Plus" button.
    expect(free.root.findByProps({ testID: 'plus-upsell-cta' })).toBeTruthy();
    expect(free.root.findByProps({ accessibilityLabel: 'Unlock DropMic Plus' })).toBeTruthy();
    expect(free.root.findAllByProps({ testID: 'take-two-locked' })).toHaveLength(0);

    mockedEligibility.mockResolvedValue(false);
    const anonymous = renderFlow({ takeId: 'take-b', onOpenPlus: jest.fn() });
    await press(anonymous, 'Upload & get my Quick Read');
    expect(anonymous.root.findAllByProps({ accessibilityLabel: 'Take Two' })).toHaveLength(0);
    expect(anonymous.root.findByProps({ testID: 'plus-upsell-cta' })).toBeTruthy();
  });

  it('shows the completed Plus result invitation with accessible copy', async () => {
    const renderer = renderFlow({ onOpenPlus: jest.fn() });
    await press(renderer, 'Upload & get my Quick Read');
    expect(renderer.root.findByProps({ testID: 'take-two-cta' })).toBeTruthy();
    expect(renderer.root.findByProps({ accessibilityLabel: 'Take Two' })).toBeTruthy();
    expect(renderer.root.findByProps({ accessibilityLabel: 'Take Two invitation' })).toBeTruthy();
  });

  it('renders the first Quick Read result before the entitlement lookup resolves', async () => {
    let resolveEligibility!: (eligible: boolean) => void;
    mockedEligibility.mockReturnValueOnce(new Promise((resolve) => { resolveEligibility = resolve; }));
    const renderer = renderFlow({ onOpenPlus: jest.fn() });
    await press(renderer, 'Upload & get my Quick Read');
    expandScoreCard(renderer);
    expect(renderer.root.findByProps({ accessibilityLabel: 'Quick Read scores' })).toBeTruthy();
    expect(renderer.root.findAllByProps({ accessibilityLabel: 'Unlock DropMic Plus' })).toHaveLength(0);
    resolveEligibility(false);
    await act(async () => { await Promise.resolve(); });
    expect(renderer.root.findByProps({ accessibilityLabel: 'Unlock DropMic Plus' })).toBeTruthy();
  });

  it('shows the same four dimension scores to Free and Plus users', async () => {
    mockedEligibility.mockResolvedValue(false);
    const renderer = renderFlow();
    await press(renderer, 'Upload & get my Quick Read');
    expandScoreCard(renderer);

    expect(renderer.root.findByProps({ accessibilityLabel: 'Drop Score: 75 percent' })).toBeTruthy();
    expect(renderer.root.findByProps({ accessibilityLabel: 'Clarity: 80 percent' })).toBeTruthy();
    expect(renderer.root.findByProps({ accessibilityLabel: 'Structure: 70 percent' })).toBeTruthy();
    expect(renderer.root.findByProps({ accessibilityLabel: 'Specificity: 60 percent' })).toBeTruthy();
    expect(renderer.root.findByProps({ accessibilityLabel: 'Concision: 90 percent' })).toBeTruthy();
    const visibleValues = renderer.root.findAllByType(Text).map((node) => node.props.children);
    expect(visibleValues).toEqual(expect.arrayContaining([75, 80, 70, 60, 90]));
    expect(renderer.root.findAll((node) => typeof node.props.children === 'string' && node.props.children.includes('SPEAKER VIBE'))).toHaveLength(0);
  });

  it('withholds only the overall score when task alignment is zero', async () => {
    mockedStart.mockResolvedValueOnce({ runId: 'run-off-task', result: { ...result, taskMet: false } });
    const renderer = renderFlow();
    await press(renderer, 'Upload & get my Quick Read');
    expandScoreCard(renderer);
    expect(renderer.root.findByProps({ accessibilityLabel: 'Drop Score: unavailable because the task was not met' })).toBeTruthy();
    expect(renderer.root.findByProps({ accessibilityLabel: 'Clarity: 80 percent' })).toBeTruthy();
    expect(renderer.root.findAll((node) => node.props.children === 'Task not met. Your dimension feedback is shown without an overall score.').length).toBeGreaterThan(0);
  });

  it('reveals final scores with one native-driven sweep when Reduced Motion is off', async () => {
    mockedEligibility.mockResolvedValue(false);
    const animation = { start: jest.fn(), stop: jest.fn() } as unknown as ReturnType<typeof Animated.timing>;
    const timing = jest.spyOn(Animated, 'timing').mockReturnValue(animation);
    const parallel = jest.spyOn(Animated, 'parallel').mockReturnValue(animation);
    // With Reduced Motion off, QuickReadFlow's own SolariTransitionOverlay curtain
    // also animates for real on a successful result. Stubbing Animated.sequence
    // (the curtain's only entry point — ScoreReveal/CompletionMark never call it)
    // completes that curtain synchronously without touching the 560ms
    // Animated.timing/parallel stub this test is actually asserting on above.
    jest.spyOn(Animated, 'sequence').mockImplementation(() => ({
      start: (callback?: (result: { finished: boolean }) => void) => callback?.({ finished: true }),
      stop: jest.fn(),
      reset: jest.fn(),
    } as unknown as Animated.CompositeAnimation));
    const renderer = renderFlow({ reducedMotion: false });

    await press(renderer, 'Upload & get my Quick Read');
    // DropMicLiquidLoader's own brief (320ms), real-timer-backed ready surge
    // runs before the step flips to 'result' when Reduced Motion is off —
    // a real (bounded) wait is what actually exercises it here.
    await act(async () => { await new Promise((resolve) => { setTimeout(resolve, 340); }); });
    expandScoreCard(renderer);

    // Final values are present immediately; motion never counts them up.
    expect(renderer.root.findByProps({ accessibilityLabel: 'Drop Score: 75 percent' })).toBeTruthy();
    expect(renderer.root.findByProps({ accessibilityLabel: 'Clarity: 80 percent' })).toBeTruthy();
    expect(timing).toHaveBeenCalledWith(expect.any(Animated.Value), expect.objectContaining({ duration: 560, toValue: 1, useNativeDriver: true }));
    expect(timing.mock.calls.every((call) => call[1].useNativeDriver === true)).toBe(true);
    act(() => renderer.unmount());
    expect(animation.stop).toHaveBeenCalled();
    timing.mockRestore();
    parallel.mockRestore();
  });

  it('reveals the paid-only tiles through the existing entitlement boundary', async () => {
    mockedEligibility.mockResolvedValue(true);
    const renderer = renderFlow();
    await press(renderer, 'Upload & get my Quick Read');
    await act(async () => { await Promise.resolve(); });
    expandScoreCard(renderer);

    expect(renderer.root.findByProps({ accessibilityLabel: 'Structure: 70 percent' })).toBeTruthy();
    expect(renderer.root.findByProps({ accessibilityLabel: 'Concision: 90 percent' })).toBeTruthy();
  });

  it('shows Plus-only evidence detail while keeping the same base scores and coaching loop', async () => {
    mockedEligibility.mockResolvedValue(true);
    mockedStart.mockResolvedValueOnce({ runId: 'run-plus', result: rubricResult });
    const renderer = renderFlow();
    await press(renderer, 'Upload & get my Quick Read');
    await act(async () => { await Promise.resolve(); });
    expandScoreCard(renderer);

    expect(renderer.root.findByProps({ accessibilityLabel: 'Drop Score: 97 percent' })).toBeTruthy();
    expect(renderer.root.findByProps({ accessibilityLabel: 'Clarity: 100 percent' })).toBeTruthy();
    expect(renderer.root.findByProps({ accessibilityLabel: 'Plus score details with transcript evidence' })).toBeTruthy();
    expect(renderer.root.findByProps({ testID: 'rubric-evidence-support' })).toBeTruthy();
    const labels = renderer.root.findAllByType(Text).map((node) => node.props.children);
    expect(labels).toContain('WHERE YOU SHINE');
    expect(labels).toContain('WHERE YOU NEED WORK');
    expect(labels).toContain('DROP DRILL');
  });

  it('does not expose rubric excerpts to Free users', async () => {
    mockedEligibility.mockResolvedValue(false);
    mockedStart.mockResolvedValueOnce({ runId: 'run-free', result: rubricResult });
    const renderer = renderFlow();
    await press(renderer, 'Upload & get my Quick Read');
    await act(async () => { await Promise.resolve(); });
    expect(renderer.root.findAllByProps({ testID: 'plus-rubric-evidence' })).toHaveLength(0);
  });

  it('shows Plus that verified excerpts are unavailable while preserving the core scores and coaching', async () => {
    mockedEligibility.mockResolvedValue(true);
    mockedStart.mockResolvedValueOnce({ runId: 'run-no-evidence', result: { ...rubricResult, rubricEvidence: undefined } });
    const renderer = renderFlow();
    await press(renderer, 'Upload & get my Quick Read');
    await act(async () => { await Promise.resolve(); });
    expandScoreCard(renderer);

    expect(renderer.root.findByProps({ accessibilityLabel: 'Drop Score: 97 percent' })).toBeTruthy();
    expect(renderer.root.findAllByProps({ testID: 'plus-rubric-evidence' })).toHaveLength(0);
    expect(renderer.root.findAllByType(Text).map((node) => node.props.children)).toContain(
      'Verified transcript excerpts are unavailable for this read. Your scores and coaching are still available.',
    );
  });

  it('retains Plus evidence access on the second Quick Read and comparison', async () => {
    mockedStart.mockResolvedValueOnce({ runId: 'run-b', result: { ...rubricResult, rubricEvidence: undefined } });
    const renderer = renderFlow({ takeTwoBaselineRunId: 'run-a' });
    await press(renderer, 'Upload & get my Quick Read');
    await act(async () => { await Promise.resolve(); });

    expect(mockedCompare).toHaveBeenCalledWith({ baselineRunId: 'run-a', followUpRunId: 'run-b' });
    expect(mockedEligibility).toHaveBeenCalledTimes(1);
    expect(renderer.root.findByProps({ testID: 'take-two-comparison' })).toBeTruthy();
    expect(renderer.root.findAllByProps({ accessibilityLabel: 'Unlock DropMic Plus' })).toHaveLength(0);
    expect(renderer.root.findAllByType(Text).map((node) => node.props.children)).toContain(
      'Verified transcript excerpts are unavailable for this read. Your scores and coaching are still available.',
    );
  });

  it('preserves the original Take Two baseline when the second Quick Read fails', async () => {
    const onClose = jest.fn();
    mockedStart.mockRejectedValueOnce(Object.assign(
      new Error('Quick Read could not validate the feedback. Your recording was kept for retry.'),
      { retryAvailable: true, code: 'invalid_model_schema' },
    ));
    const renderer = renderFlow({ onClose, takeTwoBaselineRunId: 'run-first' });
    await press(renderer, 'Upload & get my Quick Read');

    expect(renderer.root.findByProps({ accessibilityLabel: 'Second Quick Read paused safely.' })).toBeTruthy();
    expect(renderer.root.findByProps({ accessibilityLabel: 'Retry second Quick Read' })).toBeTruthy();
    await press(renderer, 'Keep both Drops');
    expect(onClose).toHaveBeenCalledWith({ preserveTakeTwoBaseline: true });
  });

  it('uses the one explicit retry to finish the second read before comparing', async () => {
    mockedStart.mockRejectedValueOnce(Object.assign(new Error('Quick Read could not validate the feedback.'), {
      code: 'invalid_model_schema',
      retryAvailable: true,
    }));
    const renderer = renderFlow({ takeTwoBaselineRunId: 'run-first' });
    await press(renderer, 'Upload & get my Quick Read');
    await press(renderer, 'Retry second Quick Read');

    expect(mockedStart).toHaveBeenCalledTimes(2);
    expect(mockedStart.mock.calls[1]?.[0]).toMatchObject({ retryFailed: true, idempotencyKey: 'key-a' });
    expect(mockedCompare).toHaveBeenCalledWith({ baselineRunId: 'run-first', followUpRunId: 'run-b' });
    expect(renderer.root.findByProps({ testID: 'take-two-comparison' })).toBeTruthy();
  });

  it('checks the same run after a lost retry response without creating another provider attempt', async () => {
    mockedStart
      .mockRejectedValueOnce(Object.assign(new Error('Schema failed.'), { code: 'invalid_model_schema', retryAvailable: true }))
      .mockRejectedValueOnce(Object.assign(new Error('Response unknown.'), { code: 'retry_status_unknown', retryStatusUnknown: true }))
      .mockResolvedValueOnce({ runId: 'run-b', result });
    const renderer = renderFlow({ takeTwoBaselineRunId: 'run-first' });

    await press(renderer, 'Upload & get my Quick Read');
    await press(renderer, 'Retry second Quick Read');
    expect(renderer.root.findByProps({ accessibilityLabel: 'Check Quick Read status' })).toBeTruthy();
    expect(renderer.root.findAllByProps({ accessibilityLabel: 'Retry second Quick Read' })).toHaveLength(0);
    await press(renderer, 'Check Quick Read status');

    expect(mockedStart).toHaveBeenCalledTimes(3);
    expect(mockedStart.mock.calls[1]?.[0]).toMatchObject({ retryFailed: true, idempotencyKey: 'key-a' });
    expect(mockedStart.mock.calls[2]?.[0]).toMatchObject({ retryFailed: true, idempotencyKey: 'key-a' });
    expect(mockedCompare).toHaveBeenCalledWith({ baselineRunId: 'run-first', followUpRunId: 'run-b' });
  });

  it('coalesces duplicate retry taps into one same-run request', async () => {
    mockedStart
      .mockRejectedValueOnce(Object.assign(new Error('Schema failed.'), { code: 'invalid_model_schema', retryAvailable: true }))
      .mockResolvedValueOnce({ runId: 'run-b', result });
    const renderer = renderFlow({ takeTwoBaselineRunId: 'run-first' });
    await press(renderer, 'Upload & get my Quick Read');

    await act(async () => {
      const retry = renderer.root.findByProps({ accessibilityLabel: 'Retry second Quick Read' });
      retry.props.onPress();
      retry.props.onPress();
      await Promise.resolve();
    });

    expect(mockedStart).toHaveBeenCalledTimes(2);
    expect(mockedStart.mock.calls[1]?.[0]).toMatchObject({ retryFailed: true, idempotencyKey: 'key-a' });
  });

  it('does not offer another retry after the server reports the single retry is unavailable', async () => {
    mockedStart.mockRejectedValueOnce(Object.assign(new Error('Retry is unavailable.'), { code: 'retry_not_available' }));
    const renderer = renderFlow({ takeTwoBaselineRunId: 'run-first' });
    await press(renderer, 'Upload & get my Quick Read');

    expect(renderer.root.findAllByProps({ accessibilityLabel: 'Retry second Quick Read' })).toHaveLength(0);
    expect(renderer.root.findByProps({ accessibilityLabel: 'Keep both Drops' })).toBeTruthy();
  });

  it('does not offer retry unless the server explicitly marks the same run eligible', async () => {
    mockedStart.mockRejectedValueOnce(Object.assign(new Error('Quick Read failed.'), { code: 'invalid_model_schema' }));
    const renderer = renderFlow({ takeTwoBaselineRunId: 'run-first' });
    await press(renderer, 'Upload & get my Quick Read');

    expect(renderer.root.findAllByProps({ accessibilityLabel: 'Retry second Quick Read' })).toHaveLength(0);
    expect(renderer.root.findByProps({ children: 'Contact support' })).toBeTruthy();
  });

  it('shows no style card for a legacy Quick Read result', async () => {
    const legacyResult = { ...result };
    mockedStart.mockResolvedValueOnce({ runId: 'run-legacy', result: legacyResult });
    const renderer = renderFlow();
    await press(renderer, 'Upload & get my Quick Read');

    expect(renderer.root.findAll((node) => typeof node.props.accessibilityLabel === 'string' && node.props.accessibilityLabel.includes('Vibe'))).toHaveLength(0);
  });

  it('fires Take Two once on duplicate taps and preserves the baseline run ID', async () => {
    const onTakeTwo = jest.fn();
    const renderer = renderFlow({ onTakeTwo });
    await press(renderer, 'Upload & get my Quick Read');
    await act(async () => {
      const button = renderer.root.findByProps({ accessibilityLabel: 'Take Two' });
      button.props.onPress();
      button.props.onPress();
      await Promise.resolve();
    });
    expect(onTakeTwo).toHaveBeenCalledTimes(1);
    expect(onTakeTwo).toHaveBeenCalledWith('run-b');
  });

  it('creates a fresh take and preserves the exact topic and duration', () => {
    const first = createTakeTwoTake({
      baselineRunId: 'run-a',
      topicId: 'small-joy',
      duration: 60,
      createId: jest.fn()
        .mockReturnValueOnce('take-b')
        .mockReturnValueOnce('key-b') as unknown as () => string,
    });
    expect(first).toMatchObject({ baselineRunId: 'run-a', topicId: 'small-joy', duration: 60 });
    expect(first.identity).toEqual({ clientAttemptId: 'take-b', quickReadIdempotencyKey: 'key-b' });
  });

  it('renders a successful comparison in whole-number units with neutral wording', async () => {
    const renderer = renderFlow({ takeTwoBaselineRunId: 'run-a' });
    await press(renderer, 'Upload & get my Quick Read');
    expect(mockedCompare).toHaveBeenCalledWith({ baselineRunId: 'run-a', followUpRunId: 'run-b' });
    expect(renderer.root.findByProps({ testID: 'take-two-comparison' })).toBeTruthy();
    expect(renderer.root.findByProps({ accessibilityLabel: 'Clarity: Take 1 60, Take 2 80, up 20' })).toBeTruthy();
    expect(renderer.root.findAllByProps({ children: 'better' })).toHaveLength(0);
    expect(renderer.root.findAllByProps({ children: 'worse' })).toHaveLength(0);
  });

  it('preserves the Quick Read when comparison is unavailable or malformed', async () => {
    mockedCompare.mockRejectedValue(new Error('This comparison is not available yet.'));
    const renderer = renderFlow({ takeTwoBaselineRunId: 'run-a' });
    await press(renderer, 'Upload & get my Quick Read');
    expandScoreCard(renderer);
    expect(renderer.root.findByProps({ accessibilityLabel: 'Quick Read scores' })).toBeTruthy();
    expect(renderer.root.findByProps({ accessibilityLabel: 'Take Two comparison unavailable' })).toBeTruthy();
  });

  it('clears Plus display state and closes on a changed auth user', async () => {
    let sessionChanged!: (userId: string | null) => void;
    mockedSubscribe.mockImplementation((callback) => {
      sessionChanged = callback;
      return jest.fn();
    });
    const onClose = jest.fn();
    const renderer = renderFlow({ onClose });
    act(() => { sessionChanged('user-a'); });
    await press(renderer, 'Upload & get my Quick Read');
    expect(renderer.root.findAllByProps({ accessibilityLabel: 'Take Two' }).length).toBeGreaterThan(0);
    await act(async () => { sessionChanged(null); });
    expect(renderer.root.findAllByProps({ accessibilityLabel: 'Take Two' })).toHaveLength(0);
    expect(renderer.root.findAllByProps({ accessibilityLabel: 'Unlock DropMic Plus' })).toHaveLength(0);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('ignores a late Plus lookup after the account changes', async () => {
    let sessionChanged!: (userId: string | null) => void;
    let resolveEligibility!: (eligible: boolean) => void;
    mockedSubscribe.mockImplementation((callback) => {
      sessionChanged = callback;
      return jest.fn();
    });
    mockedEligibility.mockReturnValueOnce(new Promise((resolve) => { resolveEligibility = resolve; }));
    const renderer = renderFlow();
    await act(async () => { sessionChanged('user-a'); });
    await press(renderer, 'Upload & get my Quick Read');
    await act(async () => { sessionChanged('user-b'); });
    resolveEligibility(true);
    await act(async () => { await Promise.resolve(); });

    expect(renderer.root.findAllByProps({ accessibilityLabel: 'Quick Read scores' })).toHaveLength(0);
    expect(renderer.root.findAllByProps({ accessibilityLabel: 'Take Two' })).toHaveLength(0);
  });

  it('handles Quick Read quota/network failures without exposing sensitive state', async () => {
    mockedStart.mockRejectedValueOnce(new Error('You have used your 3 Quick Reads for today.'));
    const renderer = renderFlow();
    await press(renderer, 'Upload & get my Quick Read');
    expect(renderer.root.findByProps({ accessibilityLabel: 'Quick Read paused safely.' })).toBeTruthy();
    expect(renderer.root.findAllByProps({ accessibilityLabel: 'Take Two' })).toHaveLength(0);
  });

  it('supports cancel and Done through the existing close path', async () => {
    const onClose = jest.fn();
    const renderer = renderFlow({ onClose });
    await press(renderer, 'Not now');
    expect(onClose).toHaveBeenCalledTimes(1);
    await press(renderer, 'Upload & get my Quick Read');
    await press(renderer, 'Done');
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('ignores a stale result after the take identity changes', async () => {
    let resolveFirst!: (value: Awaited<ReturnType<typeof startQuickRead>>) => void;
    mockedStart.mockReturnValueOnce(new Promise((resolve) => { resolveFirst = resolve; }));
    const renderer = renderFlow();
    await act(async () => {
      renderer.root.findByProps({ accessibilityLabel: 'Upload & get my Quick Read' }).props.onPress();
      await Promise.resolve();
      renderer.update(React.createElement(QuickReadFlow, props({ takeId: 'take-b', attemptId: 'server-b', audioUri: 'blob:b' })));
    });
    await act(async () => {
      resolveFirst({ runId: 'run-a', result });
      await Promise.resolve();
    });
    expect(renderer.root.findAllByProps({ accessibilityLabel: 'Quick Read scores' })).toHaveLength(0);
    expect(renderer.root.findAllByProps({ accessibilityLabel: 'Upload & get my Quick Read' }).length).toBeGreaterThan(0);
  });

  describe('waiting stages (Codex\'s observation contract)', () => {
    function waitLabel(renderer: ReactTestRenderer) {
      const matches = renderer.root.findAllByType(Text).filter((node) => typeof node.props.children === 'string'
        && ['Preparing your Quick Read', 'Uploading your saved Drop', 'Waiting for your Quick Read', 'Comparing your two takes'].includes(node.props.children));
      return matches[0]?.props.children as string | undefined;
    }

    it('shows preparing immediately, then each later stage discretely replaces it as the real request advances', async () => {
      let onStage!: (stage: 'preparing' | 'uploading' | 'waiting') => void;
      let resolveRun!: (value: Awaited<ReturnType<typeof startQuickRead>>) => void;
      mockedStart.mockImplementationOnce((input) => {
        onStage = (stage) => input.onStage?.(stage);
        return new Promise((resolve) => { resolveRun = resolve; });
      });
      const renderer = renderFlow({ takeTwoBaselineRunId: null });

      await press(renderer, 'Upload & get my Quick Read');
      expect(waitLabel(renderer)).toBe('Preparing your Quick Read');

      await act(async () => { onStage('uploading'); });
      expect(waitLabel(renderer)).toBe('Uploading your saved Drop');

      await act(async () => { onStage('waiting'); });
      expect(waitLabel(renderer)).toBe('Waiting for your Quick Read');

      await act(async () => {
        resolveRun({ runId: 'run-a', result });
        await Promise.resolve();
      });
      // The score card renders collapsed by default; this just confirms the
      // result step itself was reached (see expandScoreCard for the content
      // ScoreReveal is responsible for).
      expect(renderer.root.findAllByProps({ testID: 'score-card-collapsed' }).length).toBeGreaterThan(0);
    });

    it('shows comparing only for a Take Two run, after the second read resolves and while the comparison is pending', async () => {
      mockedStart.mockResolvedValueOnce({ runId: 'run-b', result });
      let resolveCompare!: (value: typeof comparison) => void;
      mockedCompare.mockReturnValueOnce(new Promise((resolve) => { resolveCompare = resolve; }));
      const renderer = renderFlow({ takeTwoBaselineRunId: 'run-a' });

      await act(async () => {
        renderer.root.findByProps({ accessibilityLabel: 'Upload & get my Quick Read' }).props.onPress();
        await Promise.resolve();
        await Promise.resolve();
      });
      expect(waitLabel(renderer)).toBe('Comparing your two takes');

      await act(async () => {
        resolveCompare(comparison);
        await Promise.resolve();
      });
      expect(waitLabel(renderer)).toBeUndefined();
      expect(renderer.root.findAllByProps({ testID: 'score-card-collapsed' }).length).toBeGreaterThan(0);
    });

    it('never shows a stage update that arrives after the take identity has already changed', async () => {
      let onStage!: (stage: 'uploading') => void;
      mockedStart.mockImplementationOnce((input) => {
        onStage = (stage) => input.onStage?.(stage);
        return new Promise(() => undefined);
      });
      const renderer = renderFlow({ takeTwoBaselineRunId: null, takeId: 'take-a' });
      await act(async () => {
        renderer.root.findByProps({ accessibilityLabel: 'Upload & get my Quick Read' }).props.onPress();
        await Promise.resolve();
      });
      expect(waitLabel(renderer)).toBe('Preparing your Quick Read');

      act(() => {
        renderer.update(React.createElement(QuickReadFlow, props({ takeTwoBaselineRunId: null, takeId: 'take-b', attemptId: 'server-b', audioUri: 'blob:b' })));
      });
      await act(async () => {
        onStage('uploading');
        await Promise.resolve();
      });
      expect(waitLabel(renderer)).toBeUndefined();
    });

    it('ignores a stage reported after an owner change, even while its request is still pending', async () => {
      let sessionChanged!: (userId: string | null) => void;
      mockedSubscribe.mockImplementation((callback) => {
        sessionChanged = callback;
        return jest.fn();
      });
      let onStage!: (stage: 'uploading') => void;
      let resolveRun!: (value: Awaited<ReturnType<typeof startQuickRead>>) => void;
      mockedStart.mockImplementationOnce((input) => {
        onStage = (stage) => input.onStage?.(stage);
        return new Promise((resolve) => { resolveRun = resolve; });
      });
      const onClose = jest.fn();
      const renderer = renderFlow({ takeTwoBaselineRunId: null, onClose });
      act(() => { sessionChanged('owner-a'); });
      await act(async () => {
        renderer.root.findByProps({ accessibilityLabel: 'Upload & get my Quick Read' }).props.onPress();
        await Promise.resolve();
      });
      expect(waitLabel(renderer)).toBe('Preparing your Quick Read');

      // An owner change mid-request reverts to consent and closes — the request
      // keeps running (nothing cancels server work), but its stage/result must
      // never move the screen the new owner is looking at.
      act(() => { sessionChanged('owner-b'); });
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(waitLabel(renderer)).toBeUndefined();

      act(() => { onStage('uploading'); });
      expect(waitLabel(renderer)).toBeUndefined();

      await act(async () => {
        resolveRun({ runId: 'run-a', result });
        await Promise.resolve();
      });
      expect(renderer.root.findAllByProps({ accessibilityLabel: 'Quick Read scores' })).toHaveLength(0);
    });

    it('ignores a late error after an owner change, exactly like a late success', async () => {
      let sessionChanged!: (userId: string | null) => void;
      mockedSubscribe.mockImplementation((callback) => {
        sessionChanged = callback;
        return jest.fn();
      });
      let rejectRun!: (error: Error) => void;
      mockedStart.mockReturnValueOnce(new Promise((_, reject) => { rejectRun = reject; }));
      const renderer = renderFlow({ takeTwoBaselineRunId: null });
      act(() => { sessionChanged('owner-a'); });
      await act(async () => {
        renderer.root.findByProps({ accessibilityLabel: 'Upload & get my Quick Read' }).props.onPress();
        await Promise.resolve();
      });

      act(() => { sessionChanged('owner-b'); });
      await act(async () => {
        rejectRun(new Error('Quick Read could not finish.'));
        await Promise.resolve();
      });
      expect(renderer.root.findAllByProps({ accessibilityLabel: 'Quick Read paused safely.' })).toHaveLength(0);
    });

    it('refuses to start a request until the owner is confirmed, then starts once a confirmed anonymous owner is known', async () => {
      let sessionChanged!: (userId: string | null) => void;
      mockedSubscribe.mockImplementation((callback) => {
        sessionChanged = callback;
        return jest.fn();
      });
      mockedStart.mockReturnValueOnce(new Promise(() => undefined));
      const renderer = renderFlow({ takeTwoBaselineRunId: null });

      // No session callback has fired yet — the owner is unconfirmed.
      await act(async () => {
        renderer.root.findByProps({ accessibilityLabel: 'Upload & get my Quick Read' }).props.onPress();
        await Promise.resolve();
      });
      expect(mockedStart).not.toHaveBeenCalled();
      expect(waitLabel(renderer)).toBeUndefined();

      // An anonymous owner (null) is still a confirmed owner.
      act(() => { sessionChanged(null); });
      await act(async () => {
        renderer.root.findByProps({ accessibilityLabel: 'Upload & get my Quick Read' }).props.onPress();
        await Promise.resolve();
      });
      expect(mockedStart).toHaveBeenCalledTimes(1);
      expect(waitLabel(renderer)).toBe('Preparing your Quick Read');
    });

    it('refuses to start a request until the owner is confirmed, then starts once a confirmed existing owner is known', async () => {
      let sessionChanged!: (userId: string | null) => void;
      mockedSubscribe.mockImplementation((callback) => {
        sessionChanged = callback;
        return jest.fn();
      });
      mockedStart.mockReturnValueOnce(new Promise(() => undefined));
      const renderer = renderFlow({ takeTwoBaselineRunId: null });

      await act(async () => {
        renderer.root.findByProps({ accessibilityLabel: 'Upload & get my Quick Read' }).props.onPress();
        await Promise.resolve();
      });
      expect(mockedStart).not.toHaveBeenCalled();

      act(() => { sessionChanged('owner-a'); });
      await act(async () => {
        renderer.root.findByProps({ accessibilityLabel: 'Upload & get my Quick Read' }).props.onPress();
        await Promise.resolve();
      });
      expect(mockedStart).toHaveBeenCalledTimes(1);
      expect(waitLabel(renderer)).toBe('Preparing your Quick Read');
    });

    it('retries an autoStart that arrived before the owner was confirmed, once the owner confirms', async () => {
      let sessionChanged!: (userId: string | null) => void;
      mockedSubscribe.mockImplementation((callback) => {
        sessionChanged = callback;
        return jest.fn();
      });
      let renderer!: ReactTestRenderer;
      await act(async () => {
        renderer = renderFlow({ autoStart: true, takeTwoBaselineRunId: null });
        await Promise.resolve();
      });
      act(() => { renderer.root.findAll((node) => String(node.type) === 'Modal')[0].props.onShow(); });
      expect(mockedStart).not.toHaveBeenCalled();

      await act(async () => {
        sessionChanged('owner-a');
        await Promise.resolve();
      });
      expect(mockedStart).toHaveBeenCalledTimes(1);
    });

    it('a background/foreground cycle during an in-flight request never shows failure, and the pending result still arrives', async () => {
      let appStateListener: ((state: string) => void) | undefined;
      jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, callback) => {
        appStateListener = callback as (state: string) => void;
        return { remove: jest.fn() } as unknown as ReturnType<typeof AppState.addEventListener>;
      });
      try {
        let resolveRun!: (value: Awaited<ReturnType<typeof startQuickRead>>) => void;
        mockedStart.mockReturnValueOnce(new Promise((resolve) => { resolveRun = resolve; }));
        const renderer = renderFlow({ takeTwoBaselineRunId: null });
        await press(renderer, 'Upload & get my Quick Read');
        expect(waitLabel(renderer)).toBe('Preparing your Quick Read');

        act(() => { appStateListener?.('background'); });
        expect(renderer.root.findAllByProps({ accessibilityLabel: 'Quick Read paused safely.' })).toHaveLength(0);
        expect(waitLabel(renderer)).toBe('Preparing your Quick Read');

        act(() => { appStateListener?.('active'); });
        expect(waitLabel(renderer)).toBe('Preparing your Quick Read');

        await act(async () => {
          resolveRun({ runId: 'run-a', result });
          await Promise.resolve();
        });
        expect(renderer.root.findAllByProps({ testID: 'score-card-collapsed' }).length).toBeGreaterThan(0);
        expect(renderer.root.findAllByProps({ accessibilityLabel: 'Quick Read paused safely.' })).toHaveLength(0);
      } finally {
        jest.restoreAllMocks();
      }
    });
  });
});
