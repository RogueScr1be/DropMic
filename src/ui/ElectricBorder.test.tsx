import React from 'react';
import { Text } from 'react-native';
import { act, create } from 'react-test-renderer';
import { describe, expect, it, jest } from '@jest/globals';

/* eslint-disable import/first */

// Same collapse ActionButtonRingAccent.test.tsx uses — the shared clock
// settles synchronously on mount, enough to verify wiring without throwing.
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

import { ElectricBorder } from './ElectricBorder';

describe('ElectricBorder as a precise overlay (explicit width/height)', () => {
  it('renders the accent overlay once a real size is given', () => {
    let tree!: ReturnType<typeof create>;
    act(() => { tree = create(React.createElement(ElectricBorder, { color: '#7DF9FF', height: 60, width: 320 })); });
    expect(tree.root.findAllByProps({ testID: 'electric-border-accent' }).length).toBeGreaterThan(0);
    act(() => { tree.unmount(); });
  });

  it('renders nothing for a zero size', () => {
    let tree!: ReturnType<typeof create>;
    act(() => { tree = create(React.createElement(ElectricBorder, { color: '#7DF9FF', height: 0, width: 0 })); });
    expect(tree.root.findAllByProps({ testID: 'electric-border-accent' })).toHaveLength(0);
    act(() => { tree.unmount(); });
  });

  it('renders nothing under reduced motion', () => {
    let tree!: ReturnType<typeof create>;
    act(() => { tree = create(React.createElement(ElectricBorder, { color: '#7DF9FF', height: 60, reducedMotion: true, width: 320 })); });
    expect(tree.root.findAllByProps({ testID: 'electric-border-accent' })).toHaveLength(0);
    act(() => { tree.unmount(); });
  });

  it('does not render the self-measuring wrapper when width/height are given', () => {
    let tree!: ReturnType<typeof create>;
    act(() => { tree = create(React.createElement(ElectricBorder, { color: '#7DF9FF', height: 60, width: 320 })); });
    expect(tree.root.findAllByProps({ testID: 'electric-border' })).toHaveLength(0);
    act(() => { tree.unmount(); });
  });

  it('does not throw across a resize', () => {
    let tree!: ReturnType<typeof create>;
    act(() => { tree = create(React.createElement(ElectricBorder, { color: '#7DF9FF', height: 60, width: 320 })); });
    expect(() => { act(() => { tree.update(React.createElement(ElectricBorder, { color: '#7DF9FF', height: 80, width: 280 })); }); }).not.toThrow();
    act(() => { tree.unmount(); });
  });

  it('traces exactly on the measured edge when outset is 0 (the default)', () => {
    let tree!: ReturnType<typeof create>;
    act(() => { tree = create(React.createElement(ElectricBorder, { color: '#7DF9FF', height: 60, width: 320 })); });
    const overlay = tree.root.findByProps({ testID: 'electric-border-accent' });
    expect(overlay.props.style).toMatchObject({ bottom: 0, left: 0, right: 0, top: 0 });
    act(() => { tree.unmount(); });
  });

  it('expands outward by `outset` so it reads as a halo outside the measured edge, not a stroke on top of it', () => {
    let tree!: ReturnType<typeof create>;
    act(() => { tree = create(React.createElement(ElectricBorder, { color: '#7DF9FF', height: 60, outset: 6, width: 320 })); });
    const overlay = tree.root.findByProps({ testID: 'electric-border-accent' });
    expect(overlay.props.style).toMatchObject({ bottom: -6, left: -6, right: -6, top: -6 });
    act(() => { tree.unmount(); });
  });

  it('clamps an out-of-range strands count without throwing', () => {
    let tree!: ReturnType<typeof create>;
    expect(() => {
      act(() => { tree = create(React.createElement(ElectricBorder, { color: '#7DF9FF', height: 60, strands: 99, width: 320 })); });
    }).not.toThrow();
    act(() => { tree.unmount(); });
  });
});

describe('ElectricBorder as a self-measuring wrapper', () => {
  it('always renders its children, accent or not', () => {
    let tree!: ReturnType<typeof create>;
    act(() => {
      tree = create(React.createElement(ElectricBorder, { color: '#7DF9FF' }, React.createElement(Text, { testID: 'child' }, 'content')));
    });
    expect(tree.root.findAllByProps({ testID: 'child' }).length).toBeGreaterThan(0);
    act(() => { tree.unmount(); });
  });

  it('shows no accent before layout fires', () => {
    let tree!: ReturnType<typeof create>;
    act(() => {
      tree = create(React.createElement(ElectricBorder, { color: '#7DF9FF' }, React.createElement(Text, {}, 'content')));
    });
    expect(tree.root.findAllByProps({ testID: 'electric-border-accent' })).toHaveLength(0);
    act(() => { tree.unmount(); });
  });
});
