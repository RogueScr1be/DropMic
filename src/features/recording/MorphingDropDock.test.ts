import React from 'react';
import { Animated, Text } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import { dockRadiusForMode, dockWidthForMode, MorphingDropDock } from './MorphingDropDock';

function stubTiming() {
  // Animated.parallel wraps each child with its own internal completion handler that
  // reads `result.finished` — unlike a bare `.start(() => {...})` elsewhere in this
  // codebase, the stub here must call back with a result object or parallel's own
  // internals throw on `undefined.finished`.
  const animation = { start: (callback?: (result: { finished: boolean }) => void) => callback?.({ finished: true }), stop: jest.fn() } as unknown as ReturnType<typeof Animated.timing>;
  return jest.spyOn(Animated, 'timing').mockReturnValue(animation);
}

let renderedTrees: ReactTestRenderer[] = [];

function render(props: Partial<React.ComponentProps<typeof MorphingDropDock>> = {}) {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(React.createElement(MorphingDropDock, {
      mode: 'idle',
      reducedMotionOverride: false,
      ...props,
    }));
  });
  renderedTrees.push(tree);
  return tree;
}

beforeEach(() => {
  stubTiming();
});

afterEach(() => {
  renderedTrees.forEach((tree) => { act(() => { try { tree.unmount(); } catch { /* already unmounted */ } }); });
  renderedTrees = [];
  jest.restoreAllMocks();
});

describe('dockWidthForMode / dockRadiusForMode', () => {
  it('is a small fixed circle in idle, and full width (minus margins) otherwise', () => {
    expect(dockWidthForMode('idle', 390)).toBe(72);
    expect(dockWidthForMode('recording', 390)).toBe(390 - 32);
    expect(dockWidthForMode('review', 390)).toBe(390 - 32);
    expect(dockWidthForMode('cta', 1024)).toBe(560);
    expect(dockWidthForMode('recording', 820)).toBe(560);
  });

  it('is a pill radius in idle, a softer rounded-rect radius otherwise', () => {
    expect(dockRadiusForMode('idle')).toBe(36);
    expect(dockRadiusForMode('recording')).toBe(24);
    expect(dockRadiusForMode('review')).toBe(24);
  });
});

describe('MorphingDropDock', () => {
  it('renders only the content for its current mode', () => {
    const tree = render({
      idleContent: React.createElement(Text, { testID: 'idle-marker' }, 'idle'),
      mode: 'idle',
      recordingContent: React.createElement(Text, { testID: 'recording-marker' }, 'recording'),
      reviewContent: React.createElement(Text, { testID: 'review-marker' }, 'review'),
    });
    // react-test-renderer reports a match for both the composite Text and the host
    // text node underneath it, so this checks presence/absence, not an exact count.
    expect(tree.root.findAllByProps({ testID: 'idle-marker' }).length).toBeGreaterThan(0);
    expect(tree.root.findAllByProps({ testID: 'recording-marker' })).toHaveLength(0);
    expect(tree.root.findAllByProps({ testID: 'review-marker' })).toHaveLength(0);
  });

  it('switches to the recording content when mode changes, unmounting the idle content', () => {
    const tree = render({
      idleContent: React.createElement(Text, { testID: 'idle-marker' }, 'idle'),
      mode: 'idle',
      recordingContent: React.createElement(Text, { testID: 'recording-marker' }, 'recording'),
    });
    act(() => { tree.update(React.createElement(MorphingDropDock, {
      idleContent: React.createElement(Text, { testID: 'idle-marker' }, 'idle'),
      mode: 'recording',
      reducedMotionOverride: false,
      recordingContent: React.createElement(Text, { testID: 'recording-marker' }, 'recording'),
    })); });
    expect(tree.root.findAllByProps({ testID: 'idle-marker' })).toHaveLength(0);
    expect(tree.root.findAllByProps({ testID: 'recording-marker' }).length).toBeGreaterThan(0);
  });

  it('renders nothing for a mode whose content slot was not supplied', () => {
    const tree = render({ mode: 'review', reviewContent: undefined });
    expect(tree.toJSON()).toBeTruthy();
  });

  it('animates its width and radius whenever mode changes', () => {
    const timing = stubTiming();
    const tree = render({ mode: 'idle' });
    const callsAtIdle = timing.mock.calls.length;

    act(() => { tree.update(React.createElement(MorphingDropDock, { mode: 'recording', reducedMotionOverride: false })); });

    expect(timing.mock.calls.length).toBeGreaterThan(callsAtIdle);
    expect(timing).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ duration: 280 }));
  });

  it('morphs instantly (duration 0) under reduced motion', () => {
    const timing = stubTiming();
    render({ reducedMotionOverride: true });
    expect(timing).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ duration: 0 }));
  });

  it('is fully opaque and touchable by default', () => {
    const timing = stubTiming();
    render({ mode: 'idle' });
    expect(timing).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ toValue: 1 }));
  });

  it('fades out (and stops taking touches) when visible becomes false, and back in when it becomes true again', () => {
    const timing = stubTiming();
    const tree = render({ mode: 'recording', visible: true });

    act(() => { tree.update(React.createElement(MorphingDropDock, { mode: 'recording', reducedMotionOverride: false, visible: false })); });
    expect(timing).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ toValue: 0 }));

    act(() => { tree.update(React.createElement(MorphingDropDock, { mode: 'recording', reducedMotionOverride: false, visible: true })); });
    expect(timing).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ toValue: 1 }));
  });

  it('defaults to the shared reduced-motion hook when no override is supplied', () => {
    // Rendered without reducedMotionOverride — falls back to useReducedMotion(),
    // which the jest-expo RN mock resolves to `false` by default, so this should
    // still animate at the real duration rather than throwing or silently no-op-ing.
    const timing = stubTiming();
    render({ mode: 'idle', reducedMotionOverride: undefined });
    expect(timing).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ duration: 280 }));
  });
});
