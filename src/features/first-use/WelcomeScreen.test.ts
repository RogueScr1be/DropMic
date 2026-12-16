import React from 'react';
import { AccessibilityInfo, Animated, Dimensions, StyleSheet } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import { WELCOME_START_BUTTON_HEIGHT, WelcomeScreen } from './WelcomeScreen';
import { minimumTouchTarget } from '@/ui/theme';

// WelcomeScreen's ticker now reuses SolariBoard's own stepping math, which pulls in
// solari-sound (and, transitively, expo-audio) — mocked the same way SolariBoard's
// own test file mocks it.
// The classic suite below runs with the Welcome V2 flag off; the V2 suites switch it on.
const mockWelcomeFlag = { on: false };
jest.mock('@/config/feature-flags', () => {
  const flags = { ...(jest.requireActual('@/config/feature-flags') as object) };
  Object.defineProperty(flags, 'USE_WELCOME_V2', { enumerable: true, get: () => mockWelcomeFlag.on });
  return flags;
});

jest.mock('@/features/solari/solari-sound', () => ({ useClackSound: () => () => undefined, tapSolariHaptic: () => undefined }));

// WelcomeScreen renders SolariTickerRow, which schedules a real setInterval
// (SolariTickerRow.test.ts covers its own flip/timer contract under fake timers).
// Here, a tree this file forgets to unmount leaves that interval running for
// real beyond this file's own test run, eventually firing into a torn-down Jest
// environment and crashing a later file — exactly the leaked-native-driver-timer
// class in docs/failure-log.md. Stub `Animated.timing` and unmount every tree.
function stubTiming() {
  const animation = { start: jest.fn(), stop: jest.fn() } as unknown as ReturnType<typeof Animated.timing>;
  return jest.spyOn(Animated, 'timing').mockReturnValue(animation);
}

let renderedTrees: ReactTestRenderer[] = [];

function render(props: Partial<React.ComponentProps<typeof WelcomeScreen>> = {}) {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(React.createElement(WelcomeScreen, {
      onStart: jest.fn(),
      ...props,
    }));
  });
  renderedTrees.push(tree);
  return tree;
}

function setWindow(width: number, height: number) {
  jest.spyOn(Dimensions, 'get').mockReturnValue({ fontScale: 1, height, scale: 2, width });
}

beforeEach(() => {
  // The classic suite below is the phone layout; iPad (V2) tests set their own window.
  mockWelcomeFlag.on = false;
  setWindow(390, 844);
  jest.spyOn(Animated, 'spring').mockReturnValue({ start: jest.fn(), stop: jest.fn() } as unknown as ReturnType<typeof Animated.spring>);
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  jest.spyOn(AccessibilityInfo, 'addEventListener').mockReturnValue({ remove: jest.fn() } as unknown as ReturnType<typeof AccessibilityInfo.addEventListener>);
  stubTiming();
});

afterEach(() => {
  renderedTrees.forEach((tree) => { act(() => { try { tree.unmount(); } catch { /* already unmounted */ } }); });
  renderedTrees = [];
  jest.restoreAllMocks();
});

describe('WelcomeScreen', () => {
  it('calls onStart immediately when Start is pressed, with nothing else gating it', async () => {
    const onStart = jest.fn();
    const tree = render({ onStart });
    await act(async () => { await Promise.resolve(); });

    tree.root.findByProps({ accessibilityLabel: 'Start' }).props.onPress();

    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it('is tappable on the very first render, before any reduced-motion check resolves', () => {
    // No `await act()` here — Start must already be wired up on the render that
    // comes back synchronously from `create`, not only after a later microtask.
    const onStart = jest.fn();
    const tree = render({ onStart });

    tree.root.findByProps({ accessibilityLabel: 'Start' }).props.onPress();

    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it('gives the Start button a full-width, well-above-minimum touch target', () => {
    expect(WELCOME_START_BUTTON_HEIGHT).toBeGreaterThan(minimumTouchTarget);
    expect(WELCOME_START_BUTTON_HEIGHT).toBeGreaterThanOrEqual(44);

    const tree = render();
    const button = tree.root.findByProps({ accessibilityLabel: 'Start' });
    const flattened = [button.props.style].flat();
    expect(flattened.some((entry) => (entry as { height?: number })?.height === WELCOME_START_BUTTON_HEIGHT)).toBe(true);
    // Full width comes from the wrapping Animated.View (also carrying the press-scale
    // transform), not the button's own style.
    const wrapper = tree.root.findByProps({ accessibilityLabel: 'Start' }).parent!;
    const wrapperStyle = [wrapper.props.style].flat();
    expect(wrapperStyle.some((entry) => (entry as { alignSelf?: string })?.alignSelf === 'stretch')).toBe(true);
  });

  it('scales the button down on press-in and back up on press-out', () => {
    const timing = stubTiming();
    const tree = render();
    const button = tree.root.findByProps({ accessibilityLabel: 'Start' });

    act(() => { button.props.onPressIn(); });
    expect(timing).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ toValue: 0.97, duration: 80 }));

    act(() => { button.props.onPressOut(); });
    expect(timing).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ toValue: 1, duration: 100 }));
  });

  it('shows a default supporting line and an overridden one when supplied', async () => {
    const defaultTree = render();
    await act(async () => { await Promise.resolve(); });
    expect(defaultTree.root.findAll((node) => node.props.children === 'Say It With Your Chest.').length).toBeGreaterThan(0);

    const customTree = render({ supportingLine: 'Practice your next conversation.' });
    await act(async () => { await Promise.resolve(); });
    expect(customTree.root.findAll((node) => node.props.children === 'Practice your next conversation.').length).toBeGreaterThan(0);
  });

  it('renders the headline and the DropMic mark/title', async () => {
    const tree = render();
    await act(async () => { await Promise.resolve(); });
    expect(tree.root.findAll((node) => node.props.children === 'Better').length).toBeGreaterThan(0);
    expect(tree.root.findAll((node) => node.props.children === 'DropMic').length).toBeGreaterThan(0);
  });

  it('shows no error text by default, and the caller\'s message when a persistence failure is reported', async () => {
    const quietTree = render();
    await act(async () => { await Promise.resolve(); });
    expect(quietTree.root.findAllByProps({ accessibilityRole: 'alert' })).toHaveLength(0);

    const errorTree = render({ errorMessage: 'Unable to save your progress. Try again.' });
    await act(async () => { await Promise.resolve(); });
    expect(errorTree.root.findAll((node) => node.props.children === 'Unable to save your progress. Try again.').length).toBeGreaterThan(0);
    // Start must still be tappable — a failed save blocks the transition at the
    // caller, not by disabling this screen's own button.
    errorTree.root.findByProps({ accessibilityLabel: 'Start' }).props.onPress();
  });

  describe('entrance choreography', () => {
    function fireHeroLayout(tree: ReactTestRenderer, height = 120) {
      act(() => {
        tree.root.findByProps({ testID: 'welcome-hero' }).props.onLayout({ nativeEvent: { layout: { height, width: 300, x: 0, y: 0 } } });
      });
    }

    it('never starts the staged reveal until the hero\'s own height has been measured', () => {
      const sequence = jest.spyOn(Animated, 'sequence');
      render();
      expect(sequence).not.toHaveBeenCalled();
    });

    it('starts exactly one staged reveal once the hero is measured, and never replays it on a later re-measure', () => {
      const sequence = jest.spyOn(Animated, 'sequence');
      const tree = render();

      fireHeroLayout(tree);
      expect(sequence).toHaveBeenCalledTimes(1);

      fireHeroLayout(tree, 150); // e.g. a rotation or font-scale change re-measuring the hero
      expect(sequence).toHaveBeenCalledTimes(1);
    });

    it('skips the staged reveal entirely under Reduced Motion', async () => {
      // AccessibilityInfo.isReduceMotionEnabled from beforeEach always resolves
      // false; useReducedMotion's own contract/tests cover the real OS check.
      // Here, overriding the hook's own dependency directly proves the effect's
      // reducedMotion branch, independent of that resolution timing.
      jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
      const sequence = jest.spyOn(Animated, 'sequence');
      const tree = render();
      await act(async () => { await Promise.resolve(); }); // let useReducedMotion's resolved check land
      fireHeroLayout(tree);
      expect(sequence).not.toHaveBeenCalled();
    });

    it('keeps DropMic, the supporting line, and Start mounted (not conditionally rendered) throughout the reveal', () => {
      // These must exist in the tree from the very first render — gating their
      // mount on reveal stage, rather than just their opacity, would silently
      // break the "Start is tappable immediately" contract covered above.
      const tree = render();
      expect(tree.root.findAll((node) => node.props.children === 'DropMic').length).toBeGreaterThan(0);
      expect(tree.root.findAll((node) => node.props.children === 'Say It With Your Chest.').length).toBeGreaterThan(0);
      expect(tree.root.findAllByProps({ accessibilityLabel: 'Start' }).length).toBeGreaterThan(0);

      fireHeroLayout(tree);

      expect(tree.root.findAll((node) => node.props.children === 'DropMic').length).toBeGreaterThan(0);
      expect(tree.root.findAllByProps({ accessibilityLabel: 'Start' }).length).toBeGreaterThan(0);
      tree.root.findByProps({ accessibilityLabel: 'Start' }).props.onPress();
    });

    it('cleans up its entrance animation on unmount, leaving nothing pending', () => {
      const sequence = { start: jest.fn(), stop: jest.fn() } as unknown as ReturnType<typeof Animated.sequence>;
      jest.spyOn(Animated, 'sequence').mockReturnValue(sequence);
      const tree = render();
      fireHeroLayout(tree);
      expect(sequence.start).toHaveBeenCalledTimes(1);

      act(() => { tree.unmount(); });

      expect(sequence.stop).toHaveBeenCalledTimes(1);
    });
  });
});

describe('Welcome stage V2 (USE_WELCOME_V2)', () => {
  beforeEach(() => { mockWelcomeFlag.on = true; });

  it('iPad: stage with a recessed housing and a Start button capped at 400x64', () => {
    setWindow(820, 1180);
    const tree = render();
    expect(tree.root.findAllByProps({ testID: 'welcome-stage-v2' }).length).toBeGreaterThan(0);
    expect(tree.root.findAllByProps({ testID: 'welcome-housing' })[0]).toBeDefined();
    const flat = StyleSheet.flatten(tree.root.findAllByProps({ testID: 'welcome-start' })[0].props.style);
    expect(flat.width).toBe(400);
    expect(flat.height).toBe(64);
  });

  it('iPhone: full-stage-width Start at 58pt, and Start is tappable immediately', () => {
    setWindow(393, 852);
    const onStart = jest.fn();
    const tree = render({ onStart });
    const start = tree.root.findAllByProps({ testID: 'welcome-start' })[0];
    const flat = StyleSheet.flatten(start.props.style);
    expect(flat.width).toBe(353);
    expect(flat.height).toBe(58);
    act(() => { start.props.onPress(); });
    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it('flag off restores the classic layout', () => {
    mockWelcomeFlag.on = false;
    setWindow(820, 1180);
    expect(render().root.findAllByProps({ testID: 'welcome-stage-v2' })).toHaveLength(0);
  });
});
