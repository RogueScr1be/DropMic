import React from 'react';
import { Animated, AppState, Text } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import {
  changeWords,
  COMPARE_REVEAL_DURATION_MS,
  dimensionChangeLabel,
  dimensionChanges,
  resetRevealedComparisonsForTests,
  TakeTwoCompare,
} from './TakeTwoCompare';
import type { TakeTwoComparison } from '../../../supabase/functions/_shared/take-two';

const comparison: TakeTwoComparison = {
  baseline: {
    runId: 'run-a', attemptId: 'attempt-a', createdAt: '2026-11-21T10:00:00.000Z',
    scores: { clarity: 0.5, structure: 0.625, specificity: 0.875, concision: 0.75 },
    metrics: { wordCount: 100, wordsPerMinute: 100, fillerWordCount: 4 },
  },
  followUp: {
    runId: 'run-b', attemptId: 'attempt-b', createdAt: '2026-11-21T11:00:00.000Z',
    scores: { clarity: 0.75, structure: 0.625, specificity: 0.75, concision: 0.875 },
    metrics: { wordCount: 120, wordsPerMinute: 110, fillerWordCount: 2 },
  },
  deltas: {
    scores: { clarity: 0.25, structure: 0, specificity: -0.125, concision: 0.125 },
    metrics: { wordCount: 20, wordsPerMinute: 10, fillerWordCount: -2 },
  },
};

function stubAnimations() {
  const animation = { start: jest.fn(), stop: jest.fn() } as unknown as ReturnType<typeof Animated.timing>;
  const timing = jest.spyOn(Animated, 'timing').mockReturnValue(animation);
  return { animation, timing };
}

function render(props: Partial<React.ComponentProps<typeof TakeTwoCompare>> = {}) {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(React.createElement(TakeTwoCompare, { comparison, prompt: 'Synthetic prompt', reducedMotion: false, ...props }));
  });
  return renderer;
}

function texts(renderer: ReactTestRenderer) {
  return renderer.root.findAllByType(Text).map((node) => {
    const children = node.props.children;
    return Array.isArray(children) ? children.join('') : String(children);
  });
}

describe('TakeTwoCompare', () => {
  beforeEach(() => resetRevealedComparisonsForTests());
  afterEach(() => { jest.restoreAllMocks(); });

  it('derives whole-number before/after values and their visible difference', () => {
    expect(dimensionChanges(comparison).map(({ label, before, after, change }) => [label, before, after, change])).toEqual([
      ['Clarity', 50, 75, 25],
      ['Structure', 63, 63, 0],
      ['Specificity', 88, 75, -13],
      ['Concision', 75, 88, 13],
    ]);
  });

  it('states higher, lower, and unchanged scores with equal, neutral wording', () => {
    expect(changeWords(25)).toEqual({ symbol: '↑', text: '25 higher', spoken: 'up 25' });
    expect(changeWords(-13)).toEqual({ symbol: '↓', text: '13 lower', spoken: 'down 13' });
    expect(changeWords(0)).toEqual({ symbol: '=', text: 'No change', spoken: 'no change' });
    const renderer = render();
    const strings = texts(renderer);
    expect(strings).toEqual(expect.arrayContaining(['↑ 25 higher', '↓ 13 lower', '= No change', '50 → 75', '88 → 75']));
    expect(strings.some((text) => /better|worse|improv|declin/i.test(text))).toBe(false);
  });

  it('gives each dimension one spoken label with both takes and the change', () => {
    const renderer = render();
    expect(renderer.root.findByProps({ accessibilityLabel: 'Specificity: Take 1 88, Take 2 75, down 13' })).toBeTruthy();
    expect(renderer.root.findByProps({ accessibilityLabel: 'Structure: Take 1 63, Take 2 63, no change' })).toBeTruthy();
    expect(renderer.root.findByProps({ accessibilityLabel: 'Words: Take 1 100, Take 2 120. Words per minute: Take 1 100, Take 2 110. Filler words: Take 1 4, Take 2 2' })).toBeTruthy();
  });

  it('shows final values immediately and runs one native-driven sweep', () => {
    const { animation, timing } = stubAnimations();
    const renderer = render();
    expect(texts(renderer)).toContain('50 → 75');
    expect(timing).toHaveBeenCalledTimes(1);
    expect(timing.mock.calls[0][1]).toEqual(expect.objectContaining({ duration: COMPARE_REVEAL_DURATION_MS, toValue: 1, useNativeDriver: true }));
    act(() => renderer.unmount());
    expect(animation.stop).toHaveBeenCalled();
  });

  it('does not animate under Reduced Motion or when returning to a viewed pair', () => {
    const { timing } = stubAnimations();
    render({ reducedMotion: true });
    expect(timing).not.toHaveBeenCalled();
    const first = render();
    act(() => first.unmount());
    timing.mockClear();
    render();
    expect(timing).not.toHaveBeenCalled();
  });

  it('settles when the app leaves the foreground', () => {
    const { animation } = stubAnimations();
    let listener: ((state: string) => void) | undefined;
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, callback) => {
      listener = callback as (state: string) => void;
      return { remove: jest.fn() } as unknown as ReturnType<typeof AppState.addEventListener>;
    });
    render();
    act(() => listener?.('background'));
    expect(animation.stop).toHaveBeenCalled();
  });

  it('marks an invalid score unavailable instead of inventing a change', () => {
    const broken = { ...comparison, followUp: { ...comparison.followUp, scores: { ...comparison.followUp.scores, clarity: Number.NaN } } };
    const row = dimensionChanges(broken)[0];
    expect(row).toEqual({ key: 'clarity', label: 'Clarity', before: 50, after: null, change: null });
    expect(dimensionChangeLabel(row)).toBe('Clarity: comparison unavailable');
  });
});
