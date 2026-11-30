import React from 'react';
import { StyleSheet } from 'react-native';
import { act, create } from 'react-test-renderer';
import { describe, expect, it, jest } from '@jest/globals';

/* eslint-disable import/first */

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

import { ActionButtonFlashAccent } from './ActionButtonFlashAccent';

describe('ActionButtonFlashAccent', () => {
  it('renders a white overlay matching the given corner radius', () => {
    let tree!: ReturnType<typeof create>;
    act(() => { tree = create(React.createElement(ActionButtonFlashAccent, { radius: 20 })); });

    const overlay = tree.root.findByProps({ testID: 'action-button-flash-accent' });
    const style = StyleSheet.flatten(overlay.props.style);
    expect(style.backgroundColor).toBe('#FFFFFF');
    expect(style.borderRadius).toBe(20);

    act(() => { tree.unmount(); });
  });

  it('does not throw across a radius change', () => {
    let tree!: ReturnType<typeof create>;
    act(() => { tree = create(React.createElement(ActionButtonFlashAccent, { radius: 14 })); });
    expect(() => { act(() => { tree.update(React.createElement(ActionButtonFlashAccent, { radius: 20 })); }); }).not.toThrow();
    act(() => { tree.unmount(); });
  });
});
