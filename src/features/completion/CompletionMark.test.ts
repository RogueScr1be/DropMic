import React from 'react';
import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { Animated, StyleSheet } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';

import { SPARKLE_BURST_MS, SPARKLE_PAUSE_MS } from './completion-sparkle';
import { CompletionMark } from './CompletionMark';

let renderedTrees: ReactTestRenderer[] = [];

function renderMark(reducedMotion: boolean): ReactTestRenderer {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(React.createElement(CompletionMark, { reducedMotion }));
  });
  renderedTrees.push(tree);
  return tree;
}

// The sparkle loop schedules a real `setTimeout` (SPARKLE_PAUSE_MS, 2.3s) on
// mount — without unmounting every tree here, that timer outlives the test
// and fires minutes later against an already-torn-down RN module, crashing
// the whole Jest process. Every other test file in this app's suite already
// unmounts in afterEach; this file needed the same treatment once it grew a
// recurring timer.
afterEach(() => {
  renderedTrees.forEach((tree) => { act(() => { try { tree.unmount(); } catch { /* already unmounted */ } }); });
  renderedTrees = [];
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('CompletionMark', () => {
  it('reaches the completed visual state immediately with Reduced Motion', () => {
    const tree = renderMark(true);
    const checkStyle = StyleSheet.flatten(tree.root.findByProps({ testID: 'completion-mark-check' }).props.style);

    expect(checkStyle.transform).toBeUndefined();
    expect(checkStyle.opacity).toBeUndefined();
    expect(tree.root.findByProps({ testID: 'completion-mark' })).toBeTruthy();
  });

  it('uses a finite opacity-and-scale check entrance in full motion', () => {
    const animation = { start: jest.fn(), stop: jest.fn() } as unknown as ReturnType<typeof Animated.timing>;
    const timingSpy = jest.spyOn(Animated, 'timing').mockImplementation(() => animation);
    const parallelSpy = jest.spyOn(Animated, 'parallel').mockImplementation(() => animation);
    const tree = renderMark(false);
    const checkStyle = StyleSheet.flatten(tree.root.findByProps({ testID: 'completion-mark-check' }).props.style);

    expect(checkStyle.transform).toHaveLength(1);
    expect(checkStyle.transform[0].scale).toBeDefined();
    expect(checkStyle.opacity).toBeDefined();
    expect(timingSpy).toHaveBeenCalledTimes(3);
    expect(parallelSpy).toHaveBeenCalledTimes(1);
  });

  it('never renders the sparkle field under reduced motion', () => {
    const tree = renderMark(true);
    expect(tree.root.findAllByProps({ testID: 'completion-mark-sparkles' })).toHaveLength(0);
  });

  it('renders the (quiet, pre-burst) sparkle field immediately after mount in full motion', () => {
    jest.useFakeTimers();
    const tree = renderMark(false);
    expect(tree.root.findAllByProps({ testID: 'completion-mark-sparkles' }).length).toBeGreaterThan(0);

    // Not yet at the first pause boundary — no burst should have started.
    act(() => { jest.advanceTimersByTime(SPARKLE_PAUSE_MS - 1); });
    expect(tree.root.findAllByProps({ testID: 'completion-mark-sparkles' }).length).toBeGreaterThan(0);
  });

  it('loops the sparkle burst indefinitely without throwing', () => {
    jest.useFakeTimers();
    renderMark(false);

    expect(() => {
      act(() => { jest.advanceTimersByTime((SPARKLE_PAUSE_MS + SPARKLE_BURST_MS) * 3); });
    }).not.toThrow();
  });

  it('stops the sparkle loop on unmount, leaving no pending timer behind', () => {
    jest.useFakeTimers();
    const tree = renderMark(false);
    act(() => { tree.unmount(); });
    renderedTrees = []; // already unmounted above — afterEach shouldn't unmount it again

    expect(() => {
      act(() => { jest.advanceTimersByTime((SPARKLE_PAUSE_MS + SPARKLE_BURST_MS) * 3); });
    }).not.toThrow();
    expect(jest.getTimerCount()).toBe(0);
  });
});
