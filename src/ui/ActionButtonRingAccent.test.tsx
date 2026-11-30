import React from 'react';
import { act, create } from 'react-test-renderer';
import { describe, expect, it, jest } from '@jest/globals';

/* eslint-disable import/first */

/**
 * `withTiming` is collapsed to its finished `toValue` (as in SolariTransitionOverlay's
 * own tests) and `withRepeat` is a pass-through of its first argument — under
 * that combination the shared value driving this component settles at its
 * `RING_TOTAL_MS` endpoint synchronously on mount, which is enough to verify
 * the component renders, wires its derived values without throwing, and
 * respects the width/height guard. The actual draw/hold/fade timing curve is
 * covered directly, at arbitrary intermediate times, by action-button-accents.test.ts.
 */
jest.mock('react-native-reanimated', () => {
  const actual = jest.requireActual('react-native-reanimated') as typeof import('react-native-reanimated');
  return {
    ...actual,
    __esModule: true,
    withRepeat: (animation: unknown) => animation,
    withTiming: (toValue: number, _config?: unknown, callback?: (finished: boolean) => void) => {
      callback?.(true);
      return toValue;
    },
  };
});

import { ActionButtonRingAccent } from './ActionButtonRingAccent';

describe('ActionButtonRingAccent', () => {
  it('renders nothing before the button has been measured (zero size)', () => {
    let tree!: ReturnType<typeof create>;
    act(() => { tree = create(React.createElement(ActionButtonRingAccent, { height: 0, radius: 14, width: 0 })); });
    expect(tree.root.findAllByProps({ testID: 'action-button-ring-accent' })).toHaveLength(0);
    act(() => { tree.unmount(); });
  });

  it('renders the overlay once a real size is known', () => {
    let tree!: ReturnType<typeof create>;
    act(() => { tree = create(React.createElement(ActionButtonRingAccent, { height: 60, radius: 14, width: 320 })); });
    expect(tree.root.findAllByProps({ testID: 'action-button-ring-accent' }).length).toBeGreaterThan(0);
    act(() => { tree.unmount(); });
  });

  it('does not throw across a resize', () => {
    let tree!: ReturnType<typeof create>;
    act(() => { tree = create(React.createElement(ActionButtonRingAccent, { height: 60, radius: 14, width: 320 })); });
    expect(() => { act(() => { tree.update(React.createElement(ActionButtonRingAccent, { height: 72, radius: 14, width: 280 })); }); }).not.toThrow();
    act(() => { tree.unmount(); });
  });

  it('does not throw across a radius change (e.g. a resize that also changes `large`)', () => {
    let tree!: ReturnType<typeof create>;
    act(() => { tree = create(React.createElement(ActionButtonRingAccent, { height: 60, radius: 14, width: 320 })); });
    expect(() => { act(() => { tree.update(React.createElement(ActionButtonRingAccent, { height: 80, radius: 20, width: 320 })); }); }).not.toThrow();
    act(() => { tree.unmount(); });
  });
});
