import React from 'react';
import { Text } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, describe, expect, it, jest } from '@jest/globals';

/* eslint-disable import/first */

jest.mock('react-native-reanimated', () => {
  const actual = jest.requireActual('react-native-reanimated') as typeof import('react-native-reanimated');
  return {
    ...actual,
    __esModule: true,
    withTiming: (toValue: number, _config?: unknown, callback?: (finished: boolean) => void) => {
      callback?.(true);
      return toValue;
    },
  };
});

import { StudioDigitCell } from './StudioDigitCell';
import { StudioDigitTimer } from './StudioDigitTimer';

let renderedTrees: ReactTestRenderer[] = [];

function renderTimer(props: Partial<React.ComponentProps<typeof StudioDigitTimer>> = {}): ReactTestRenderer {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(React.createElement(StudioDigitTimer, { color: '#081F33', fontSize: 78, value: '00:27', ...props }));
  });
  renderedTrees.push(tree);
  return tree;
}

afterEach(() => {
  renderedTrees.forEach((tree) => { act(() => { try { tree.unmount(); } catch { /* already unmounted */ } }); });
  renderedTrees = [];
  jest.restoreAllMocks();
});

describe('StudioDigitTimer', () => {
  it('always renders the real value as an accessible, live-updating Text', () => {
    const tree = renderTimer({ value: '00:27' });
    const accessible = tree.root.findAllByType(Text).find((node) => node.props.accessibilityLiveRegion === 'polite');
    expect(accessible?.props.children).toBe('00:27');
  });

  it('renders one decorative cell per character, hidden from screen readers', () => {
    const tree = renderTimer({ value: '00:27' });
    expect(tree.root.findAllByType(StudioDigitCell)).toHaveLength(5); // "0","0",":","2","7"

    const hiddenRow = tree.root.findByProps({ importantForAccessibility: 'no-hide-descendants' });
    expect(hiddenRow.props.accessibilityElementsHidden).toBe(true);
  });

  it('renders a single cell for a single-character countdown value', () => {
    const tree = renderTimer({ value: 3 });
    expect(tree.root.findAllByType(StudioDigitCell)).toHaveLength(1);
  });

  it('updates both the accessible text and the cell count when the value changes', () => {
    const tree = renderTimer({ value: '1' });
    act(() => { tree.update(React.createElement(StudioDigitTimer, { color: '#081F33', fontSize: 78, value: '00:30' })); });

    const accessible = tree.root.findAllByType(Text).find((node) => node.props.accessibilityLiveRegion === 'polite');
    expect(accessible?.props.children).toBe('00:30');
    expect(tree.root.findAllByType(StudioDigitCell)).toHaveLength(5);
  });

  it('renders the vignette backdrop by default', () => {
    const tree = renderTimer();
    expect(tree.root.findAllByProps({ pointerEvents: 'none' }).length).toBeGreaterThan(0);
  });

  it('suppresses the vignette under reduced motion', () => {
    const tree = renderTimer({ reducedMotion: true });
    expect(tree.root.findAllByProps({ pointerEvents: 'none' })).toHaveLength(0);
    // The real value and its decorative cells are still present.
    expect(tree.root.findAllByType(StudioDigitCell).length).toBeGreaterThan(0);
  });
});
