import React from 'react';
import { Animated, AppState, Text } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import {
  dimensionFraction,
  displayPercent,
  resetRevealedScoresForTests,
  ringSegmentPieces,
  ScoreReveal,
  SCORE_REVEAL_DURATION_MS,
} from './ScoreReveal';

const dimensions = { clarity: 0.75, structure: 0.625, specificity: 0.5, concision: 0.875 };

function stubAnimations() {
  const animation = { start: jest.fn(), stop: jest.fn() } as unknown as ReturnType<typeof Animated.timing>;
  const timing = jest.spyOn(Animated, 'timing').mockReturnValue(animation);
  const parallel = jest.spyOn(Animated, 'parallel').mockReturnValue(animation);
  return { animation, timing, parallel };
}

function render(props: Partial<React.ComponentProps<typeof ScoreReveal>> = {}) {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(React.createElement(ScoreReveal, {
      category: 'Debate',
      dimensions,
      dropScore: 69,
      reducedMotion: false,
      runId: 'run-1',
      ...props,
    }));
  });
  return renderer;
}

function texts(renderer: ReactTestRenderer) {
  return renderer.root.findAllByType(Text).map((node) => node.props.children);
}

describe('ScoreReveal', () => {
  beforeEach(() => resetRevealedScoresForTests());
  afterEach(() => { jest.restoreAllMocks(); });

  it('shows the final whole-number values on the first frame', () => {
    stubAnimations();
    const renderer = render();
    expect(texts(renderer)).toEqual(expect.arrayContaining(['Debate', 69, 75, 63, 50, 88]));
    expect(renderer.root.findByProps({ accessibilityLabel: 'Drop Score: 69 percent' })).toBeTruthy();
    expect(renderer.root.findByProps({ accessibilityLabel: 'Structure: 63 percent' })).toBeTruthy();
    expect(renderer.root.findByProps({ accessibilityLabel: 'Quick Read scores' })).toBeTruthy();
  });

  it('runs one native-driven 560 ms sweep and stops it on unmount', () => {
    const { animation, timing } = stubAnimations();
    const renderer = render();
    const sweep = timing.mock.calls.find((call) => call[1].duration === SCORE_REVEAL_DURATION_MS);
    expect(sweep?.[1]).toEqual(expect.objectContaining({ toValue: 1, useNativeDriver: true }));
    expect(timing.mock.calls.every((call) => call[1].useNativeDriver === true)).toBe(true);
    act(() => renderer.unmount());
    expect(animation.stop).toHaveBeenCalled();
  });

  it('shows the settled state immediately with Reduced Motion', () => {
    const { timing } = stubAnimations();
    const renderer = render({ reducedMotion: true });
    expect(timing).not.toHaveBeenCalled();
    expect(texts(renderer)).toEqual(expect.arrayContaining([75, 63, 50, 88]));
  });

  it('renders an already-viewed result settled instead of replaying', () => {
    const { timing } = stubAnimations();
    const first = render({ runId: 'run-seen' });
    act(() => first.unmount());
    timing.mockClear();
    render({ runId: 'run-seen' });
    expect(timing).not.toHaveBeenCalled();
    render({ runId: 'run-new' });
    expect(timing).toHaveBeenCalled();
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

  it('withholds the Drop Score when the task was not met', () => {
    stubAnimations();
    const renderer = render({ dropScore: null });
    expect(renderer.root.findByProps({ accessibilityLabel: 'Drop Score: unavailable because the task was not met' })).toBeTruthy();
    expect(texts(renderer)).toContain('Task not met');
  });

  it('marks a missing or invalid dimension unavailable instead of inventing a value', () => {
    stubAnimations();
    const renderer = render({ dimensions: { ...dimensions, clarity: Number.NaN, concision: 1.4 } });
    expect(renderer.root.findByProps({ accessibilityLabel: 'Clarity: unavailable' })).toBeTruthy();
    expect(renderer.root.findByProps({ accessibilityLabel: 'Concision: unavailable' })).toBeTruthy();
  });

  it('uses the prompt category for the ring label and falls back when absent', () => {
    stubAnimations();
    expect(texts(render({ category: 'Playful' }))).toContain('Playful');
    expect(texts(render({ category: null, runId: 'run-2' }))).toContain('Your Drop');
  });

  it('keeps the shared rounding and validity rules', () => {
    expect(displayPercent(0.625)).toBe(63);
    expect(displayPercent(0.125)).toBe(13);
    expect(dimensionFraction(0)).toBe(0);
    expect(dimensionFraction(-0.1)).toBeNull();
    expect(dimensionFraction('0.5')).toBeNull();
  });

  it('draws ring segments in dimension order with fill proportional to the score', () => {
    expect(ringSegmentPieces({ index: 0, size: 184, fraction: 0 })).toHaveLength(0);
    const full = ringSegmentPieces({ index: 1, size: 184, fraction: 1 });
    expect(full[0].angle).toBe(95);
    expect(full.at(-1)?.angle).toBe(175);
    const half = ringSegmentPieces({ index: 2, size: 184, fraction: 0.5 });
    expect(half.at(-1)?.angle).toBe(225);
    const thresholds = half.map((piece) => piece.threshold);
    expect(thresholds[0]).toBe(0);
    expect(thresholds.at(-1)).toBe(1);
    expect(thresholds.every((value, index) => index === 0 || value > thresholds[index - 1])).toBe(true);
  });
});
