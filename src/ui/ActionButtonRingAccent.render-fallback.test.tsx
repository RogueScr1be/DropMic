import React from 'react';
import { act, create } from 'react-test-renderer';
import { describe, expect, it, jest } from '@jest/globals';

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

describe('ActionButtonRingAccent render fallback', () => {
  it('recovers when Skia renders without its native module', () => {
    jest.doMock('@shopify/react-native-skia', () => ({
      BlurMask: () => null,
      Canvas: () => {
        throw new Error('RNSkiaModule missing');
      },
      Group: () => null,
      Path: () => null,
    }));
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { ActionButtonRingAccent } = require('./ActionButtonRingAccent') as typeof import('./ActionButtonRingAccent');
    let tree!: ReturnType<typeof create>;
    act(() => {
      tree = create(React.createElement(ActionButtonRingAccent, { height: 60, radius: 14, width: 320 }));
    });
    expect(tree.root.findByProps({ testID: 'action-button-ring-fallback' })).toBeTruthy();
    act(() => tree.unmount());
  });
});
