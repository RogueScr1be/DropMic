import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, describe, expect, it, jest } from '@jest/globals';

import { DropMicLiquidLoader } from './DropMicLiquidLoader';
import { DRAIN_DURATION_MS, READY_SURGE_DURATION_MS } from './liquid-loading';

let renderedTrees: ReactTestRenderer[] = [];

function renderLoader(props: Partial<React.ComponentProps<typeof DropMicLiquidLoader>> = {}): ReactTestRenderer {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(React.createElement(DropMicLiquidLoader, { reducedMotion: false, ...props }));
  });
  renderedTrees.push(tree);
  return tree;
}

afterEach(() => {
  renderedTrees.forEach((tree) => { act(() => { try { tree.unmount(); } catch { /* already unmounted */ } }); });
  renderedTrees = [];
  jest.useRealTimers();
});

describe('DropMicLiquidLoader', () => {
  it('renders with the default "Analyzing Your Drop" label, spelled out across its three buoyant words', () => {
    const tree = renderLoader();
    expect(tree.root.findAllByProps({ testID: 'dropmic-liquid-loader' }).length).toBeGreaterThan(0);
    // The visible presentation is three independent floating words, not one
    // line — but the full phrase still exists as a single accessible node.
    expect(tree.root.findByProps({ children: 'ANALYZING' })).toBeTruthy();
    expect(tree.root.findByProps({ children: 'YOUR' })).toBeTruthy();
    expect(tree.root.findByProps({ children: 'DROP' })).toBeTruthy();
    expect(tree.root.findByProps({ children: 'Analyzing Your Drop' })).toBeTruthy();
  });

  it('shows the stage-derived label when a real client-observed stage is reported', () => {
    const tree = renderLoader({ stage: 'uploading' });
    expect(tree.root.findByProps({ children: 'Uploading your saved Drop' })).toBeTruthy();
  });

  it('accepts a custom label, overriding both the generic and stage-derived ones', () => {
    const tree = renderLoader({ label: 'Hang tight', stage: 'waiting' });
    expect(tree.root.findByProps({ children: 'Hang tight' })).toBeTruthy();
  });

  it('does not throw toggling isReady on and off', () => {
    const tree = renderLoader({ isReady: false });
    expect(() => {
      act(() => { tree.update(React.createElement(DropMicLiquidLoader, { isReady: true, reducedMotion: false })); });
    }).not.toThrow();
  });

  // Real timers throughout this file, not jest.useFakeTimers(): the ready
  // surge's own clock runs through Reanimated's useFrameCallback, whose
  // non-native test fallback schedules through a mocked
  // requestAnimationFrame that crashes (`registerFrameCallback` on an
  // undefined registry) when fake timers are advanced across it. Real,
  // bounded waits exercise the actual plain-JS setTimeout `onRevealComplete`
  // is driven by (see the component's own comment) without ever touching
  // that frame-callback path at all.
  it('calls onRevealComplete exactly once, at or after the ready surge\'s own duration — never before', async () => {
    const onRevealComplete = jest.fn();
    const tree = renderLoader({ isReady: false, onRevealComplete });
    act(() => { tree.update(React.createElement(DropMicLiquidLoader, { isReady: true, onRevealComplete, reducedMotion: false })); });

    await act(async () => { await new Promise((resolve) => { setTimeout(resolve, READY_SURGE_DURATION_MS - 60); }); });
    expect(onRevealComplete).not.toHaveBeenCalled();

    await act(async () => { await new Promise((resolve) => { setTimeout(resolve, 120); }); });
    expect(onRevealComplete).toHaveBeenCalledTimes(1);

    await act(async () => { await new Promise((resolve) => { setTimeout(resolve, READY_SURGE_DURATION_MS); }); });
    expect(onRevealComplete).toHaveBeenCalledTimes(1);
  });

  it('never calls onRevealComplete while not ready, however long it waits', async () => {
    const onRevealComplete = jest.fn();
    renderLoader({ isReady: false, onRevealComplete });
    await act(async () => { await new Promise((resolve) => { setTimeout(resolve, READY_SURGE_DURATION_MS + 100); }); });
    expect(onRevealComplete).not.toHaveBeenCalled();
  });

  it('calls onRevealComplete synchronously once ready, under reduced motion — no surge to wait for', () => {
    const onRevealComplete = jest.fn();
    const tree = renderLoader({ isReady: false, onRevealComplete, reducedMotion: true });
    expect(onRevealComplete).not.toHaveBeenCalled();
    act(() => { tree.update(React.createElement(DropMicLiquidLoader, { isReady: true, onRevealComplete, reducedMotion: true })); });
    expect(onRevealComplete).toHaveBeenCalledTimes(1);
  });

  it('renders the same static fallback used on web under reduced motion, carrying the label', () => {
    // Platform.OS isn't mocked 'web' here (no existing precedent for that in
    // this codebase) — reducedMotion exercises the exact same fallback
    // branch (`useStaticFallback`), so this still covers that code path.
    const tree = renderLoader({ reducedMotion: true, stage: 'comparing' });
    expect(tree.root.findAllByProps({ testID: 'dropmic-liquid-loader' }).length).toBeGreaterThan(0);
    expect(tree.root.findByProps({ children: 'Comparing your two takes' })).toBeTruthy();
  });

  it('keeps the decorative canvas (and the three floating words) out of the accessibility tree; only the full-phrase label is announced', () => {
    const tree = renderLoader();
    const label = tree.root.findByProps({ children: 'Analyzing Your Drop' });
    expect(label.props.accessibilityLiveRegion).toBe('polite');
    expect(tree.root.findByProps({ children: 'ANALYZING' }).props.accessibilityElementsHidden).toBe(true);
  });

  it('does not throw across unmount mid-surge', async () => {
    const tree = renderLoader({ isReady: true });
    await act(async () => { await new Promise((resolve) => { setTimeout(resolve, 100); }); });
    expect(() => { act(() => { tree.unmount(); }); }).not.toThrow();
  });

  it('does not throw toggling didFail on and off', () => {
    const tree = renderLoader({ didFail: false });
    expect(() => {
      act(() => { tree.update(React.createElement(DropMicLiquidLoader, { didFail: true, reducedMotion: false })); });
    }).not.toThrow();
  });

  it('calls onDrainComplete exactly once, at or after the drain\'s own duration — never before', async () => {
    const onDrainComplete = jest.fn();
    const tree = renderLoader({ didFail: false, onDrainComplete });
    act(() => { tree.update(React.createElement(DropMicLiquidLoader, { didFail: true, onDrainComplete, reducedMotion: false })); });

    await act(async () => { await new Promise((resolve) => { setTimeout(resolve, DRAIN_DURATION_MS - 80); }); });
    expect(onDrainComplete).not.toHaveBeenCalled();

    await act(async () => { await new Promise((resolve) => { setTimeout(resolve, 150); }); });
    expect(onDrainComplete).toHaveBeenCalledTimes(1);

    await act(async () => { await new Promise((resolve) => { setTimeout(resolve, DRAIN_DURATION_MS); }); });
    expect(onDrainComplete).toHaveBeenCalledTimes(1);
  });

  it('never calls onDrainComplete while not failed, however long it waits', async () => {
    const onDrainComplete = jest.fn();
    renderLoader({ didFail: false, onDrainComplete });
    await act(async () => { await new Promise((resolve) => { setTimeout(resolve, DRAIN_DURATION_MS + 100); }); });
    expect(onDrainComplete).not.toHaveBeenCalled();
  });

  it('calls onDrainComplete synchronously once failed, under reduced motion — no drain to wait for', () => {
    const onDrainComplete = jest.fn();
    const tree = renderLoader({ didFail: false, onDrainComplete, reducedMotion: true });
    expect(onDrainComplete).not.toHaveBeenCalled();
    act(() => { tree.update(React.createElement(DropMicLiquidLoader, { didFail: true, onDrainComplete, reducedMotion: true })); });
    expect(onDrainComplete).toHaveBeenCalledTimes(1);
  });

  it('never calls both onRevealComplete and onDrainComplete for the same mount', async () => {
    const onRevealComplete = jest.fn();
    const onDrainComplete = jest.fn();
    const tree = renderLoader({ didFail: false, isReady: false, onDrainComplete, onRevealComplete });
    act(() => { tree.update(React.createElement(DropMicLiquidLoader, { didFail: true, isReady: false, onDrainComplete, onRevealComplete, reducedMotion: false })); });
    await act(async () => { await new Promise((resolve) => { setTimeout(resolve, DRAIN_DURATION_MS + READY_SURGE_DURATION_MS + 100); }); });
    expect(onDrainComplete).toHaveBeenCalledTimes(1);
    expect(onRevealComplete).not.toHaveBeenCalled();
  });

  it('does not throw across unmount mid-drain', async () => {
    const tree = renderLoader({ didFail: true });
    await act(async () => { await new Promise((resolve) => { setTimeout(resolve, 100); }); });
    expect(() => { act(() => { tree.unmount(); }); }).not.toThrow();
  });
});
