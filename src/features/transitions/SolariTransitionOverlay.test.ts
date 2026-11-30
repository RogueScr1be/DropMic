import React from 'react';
import { AccessibilityInfo, AppState } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

/* eslint-disable import/first */

import { makeFakeSkImage, makeImageFromView } from '../../../test/mocks/react-native-skia';

jest.mock('expo-audio', () => ({
  setAudioModeAsync: jest.fn(() => Promise.resolve()),
  setIsAudioActiveAsync: jest.fn(() => Promise.resolve()),
  useAudioPlayer: jest.fn(() => ({ pause: jest.fn(), play: jest.fn(), seekTo: jest.fn(() => Promise.resolve()) })),
}));

jest.mock('expo-haptics', () => ({
  ImpactFeedbackStyle: { Light: 'light' },
  impactAsync: jest.fn(() => Promise.resolve()),
}));

/**
 * Collapses `withTiming`/`withSequence`/`withDelay` to a synchronous, always-
 * finished assignment, and `runOnJS` to a direct call — verifies this
 * component's own trigger/midpoint/completion contract, not Reanimated's real
 * frame-by-frame driver (which doesn't run at all under Jest without this).
 */
jest.mock('react-native-reanimated', () => {
  const actual = jest.requireActual('react-native-reanimated') as typeof import('react-native-reanimated');
  return {
    ...actual,
    __esModule: true,
    runOnJS: (fn: (...args: unknown[]) => void) => fn,
    withDelay: (_delay: number, animation: unknown) => animation,
    withSequence: (...animations: unknown[]) => animations[animations.length - 1],
    withTiming: (toValue: number, _config?: unknown, callback?: (finished: boolean) => void) => {
      callback?.(true);
      return toValue;
    },
  };
});

import {
  diagonalIndex,
  maxDiagonalIndex,
  SOLARI_TRANSITION_FALLBACK_HOLD_MS,
  tileLayout,
  useSolariTransition,
} from './SolariTransitionOverlay';

function Harness({ onTrigger, screenCaptureApproved = true }: {
  onTrigger: (trigger: ReturnType<typeof useSolariTransition>['triggerTransition']) => void;
  screenCaptureApproved?: boolean;
}) {
  const { triggerTransition, Overlay } = useSolariTransition(undefined, screenCaptureApproved);
  onTrigger(triggerTransition);
  return React.createElement(React.Fragment, null, Overlay);
}

let renderedTrees: ReactTestRenderer[] = [];

function renderHarness(screenCaptureApproved = true) {
  let trigger!: ReturnType<typeof useSolariTransition>['triggerTransition'];
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(React.createElement(Harness, { onTrigger: (t) => { trigger = t; }, screenCaptureApproved }));
  });
  renderedTrees.push(tree);
  return {
    tree,
    trigger: (onSwap: () => void) => act(() => { trigger(onSwap); }),
    rerender: (nextApproved: boolean) => act(() => {
      tree.update(React.createElement(Harness, { onTrigger: (t) => { trigger = t; }, screenCaptureApproved: nextApproved }));
    }),
  };
}

beforeEach(() => {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  jest.spyOn(AccessibilityInfo, 'addEventListener').mockReturnValue({ remove: jest.fn() } as unknown as ReturnType<typeof AccessibilityInfo.addEventListener>);
  // `AppState.addEventListener` is already a jest mock under this preset
  // (not a real function `jest.spyOn` can cleanly restore), so its call
  // history otherwise accumulates across tests — clear it explicitly.
  jest.spyOn(AppState, 'addEventListener').mockClear().mockReturnValue({ remove: jest.fn() } as unknown as ReturnType<typeof AppState.addEventListener>);
  makeImageFromView.mockImplementation(() => Promise.resolve(makeFakeSkImage()));
});

afterEach(() => {
  renderedTrees.forEach((tree) => { act(() => { try { tree.unmount(); } catch { /* already unmounted */ } }); });
  renderedTrees = [];
  jest.restoreAllMocks();
  makeImageFromView.mockClear();
});

describe('diagonalIndex / maxDiagonalIndex', () => {
  it('sums row and column for the sweep order', () => {
    expect(diagonalIndex(0, 0)).toBe(0);
    expect(diagonalIndex(2, 3)).toBe(5);
  });

  it('is the bottom-right tile\'s diagonal index for a rectangular grid', () => {
    expect(maxDiagonalIndex(6, 4)).toBe(8);
    expect(maxDiagonalIndex(1, 1)).toBe(0);
  });
});

describe('tileLayout', () => {
  it('divides the screen evenly with a gap around and between every tile', () => {
    const { tileWidth, tileHeight } = tileLayout(390, 844, 4, 6, 6);
    expect(tileWidth).toBeCloseTo((390 - 6 * 5) / 4);
    expect(tileHeight).toBeCloseTo((844 - 6 * 7) / 6);
  });
});

describe('useSolariTransition: success path', () => {
  it('renders no overlay until triggered', () => {
    const { tree } = renderHarness();
    expect(tree.root.findAllByProps({ testID: 'solari-transition-overlay' })).toHaveLength(0);
  });

  it('shows a touch-blocking scrim immediately on trigger, before the snapshot resolves', async () => {
    let resolveSnapshot!: (image: ReturnType<typeof makeFakeSkImage>) => void;
    makeImageFromView.mockImplementation(() => new Promise((resolve) => { resolveSnapshot = resolve; }));
    const { tree, trigger } = renderHarness();

    trigger(jest.fn());
    expect(tree.root.findAllByProps({ testID: 'solari-transition-overlay' }).length).toBeGreaterThan(0);
    // Not yet sliced into tiles — still waiting on the snapshot.
    expect(tree.root.findAllByProps({ testID: 'solari-transition-tile-0-0' })).toHaveLength(0);

    await act(async () => { resolveSnapshot(makeFakeSkImage()); await Promise.resolve(); await Promise.resolve(); });
  });

  it('calls the midpoint swap the instant the snapshot grid is reassembled, then clears once the wave completes', async () => {
    const { tree, trigger } = renderHarness();
    const onMidpoint = jest.fn();
    trigger(onMidpoint);
    await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });

    expect(onMidpoint).toHaveBeenCalledTimes(1);
    // With the Reanimated sequence stubbed to finish synchronously the moment the
    // grid mounts, the wave's own completion (the last tile's callback) also
    // fires in that same flush, clearing the overlay.
    expect(tree.root.findAllByProps({ testID: 'solari-transition-overlay' })).toHaveLength(0);
  });

  it('disposes the captured SkImage once the wave completes and the overlay clears', async () => {
    const image = makeFakeSkImage();
    makeImageFromView.mockImplementation(() => Promise.resolve(image));
    const { trigger } = renderHarness();
    trigger(jest.fn());
    await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });

    expect(image.dispose).toHaveBeenCalledTimes(1);
  });

  it('skips the snapshot and flip entirely under reduced motion, swapping immediately', async () => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    const { tree, trigger } = renderHarness();
    const onMidpoint = jest.fn();
    // useReducedMotion() resolves its check asynchronously — let it settle to
    // `true` before triggering, or the trigger would still see the default `false`.
    await act(async () => { await Promise.resolve(); });

    trigger(onMidpoint);

    expect(onMidpoint).toHaveBeenCalledTimes(1);
    expect(makeImageFromView).not.toHaveBeenCalled();
    expect(tree.root.findAllByProps({ testID: 'solari-transition-overlay' })).toHaveLength(0);
  });

  it('skips the snapshot and flip entirely when the screen is not approved for capture, swapping immediately', () => {
    const { tree, trigger } = renderHarness(false);
    const onMidpoint = jest.fn();

    trigger(onMidpoint);

    expect(onMidpoint).toHaveBeenCalledTimes(1);
    expect(makeImageFromView).not.toHaveBeenCalled();
    expect(tree.root.findAllByProps({ testID: 'solari-transition-overlay' })).toHaveLength(0);
  });
});

describe('useSolariTransition: capture failure never exposes an uncovered midpoint', () => {
  beforeEach(() => { jest.useFakeTimers(); });
  afterEach(() => { jest.useRealTimers(); });

  it('on an empty capture, covers the screen, swaps behind the cover, then clears after a brief hold', async () => {
    makeImageFromView.mockImplementation(() => Promise.resolve(null));
    const { tree, trigger } = renderHarness();
    const onMidpoint = jest.fn();

    await trigger(onMidpoint);
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });

    // Covered and swapped, but not yet cleared — the fallback cover is still
    // standing in for the tile grid during its hold.
    expect(onMidpoint).toHaveBeenCalledTimes(1);
    expect(tree.root.findAllByProps({ testID: 'solari-transition-overlay' }).length).toBeGreaterThan(0);

    act(() => { jest.advanceTimersByTime(SOLARI_TRANSITION_FALLBACK_HOLD_MS); });
    expect(tree.root.findAllByProps({ testID: 'solari-transition-overlay' })).toHaveLength(0);
  });

  it('on a rejected capture, covers the screen, swaps behind the cover, then clears after a brief hold', async () => {
    makeImageFromView.mockImplementation(() => Promise.reject(new Error('view not mounted')));
    const { tree, trigger } = renderHarness();
    const onMidpoint = jest.fn();

    await trigger(onMidpoint);
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });

    expect(onMidpoint).toHaveBeenCalledTimes(1);
    expect(tree.root.findAllByProps({ testID: 'solari-transition-overlay' }).length).toBeGreaterThan(0);

    act(() => { jest.advanceTimersByTime(SOLARI_TRANSITION_FALLBACK_HOLD_MS); });
    expect(tree.root.findAllByProps({ testID: 'solari-transition-overlay' })).toHaveLength(0);
  });
});

describe('useSolariTransition: one shared in-flight guard', () => {
  it('ignores a second trigger while a capture is already in flight', async () => {
    let resolveSnapshot: ((image: ReturnType<typeof makeFakeSkImage> | null) => void) | null = null;
    makeImageFromView.mockImplementation(() => new Promise((resolve) => { resolveSnapshot = resolve; }));
    const { trigger } = renderHarness();
    const first = jest.fn();
    const second = jest.fn();

    trigger(first);
    trigger(second);

    expect(first).not.toHaveBeenCalled(); // still capturing, hasn't reached its midpoint yet
    expect(second).not.toHaveBeenCalled(); // the second trigger was dropped outright

    await act(async () => { resolveSnapshot?.(makeFakeSkImage()); await Promise.resolve(); await Promise.resolve(); });
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).not.toHaveBeenCalled();
  });

  it('still blocks a second trigger that would otherwise take the instant-swap path (screen capture no longer approved) while the first is mid-capture', async () => {
    let resolveSnapshot: ((image: ReturnType<typeof makeFakeSkImage> | null) => void) | null = null;
    makeImageFromView.mockImplementation(() => new Promise((resolve) => { resolveSnapshot = resolve; }));
    const { trigger, rerender } = renderHarness(true);
    const first = jest.fn();
    const second = jest.fn();

    trigger(first); // starts a real capture, pending
    rerender(false); // the screen's approval changes mid-flight (e.g. a re-render with different context)
    trigger(second); // would take the instant-swap path on its own — must still be blocked

    expect(first).not.toHaveBeenCalled();
    expect(second).not.toHaveBeenCalled(); // blocked by the shared guard, never queued either

    await act(async () => { resolveSnapshot?.(makeFakeSkImage()); await Promise.resolve(); await Promise.resolve(); });
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).not.toHaveBeenCalled();
  });
});

describe('useSolariTransition: backgrounding mid-flight', () => {
  function getAppStateListener(): (state: string) => void {
    const addEventListener = AppState.addEventListener as jest.MockedFunction<typeof AppState.addEventListener>;
    // The most recently registered "change" listener — this hook's own, for
    // whichever harness is currently mounted.
    const call = addEventListener.mock.calls[addEventListener.mock.calls.length - 1];
    if (!call) {
      throw new Error('No AppState "change" listener was registered.');
    }
    return call[1] as (state: string) => void;
  }

  it('invalidates a pending capture, completes the swap, and never updates state once it resolves late', async () => {
    let resolveSnapshot!: (image: ReturnType<typeof makeFakeSkImage>) => void;
    makeImageFromView.mockImplementation(() => new Promise((resolve) => { resolveSnapshot = resolve; }));
    const { tree, trigger } = renderHarness();
    const onMidpoint = jest.fn();

    trigger(onMidpoint);
    expect(tree.root.findAllByProps({ testID: 'solari-transition-overlay' }).length).toBeGreaterThan(0);

    const lateImage = makeFakeSkImage();
    act(() => { getAppStateListener()('background'); });

    // Backgrounding completed the swap immediately and cleared the overlay —
    // the app must not be left stuck mid-transition on return.
    expect(onMidpoint).toHaveBeenCalledTimes(1);
    expect(tree.root.findAllByProps({ testID: 'solari-transition-overlay' })).toHaveLength(0);

    // The capture that was in flight at the moment of backgrounding resolves
    // late — it must be disposed immediately and never reach state.
    await act(async () => { resolveSnapshot(lateImage); await Promise.resolve(); await Promise.resolve(); });
    expect(lateImage.dispose).toHaveBeenCalledTimes(1);
    expect(onMidpoint).toHaveBeenCalledTimes(1); // still exactly once
    expect(tree.root.findAllByProps({ testID: 'solari-transition-overlay' })).toHaveLength(0);
  });

  it('disposes an already-captured snapshot and clears the tile grid on backgrounding', async () => {
    const image = makeFakeSkImage();
    makeImageFromView.mockImplementation(() => Promise.resolve(image));
    const { tree, trigger } = renderHarness();
    const onMidpoint = jest.fn();

    trigger(onMidpoint);
    await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });
    expect(onMidpoint).toHaveBeenCalledTimes(1); // already swapped via the normal tile path

    act(() => { getAppStateListener()('background'); });

    expect(image.dispose).toHaveBeenCalledTimes(1);
    expect(tree.root.findAllByProps({ testID: 'solari-transition-overlay' })).toHaveLength(0);
    // Backgrounding after an already-completed swap must not invoke it again.
    expect(onMidpoint).toHaveBeenCalledTimes(1);
  });

  it('does nothing when backgrounding while idle', () => {
    renderHarness();
    expect(() => { act(() => { getAppStateListener()('background'); }); }).not.toThrow();
  });
});

describe('useSolariTransition: unmount mid-flight', () => {
  it('invalidates a pending capture and disposes it if it resolves after unmount, without touching state', async () => {
    let resolveSnapshot!: (image: ReturnType<typeof makeFakeSkImage>) => void;
    makeImageFromView.mockImplementation(() => new Promise((resolve) => { resolveSnapshot = resolve; }));
    const { tree, trigger } = renderHarness();
    const onMidpoint = jest.fn();
    trigger(onMidpoint);

    act(() => { tree.unmount(); });
    renderedTrees = renderedTrees.filter((t) => t !== tree);

    const lateImage = makeFakeSkImage();
    // Must not throw (e.g. "can't update state on an unmounted component") and
    // must not invoke the stale swap callback.
    await act(async () => { resolveSnapshot(lateImage); await Promise.resolve(); await Promise.resolve(); });
    expect(lateImage.dispose).toHaveBeenCalledTimes(1);
    expect(onMidpoint).not.toHaveBeenCalled();
  });

  it('disposes an already-captured snapshot on unmount', async () => {
    const image = makeFakeSkImage();
    makeImageFromView.mockImplementation(() => Promise.resolve(image));
    const { tree, trigger } = renderHarness();
    trigger(jest.fn());
    await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); });

    expect(image.dispose).toHaveBeenCalledTimes(1); // already disposed by the normal completion path
    act(() => { tree.unmount(); });
    renderedTrees = renderedTrees.filter((t) => t !== tree);
    expect(image.dispose).toHaveBeenCalledTimes(1); // not double-disposed
  });
});
