import { readFileSync } from 'node:fs';
import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

/**
 * QuickReadFlow renders inside a native `<Modal>` (a separate native window on
 * iOS), which SolariTransitionOverlay's shared snapshot-target ref cannot see
 * — capturing it would show whatever is behind the modal, not the modal's own
 * content. QuickReadFlow never uses that overlay; instead, both the waiting →
 * result and waiting → error transitions are gated by DropMicLiquidLoader's
 * own brief surge/drain animations (not a hard, instant step flip), and
 * ScoreReveal provides its own self-contained reveal animation once the
 * result step is actually showing. This file verifies that contract: the
 * result is only ever shown once (never because of a re-render or stale
 * take), and nothing here depends on SolariTransitionOverlay/Skia at all.
 */

/* eslint-disable import/first */

jest.mock('./quick-read-service', () => ({
  startQuickRead: jest.fn(),
}));
jest.mock('./take-two-service', () => ({
  compareTakeTwo: jest.fn(),
}));
jest.mock('@/features/billing/plus-display', () => ({
  getPlusDisplayEligibility: jest.fn(async () => false),
  subscribeToPlusDisplaySession: jest.fn((callback: (userId: string | null) => void) => {
    callback(null);
    return jest.fn();
  }),
}));
jest.mock('@/features/analytics/analytics', () => ({
  trackEvent: jest.fn(),
}));
jest.mock('./ScoreReveal', () => ({ ScoreReveal: jest.fn(() => null) }));
jest.mock('./TakeSelector', () => ({ TakeSelector: () => null }));
jest.mock('./TakeTwoCompare', () => ({ TakeTwoCompare: () => null }));

import { QuickReadFlow } from './QuickReadFlow';
import { ScoreReveal } from './ScoreReveal';
import { trackEvent } from '@/features/analytics/analytics';
import { startQuickRead } from './quick-read-service';

const mockedStart = startQuickRead as jest.MockedFunction<typeof startQuickRead>;
const mockedTrack = trackEvent as jest.MockedFunction<typeof trackEvent>;
const mockedScoreReveal = ScoreReveal as jest.MockedFunction<typeof ScoreReveal>;

// The result step's score card now renders collapsed by default — ScoreReveal
// itself only mounts once the card is tapped open — so "is the result step
// showing" is verified by the always-present collapsed card, not ScoreReveal.
function resultIsShowing(renderer: ReactTestRenderer): boolean {
  return renderer.root.findAllByProps({ testID: 'score-card-collapsed' }).length > 0;
}

const result = {
  clarity: 0.8,
  structure: 0.7,
  specificity: 0.6,
  concision: 0.9,
  strength: 'Clear opening.',
  improvement: 'Add one example.',
  nextDrill: 'Answer with one example and a closing sentence.',
};

function props(overrides: Partial<React.ComponentProps<typeof QuickReadFlow>> = {}): React.ComponentProps<typeof QuickReadFlow> {
  return {
    attemptId: 'server-a',
    audioExtension: 'wav',
    audioUri: 'blob:a',
    idempotencyKey: 'key-a',
    onClose: jest.fn(),
    prompt: 'What is a small joy you make time for?',
    reducedMotion: false,
    takeId: 'take-a',
    visible: true,
    ...overrides,
  };
}

let renderedTrees: ReactTestRenderer[] = [];

function renderFlow(overrides: Partial<React.ComponentProps<typeof QuickReadFlow>> = {}): ReactTestRenderer {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(React.createElement(QuickReadFlow, props(overrides)));
  });
  renderedTrees.push(renderer);
  return renderer;
}

async function press(renderer: ReactTestRenderer, label = 'Upload & get my Quick Read'): Promise<void> {
  await act(async () => {
    renderer.root.findByProps({ accessibilityLabel: label }).props.onPress();
    await Promise.resolve();
  });
}

beforeEach(() => {
  mockedStart.mockReset();
  mockedTrack.mockReset();
  mockedScoreReveal.mockClear();
  mockedTrack.mockResolvedValue(false);
});

afterEach(() => {
  renderedTrees.forEach((tree) => { act(() => { try { tree.unmount(); } catch { /* already unmounted */ } }); });
  renderedTrees = [];
  jest.restoreAllMocks();
});

describe('QuickReadFlow: no Solari curtain', () => {
  it('never imports SolariTransitionOverlay — its result reveal does not depend on a view snapshot', () => {
    const flowSource = readFileSync('src/features/quick-read/QuickReadFlow.tsx', 'utf8');
    expect(flowSource).not.toContain("from '@/features/transitions/SolariTransitionOverlay'");
    expect(flowSource).not.toContain('useSolariTransition(');
    expect(flowSource).not.toContain('triggerTransition(');
  });

  it('reveals the result on success — immediately under reducedMotion, after DropMicLiquidLoader\'s brief truthful surge otherwise', async () => {
    for (const reducedMotion of [false, true]) {
      mockedStart.mockReset();
      mockedScoreReveal.mockClear();
      mockedStart.mockResolvedValue({ runId: `run-${String(reducedMotion)}`, result });
      const renderer = renderFlow({ reducedMotion, takeId: `take-${String(reducedMotion)}` });

      await press(renderer);
      // DropMicLiquidLoader calls onRevealComplete synchronously under
      // reducedMotion, but otherwise only after its own short (320ms) ready
      // surge — the real timer backing that surge, so a real (bounded) wait
      // here is what actually exercises it.
      await act(async () => { await new Promise((resolve) => { setTimeout(resolve, 340); }); });

      expect(resultIsShowing(renderer)).toBe(true);
      expect(mockedStart).toHaveBeenCalledTimes(1);
    }
  });

  it('shows the error after DropMicLiquidLoader drains cleanly on a failed Quick Read', async () => {
    mockedStart.mockRejectedValue(new Error('network down'));
    const renderer = renderFlow({ reducedMotion: false });

    await press(renderer);
    // DropMicLiquidLoader calls onDrainComplete only after its own short
    // (600ms) failure drain — the real timer backing that drain, so a real
    // (bounded) wait here is what actually exercises it.
    await act(async () => { await new Promise((resolve) => { setTimeout(resolve, 620); }); });

    // runError.message ('network down') is shown verbatim — the generic
    // "Quick Read couldn't finish." fallback only applies to a non-Error rejection.
    expect(renderer.root.findAll((node) => node.props.children === 'network down').length).toBeGreaterThan(0);
    expect(resultIsShowing(renderer)).toBe(false);
  });

  it('ignores a second, rapid press while the first request is still in flight', async () => {
    let resolveFirst!: (value: { runId: string; result: typeof result }) => void;
    mockedStart.mockImplementationOnce(() => new Promise((resolve) => { resolveFirst = resolve; }));
    const renderer = renderFlow({ reducedMotion: true });

    // Captured once, before either press — run() flips step to 'processing'
    // synchronously on the first call, which would hide this same button on a
    // fresh query. Invoking the SAME captured handler twice in one act() is what
    // actually exercises the runInFlight guard against a genuine rapid double-tap.
    const onPress = renderer.root.findByProps({ accessibilityLabel: 'Upload & get my Quick Read' }).props.onPress;
    act(() => { onPress(); onPress(); });

    expect(mockedStart).toHaveBeenCalledTimes(1);

    await act(async () => { resolveFirst({ runId: 'run-a', result }); await Promise.resolve(); });
    expect(mockedStart).toHaveBeenCalledTimes(1);
  });

  it('re-checks staleness when the request resolves — a take change while the request is in flight never reveals the stale result', async () => {
    let resolveStart!: (value: { runId: string; result: typeof result }) => void;
    mockedStart.mockImplementationOnce(() => new Promise((resolve) => { resolveStart = resolve; }));
    const renderer = renderFlow({ reducedMotion: false, takeId: 'take-a' });

    await press(renderer);
    expect(mockedStart).toHaveBeenCalledTimes(1);

    // The take changes while the request is still in flight (e.g. the user moved
    // on to a new recording before this one's Quick Read came back).
    act(() => { renderer.update(React.createElement(QuickReadFlow, props({ reducedMotion: false, takeId: 'take-b' }))); });

    await act(async () => { resolveStart({ runId: 'run-a', result }); await Promise.resolve(); await Promise.resolve(); });

    // The stale result must never surface, and resolving it must not itself
    // start any new work.
    expect(resultIsShowing(renderer)).toBe(false);
    expect(mockedStart).toHaveBeenCalledTimes(1);
  });

  it('settling into the result does nothing further on its own — no repeated request on an unrelated re-render', async () => {
    mockedStart.mockResolvedValue({ runId: 'run-a', result });
    const renderer = renderFlow({ reducedMotion: true });

    await press(renderer);
    expect(mockedStart).toHaveBeenCalledTimes(1);

    // Re-rendering with the exact same props (nothing the user did) must not
    // re-trigger anything — the result is already settled.
    act(() => { renderer.update(React.createElement(QuickReadFlow, props({ reducedMotion: true }))); });

    expect(mockedStart).toHaveBeenCalledTimes(1);
  });
});
