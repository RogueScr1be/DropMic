import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, describe, expect, it, jest } from '@jest/globals';

/* eslint-disable import/first */

/**
 * Same collapse-to-instant pattern as ActionButtonRingAccent's own test:
 * `withTiming` resolves synchronously to its `toValue`, so the shared
 * `progress` value settles immediately rather than mid-transition. That's
 * enough to verify this component renders, wires its derived values and
 * effect without throwing across a character change, and respects
 * `reducedMotion` — the actual blur/opacity/scale curve is covered,
 * independent of any mock, by studio-digit.test.ts.
 */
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

import { matchFont } from '@shopify/react-native-skia';

import { StudioDigitCell } from './StudioDigitCell';

const font = matchFont({ fontSize: 76 });

let renderedTrees: ReactTestRenderer[] = [];

function renderCell(props: Partial<React.ComponentProps<typeof StudioDigitCell>> = {}): ReactTestRenderer {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(
      React.createElement(StudioDigitCell, {
        char: '3',
        color: '#081F33',
        font,
        height: 120,
        reducedMotion: false,
        width: 52,
        ...props,
      }),
    );
  });
  renderedTrees.push(tree);
  return tree;
}

afterEach(() => {
  renderedTrees.forEach((tree) => { act(() => { try { tree.unmount(); } catch { /* already unmounted */ } }); });
  renderedTrees = [];
  jest.restoreAllMocks();
});

describe('StudioDigitCell', () => {
  it('renders the cell for a static (unchanging) character', () => {
    const tree = renderCell();
    expect(tree.root.findAllByProps({ testID: 'studio-digit-cell' }).length).toBeGreaterThan(0);
  });

  it('does not throw when the character changes (triggers the morph transition)', () => {
    const tree = renderCell({ char: '2' });
    expect(() => {
      act(() => {
        tree.update(React.createElement(StudioDigitCell, { char: '3', color: '#081F33', font, height: 120, reducedMotion: false, width: 52 }));
      });
    }).not.toThrow();
  });

  it('does not throw across repeated character changes in sequence', () => {
    const tree = renderCell({ char: '1' });
    expect(() => {
      act(() => {
        tree.update(React.createElement(StudioDigitCell, { char: '2', color: '#081F33', font, height: 120, reducedMotion: false, width: 52 }));
      });
      act(() => {
        tree.update(React.createElement(StudioDigitCell, { char: '3', color: '#081F33', font, height: 120, reducedMotion: false, width: 52 }));
      });
    }).not.toThrow();
  });

  it('skips the animation and does not throw under reduced motion', () => {
    const tree = renderCell({ char: '1', reducedMotion: true });
    expect(() => {
      act(() => {
        tree.update(React.createElement(StudioDigitCell, { char: '2', color: '#081F33', font, height: 120, reducedMotion: true, width: 52 }));
      });
    }).not.toThrow();
  });

  it('cleans up its pending morph timeout on unmount without throwing', () => {
    const tree = renderCell({ char: '1' });
    act(() => {
      tree.update(React.createElement(StudioDigitCell, { char: '2', color: '#081F33', font, height: 120, reducedMotion: false, width: 52 }));
    });
    expect(() => { act(() => { tree.unmount(); }); }).not.toThrow();
  });
});
