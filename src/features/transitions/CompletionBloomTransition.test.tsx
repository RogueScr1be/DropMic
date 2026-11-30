import React from 'react';
import * as Haptics from 'expo-haptics';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, describe, expect, it, jest } from '@jest/globals';

import { CompletionBloomTransition } from './CompletionBloomTransition';
import { COLLAPSE_END_MS, TOTAL_SEQUENCE_MS } from './completion-reveal';

let renderedTrees: ReactTestRenderer[] = [];

function renderBloom(props: Partial<React.ComponentProps<typeof CompletionBloomTransition>> = {}): ReactTestRenderer {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(
      React.createElement(CompletionBloomTransition, { active: false, color: '#102A43', isReady: false, reducedMotion: false, ...props }),
    );
  });
  renderedTrees.push(tree);
  return tree;
}

afterEach(() => {
  renderedTrees.forEach((tree) => { act(() => { try { tree.unmount(); } catch { /* already unmounted */ } }); });
  renderedTrees = [];
  jest.useRealTimers();
});

describe('CompletionBloomTransition', () => {
  it('renders nothing while inactive', () => {
    const tree = renderBloom({ active: false });
    expect(tree.root.findAllByProps({ testID: 'completion-bloom-transition' })).toHaveLength(0);
  });

  it('shows the badge (with no canvas yet) once active but not yet ready', () => {
    const tree = renderBloom({ active: true, isReady: false });
    expect(tree.root.findAllByProps({ testID: 'completion-bloom-transition' }).length).toBeGreaterThan(0);
    expect(tree.root.findAllByProps({ testID: 'completion-bloom-canvas' })).toHaveLength(0);
  });

  it('renders nothing at all under reduced motion, even while active and ready', () => {
    const tree = renderBloom({ active: true, isReady: true, reducedMotion: true });
    expect(tree.root.findAllByProps({ testID: 'completion-bloom-transition' })).toHaveLength(0);
  });

  it('keeps showing the plain badge (never starts the reveal) while not yet ready, however long it waits', () => {
    jest.useFakeTimers();
    const tree = renderBloom({ active: true, isReady: false });
    act(() => { jest.advanceTimersByTime(5000); });
    expect(tree.root.findAllByProps({ testID: 'completion-bloom-transition' }).length).toBeGreaterThan(0);
    expect(tree.root.findAllByProps({ testID: 'completion-bloom-canvas' })).toHaveLength(0);
  });

  it('starts the reveal canvas the moment it becomes ready', () => {
    jest.useFakeTimers();
    const tree = renderBloom({ active: true, isReady: false });
    expect(tree.root.findAllByProps({ testID: 'completion-bloom-canvas' })).toHaveLength(0);
    act(() => { tree.update(React.createElement(CompletionBloomTransition, { active: true, color: '#102A43', isReady: true, reducedMotion: false })); });
    expect(tree.root.findAllByProps({ testID: 'completion-bloom-canvas' }).length).toBeGreaterThan(0);
  });

  it('unmounts the whole overlay once the full reveal sequence has finished', () => {
    jest.useFakeTimers();
    const tree = renderBloom({ active: true, isReady: true });
    act(() => { jest.advanceTimersByTime(TOTAL_SEQUENCE_MS + 1); });
    expect(tree.root.findAllByProps({ testID: 'completion-bloom-transition' })).toHaveLength(0);
  });

  it('is still covering just before the sequence ends', () => {
    jest.useFakeTimers();
    const tree = renderBloom({ active: true, isReady: true });
    act(() => { jest.advanceTimersByTime(TOTAL_SEQUENCE_MS - 10); });
    expect(tree.root.findAllByProps({ testID: 'completion-bloom-transition' }).length).toBeGreaterThan(0);
  });

  it('fires exactly one success haptic as the collapse finishes, not before and not twice', () => {
    jest.useFakeTimers();
    const spy = jest.spyOn(Haptics, 'notificationAsync').mockResolvedValue();
    renderBloom({ active: true, isReady: true });
    act(() => { jest.advanceTimersByTime(COLLAPSE_END_MS - 10); });
    expect(spy).not.toHaveBeenCalled();
    act(() => { jest.advanceTimersByTime(20); });
    expect(spy).toHaveBeenCalledTimes(1);
    act(() => { jest.advanceTimersByTime(TOTAL_SEQUENCE_MS); });
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });

  it('a late isReady flicker never restarts an already-finished reveal', () => {
    jest.useFakeTimers();
    const tree = renderBloom({ active: true, isReady: true });
    act(() => { jest.advanceTimersByTime(TOTAL_SEQUENCE_MS + 1); });
    expect(tree.root.findAllByProps({ testID: 'completion-bloom-transition' })).toHaveLength(0);
    act(() => { tree.update(React.createElement(CompletionBloomTransition, { active: true, color: '#102A43', isReady: false, reducedMotion: false })); });
    act(() => { tree.update(React.createElement(CompletionBloomTransition, { active: true, color: '#102A43', isReady: true, reducedMotion: false })); });
    expect(tree.root.findAllByProps({ testID: 'completion-bloom-transition' })).toHaveLength(0);
  });

  it('resets cleanly if deactivated mid-reveal and does not throw when reactivated later', () => {
    jest.useFakeTimers();
    const tree = renderBloom({ active: true, isReady: true });
    act(() => { jest.advanceTimersByTime(100); });
    act(() => { tree.update(React.createElement(CompletionBloomTransition, { active: false, color: '#102A43', isReady: false, reducedMotion: false })); });
    expect(tree.root.findAllByProps({ testID: 'completion-bloom-transition' })).toHaveLength(0);

    expect(() => {
      act(() => { tree.update(React.createElement(CompletionBloomTransition, { active: true, color: '#102A43', isReady: false, reducedMotion: false })); });
    }).not.toThrow();
    expect(tree.root.findAllByProps({ testID: 'completion-bloom-transition' }).length).toBeGreaterThan(0);
  });

  it('does not throw across unmount mid-reveal', () => {
    jest.useFakeTimers();
    const tree = renderBloom({ active: true, isReady: true });
    act(() => { jest.advanceTimersByTime(300); });
    expect(() => { act(() => { tree.unmount(); }); }).not.toThrow();
  });
});
