import React from 'react';
import { Animated, AppState, StyleSheet, Text } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import {
  nextTickerIndex,
  paddedTickerWord,
  SOLARI_TICKER_DEFAULT_INTERVAL_MS,
  SOLARI_TICKER_FLIP_DURATION_MS,
  SolariTickerRow,
  tickerAccessibilitySummary,
  tickerTileSteps,
} from './SolariTickerRow';

// SolariTickerRow imports its stepping math from SolariBoard, which itself imports
// solari-sound (and, transitively, expo-audio) — the same reason SolariBoard.test.ts
// mocks this module, needed here too now that this file shares that dependency.
jest.mock('@/features/solari/solari-sound', () => ({ useClackSound: () => () => undefined, tapSolariHaptic: () => undefined }));

function stubTiming() {
  const animation = { start: (callback?: () => void) => callback?.(), stop: jest.fn() } as unknown as ReturnType<typeof Animated.timing>;
  return jest.spyOn(Animated, 'timing').mockReturnValue(animation);
}

/** Steps the slowest column in a row of this width takes to land — how long a full drum-roll to a new word takes. */
function maxStepsFor(columnCount: number) {
  return Math.max(...Array.from({ length: columnCount }, (_, column) => tickerTileSteps(column)));
}

// Every rendered tree is unmounted in afterEach — the component's effect cleanup
// clears its own setInterval, but a tree a test forgets to unmount leaves that
// interval pending against the shared fake-timer clock for every test after it,
// including the "clears its interval on unmount" check below.
let renderedTrees: ReactTestRenderer[] = [];

function render(props: Partial<React.ComponentProps<typeof SolariTickerRow>> = {}) {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(React.createElement(SolariTickerRow, {
      reducedMotion: false,
      words: ['ONE', 'TWO', 'THREE'],
      ...props,
    }));
  });
  renderedTrees.push(tree);
  return tree;
}

/** Finishes the row's current drum-roll (mount's reveal-in, or an in-flight word change). */
function finishCurrentRoll(columnCount: number) {
  act(() => { jest.advanceTimersByTime(maxStepsFor(columnCount) * SOLARI_TICKER_FLIP_DURATION_MS); });
}

/** Advances past one full word-change cycle: the row's own interval, then the drum-roll to the new word. */
function advanceOneWordChange(columnCount: number) {
  act(() => { jest.advanceTimersByTime(SOLARI_TICKER_DEFAULT_INTERVAL_MS); });
  finishCurrentRoll(columnCount);
}

/** Reads every settled tile's `current` character, in column order, as one string. */
function settledWord(tree: ReactTestRenderer, columnCount: number) {
  return Array.from({ length: columnCount }, (_, column) => {
    const node = tree.root.findAllByProps({ testID: `solari-ticker-tile-${column}` })
      .find((candidate) => 'current' in candidate.props);
    return (node?.props.current ?? '') || ' ';
  }).join('');
}

// jest-expo's RN mock defaults AppState.currentState to undefined, not 'active' —
// the same gap DropWait.test.tsx already works around. Default it to 'active' so
// animation-dependent tests don't have to each set it up themselves; the one test
// that needs 'background' at mount overrides and restores it individually.
let originalCurrentState: PropertyDescriptor | undefined;

beforeEach(() => {
  jest.useFakeTimers();
  stubTiming();
  originalCurrentState = Object.getOwnPropertyDescriptor(AppState, 'currentState');
  Object.defineProperty(AppState, 'currentState', { configurable: true, value: 'active' });
});

afterEach(() => {
  renderedTrees.forEach((tree) => { act(() => { try { tree.unmount(); } catch { /* already unmounted */ } }); });
  renderedTrees = [];
  if (originalCurrentState) {
    Object.defineProperty(AppState, 'currentState', originalCurrentState);
  }
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('paddedTickerWord', () => {
  it('upper-cases, pads short words, and truncates long ones to the exact column count', () => {
    expect(paddedTickerWord('hi', 5)).toBe('HI   ');
    expect(paddedTickerWord('toolong', 4)).toBe('TOOL');
    expect(paddedTickerWord('OK', 2)).toBe('OK');
  });

  it('drops characters outside the supported ticker alphabet rather than misrendering them', () => {
    expect(paddedTickerWord('héllo', 5)).toBe('HLLO ');
  });
});

describe('nextTickerIndex', () => {
  it('wraps back to the start after the last word', () => {
    expect(nextTickerIndex(0, 3)).toBe(1);
    expect(nextTickerIndex(2, 3)).toBe(0);
  });

  it('holds at 0 for a single-word or empty list', () => {
    expect(nextTickerIndex(0, 1)).toBe(0);
    expect(nextTickerIndex(0, 0)).toBe(0);
  });
});

describe('tickerAccessibilitySummary', () => {
  it('joins every word into one static, lower-cased sentence', () => {
    expect(tickerAccessibilitySummary(['PITCHING', 'SMALL TALK', 'DEBATING'])).toBe('Pitching, small talk, and debating.');
  });

  it('handles one word and an empty list', () => {
    expect(tickerAccessibilitySummary(['ONLY'])).toBe('Only.');
    expect(tickerAccessibilitySummary([])).toBe('');
  });
});

describe('tickerTileSteps', () => {
  it('gives different columns different landing step counts, so the row arrives unevenly like the real board', () => {
    const steps = Array.from({ length: 8 }, (_, column) => tickerTileSteps(column));
    expect(new Set(steps).size).toBeGreaterThan(1);
    steps.forEach((value) => expect(value).toBeGreaterThan(0));
  });
});

describe('SolariTickerRow', () => {
  it('renders one tile per character of the longest word, padded to that width', () => {
    const tree = render({ words: ['A', 'BB', 'CCC'] });
    // react-test-renderer reports a match for both the composite tile and the host
    // View underneath it, so this checks presence/absence, not an exact count.
    expect(tree.root.findAllByProps({ testID: 'solari-ticker-tile-0' }).length).toBeGreaterThan(0);
    expect(tree.root.findAllByProps({ testID: 'solari-ticker-tile-2' }).length).toBeGreaterThan(0);
    expect(tree.root.findAllByProps({ testID: 'solari-ticker-tile-3' })).toHaveLength(0);
  });

  it('stretches each character across its tile so a lone "I" cannot shrink to nothing', () => {
    // Regression test for the exact bug documented in docs/failure-log.md
    // ("Solari board: blank 'I' tiles") — this row's own tile styling is a
    // separate copy of SolariBoard's fix, not a shared one, so it can (and did)
    // drift out of sync when rewritten.
    const tree = render({ reducedMotion: true, words: ['INTERVIEWS'] });
    const tile = tree.root.findAllByProps({ testID: 'solari-ticker-tile-0' })
      .find((candidate) => candidate.type !== Text && 'current' in candidate.props);
    const style = StyleSheet.flatten(tile?.findAllByType(Text)[0].props.style);
    expect(style).toEqual(expect.objectContaining({ alignSelf: 'stretch', textAlign: 'center' }));
  });

  it('gives the row one static accessibility summary of all words, not a per-flip announcement', () => {
    const tree = render({ words: ['PITCHING', 'SMALL TALK', 'DEBATING'] });
    const node = tree.root.findByProps({ accessibilityRole: 'text' });
    expect(node.props.accessibilityLabel).toBe('Pitching, small talk, and debating.');
    advanceOneWordChange(10);
    // The summary lists every word up front — it does not change as the display cycles.
    expect(tree.root.findByProps({ accessibilityRole: 'text' }).props.accessibilityLabel).toBe('Pitching, small talk, and debating.');
  });

  it('drum-rolls in on mount and settles on real words from the list, advancing and looping on its own interval', () => {
    // A generously large interval relative to the roll duration (480ms for 5 columns)
    // keeps each cycle's extra roll time from ever drifting into the next word
    // change's own fixed-period boundary across several chained cycles below.
    const tree = render({ intervalMs: 5000, words: ['ONE', 'TWO', 'THREE'] });
    finishCurrentRoll(5); // "THREE" is the longest word, so every row in this test is 5 columns wide
    expect(settledWord(tree, 5)).toBe('ONE  ');
    act(() => { jest.advanceTimersByTime(5000); });
    finishCurrentRoll(5);
    expect(settledWord(tree, 5)).toBe('TWO  ');
    act(() => { jest.advanceTimersByTime(5000); });
    finishCurrentRoll(5);
    expect(settledWord(tree, 5)).toBe('THREE');
    act(() => { jest.advanceTimersByTime(5000); });
    finishCurrentRoll(5);
    expect(settledWord(tree, 5)).toBe('ONE  '); // wrapped back to the first word
  });

  it('never schedules a flip when reduced motion is on, settles immediately, and renders without animated flap layers', () => {
    const timing = stubTiming();
    const tree = render({ reducedMotion: true });
    advanceOneWordChange(5);
    expect(timing).not.toHaveBeenCalled();
    expect(settledWord(tree, 5)).toBe('ONE  ');
  });

  it('never schedules a flip for a single-word list — nothing to advance to', () => {
    const timing = stubTiming();
    render({ words: ['ONLY'] });
    advanceOneWordChange(10);
    expect(timing).not.toHaveBeenCalled();
  });

  it('pauses while the app is backgrounded and resumes when it returns to active', () => {
    const timing = stubTiming();
    const tree = render();
    finishCurrentRoll(5); // settle the mount's own reveal-in before testing backgrounding
    timing.mockClear();
    // jest.restoreAllMocks() doesn't clear an auto-mocked jest.fn()'s own call
    // history, so earlier tests' registrations are still in .mock.calls — take the
    // most recent 'change' registration, which is this render's own listener.
    const calls = (AppState.addEventListener as jest.Mock).mock.calls as [string, (state: string) => void][];
    const listener = [...calls].reverse().find(([event]) => event === 'change')?.[1];
    if (!listener) {
      throw new Error('SolariTickerRow did not register an AppState change listener');
    }

    act(() => { listener('background'); });
    advanceOneWordChange(5);
    expect(timing).not.toHaveBeenCalled();
    expect(settledWord(tree, 5)).toBe('ONE  '); // held in place, not silently advanced while backgrounded

    act(() => { listener('active'); });
    advanceOneWordChange(5);
    expect(timing).toHaveBeenCalled();
  });

  it('starts paused when mounted while already backgrounded, from AppState.currentState at mount', () => {
    const originalDescriptor = Object.getOwnPropertyDescriptor(AppState, 'currentState');
    Object.defineProperty(AppState, 'currentState', { configurable: true, value: 'background' });
    try {
      const timing = stubTiming();
      render();
      advanceOneWordChange(5);
      expect(timing).not.toHaveBeenCalled();
    } finally {
      if (originalDescriptor) {
        Object.defineProperty(AppState, 'currentState', originalDescriptor);
      }
    }
  });

  it('pauses while isScreenFocused is false', () => {
    const timing = stubTiming();
    render({ isScreenFocused: false });
    advanceOneWordChange(5);
    expect(timing).not.toHaveBeenCalled();
  });

  it('lands columns at different times rather than every tile settling at once, like the real board\'s uneven arrival', () => {
    const tree = render({ words: ['AAAAA', 'BBBBB'] });
    const columnSteps = Array.from({ length: 5 }, (_, column) => tickerTileSteps(column));
    const minSteps = Math.min(...columnSteps);
    const maxSteps = Math.max(...columnSteps);
    expect(maxSteps).toBeGreaterThan(minSteps); // the jitter must actually produce a spread to test against

    act(() => { jest.advanceTimersByTime(minSteps * SOLARI_TICKER_FLIP_DURATION_MS); });
    const settledAtMinSteps = Array.from({ length: 5 }, (_, column) => {
      const node = tree.root.findAllByProps({ testID: `solari-ticker-tile-${column}` })
        .find((candidate) => 'next' in candidate.props);
      return node?.props.next === null;
    });
    expect(settledAtMinSteps.some(Boolean)).toBe(true); // the fastest column(s) have already landed...
    expect(settledAtMinSteps.every(Boolean)).toBe(false); // ...while a slower one is still mid-roll
  });

  it('clears its own interval on unmount — no more flips are ever scheduled afterward', () => {
    // jest.getTimerCount() also counts RN/Animated's own internal timer bookkeeping
    // for every Animated.Value created, so it isn't a clean proxy for "my one
    // setInterval is gone." Asserting on the actual observable effect — no further
    // Animated.timing call — is what the component's contract promises.
    const timing = stubTiming();
    const tree = render();
    finishCurrentRoll(5); // completes the mount reveal-in, which itself calls Animated.timing
    timing.mockClear();
    act(() => { tree.unmount(); });
    advanceOneWordChange(5);
    expect(timing).not.toHaveBeenCalled();
  });

  it('runs a full flip animation call with the board\'s own flip duration when motion is enabled', () => {
    const timing = stubTiming();
    render();
    expect(timing).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ duration: SOLARI_TICKER_FLIP_DURATION_MS, toValue: 1 }));
  });
});
