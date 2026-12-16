import React from 'react';
import { StatusBar } from 'expo-status-bar';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

/**
 * The score card renders two ways: an always-inline compact card (collapsed
 * by default, the one testable without any Reanimated-driven geometry), and
 * — only once tapped open — a true full-screen overlay (ExpandedScoreOverlay)
 * that actually renders ScoreReveal. This file covers the inline card's own
 * collapsed/expanded lifecycle and the data it hands to ScoreReveal once
 * opened; it does not assert on the overlay's own animated geometry (that's
 * a Reanimated-worklet concern, not something react-test-renderer observes).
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
import { startQuickRead } from './quick-read-service';

const mockedStart = startQuickRead as jest.MockedFunction<typeof startQuickRead>;
const mockedScoreReveal = ScoreReveal as jest.MockedFunction<typeof ScoreReveal>;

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
    category: 'Opinions',
    idempotencyKey: 'key-a',
    onClose: jest.fn(),
    prompt: 'What is a small joy you make time for?',
    reducedMotion: true,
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

async function revealResult(renderer: ReactTestRenderer): Promise<void> {
  await act(async () => {
    renderer.root.findByProps({ accessibilityLabel: 'Upload & get my Quick Read' }).props.onPress();
    await Promise.resolve();
  });
}

beforeEach(() => {
  mockedStart.mockReset();
  mockedScoreReveal.mockClear();
  mockedStart.mockResolvedValue({ runId: 'run-a', result });
});

afterEach(() => {
  renderedTrees.forEach((tree) => { act(() => { try { tree.unmount(); } catch { /* already unmounted */ } }); });
  renderedTrees = [];
  jest.restoreAllMocks();
});

describe('QuickReadFlow: score card collapsed/expanded lifecycle', () => {
  it('shows the collapsed card with the right Drop Score and category, and renders no ScoreReveal yet', async () => {
    const renderer = renderFlow();
    await revealResult(renderer);

    const card = renderer.root.findByProps({ testID: 'score-card-collapsed' });
    expect(card).toBeTruthy();
    expect(renderer.root.findAllByProps({ children: 'Opinions' }).length).toBeGreaterThan(0);
    expect(mockedScoreReveal).not.toHaveBeenCalled();
  });

  it('tapping the collapsed card expands it and mounts ScoreReveal with the result\'s dimensions/dropScore/category/runId', async () => {
    const renderer = renderFlow();
    await revealResult(renderer);

    act(() => { renderer.root.findByProps({ testID: 'score-card-collapsed' }).props.onPress(); });

    expect(renderer.root.findAllByProps({ testID: 'score-card-expanded-overlay' }).length).toBeGreaterThan(0);
    expect(mockedScoreReveal).toHaveBeenCalledTimes(1);
    const call = mockedScoreReveal.mock.calls[0][0];
    expect(call.category).toBe('Opinions');
    expect(call.dimensions).toEqual({ clarity: 0.8, structure: 0.7, specificity: 0.6, concision: 0.9 });
    expect(call.runId).toBe('run-a');
    expect(typeof call.dropScore).toBe('number');
  });

  it('collapsing (via the X button) unmounts the overlay again under reduced motion — a pure presentation toggle, never a new request', async () => {
    const renderer = renderFlow();
    await revealResult(renderer);

    act(() => { renderer.root.findByProps({ testID: 'score-card-collapsed' }).props.onPress(); });
    expect(renderer.root.findAllByProps({ testID: 'score-card-expanded-overlay' }).length).toBeGreaterThan(0);
    expect(renderer.root.findByType(StatusBar).props.style).toBe('light');

    act(() => { renderer.root.findByProps({ testID: 'score-card-collapse' }).props.onPress(); });
    expect(renderer.root.findAllByProps({ testID: 'score-card-expanded-overlay' }).length).toBe(0);
    expect(renderer.root.findByType(StatusBar).props.style).toBe('dark');

    // Purely presentational — expanding/collapsing never re-requests a Quick Read.
    expect(mockedStart).toHaveBeenCalledTimes(1);
  });

  it('is collapsed again for a fresh result even if a prior one was left expanded', async () => {
    const renderer = renderFlow({ takeId: 'take-a' });
    await revealResult(renderer);
    act(() => { renderer.root.findByProps({ testID: 'score-card-collapsed' }).props.onPress(); });
    expect(renderer.root.findAllByProps({ testID: 'score-card-expanded-overlay' }).length).toBeGreaterThan(0);

    // Close and start a fresh run on a new take.
    act(() => { renderer.root.findByProps({ accessibilityLabel: 'Done' }).props.onPress(); });
    act(() => { renderer.update(React.createElement(QuickReadFlow, props({ takeId: 'take-b' }))); });
    await revealResult(renderer);

    expect(renderer.root.findAllByProps({ testID: 'score-card-expanded-overlay' }).length).toBe(0);
    expect(renderer.root.findByProps({ testID: 'score-card-collapsed' })).toBeTruthy();
  });
});
