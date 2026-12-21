import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, describe, expect, it, jest } from '@jest/globals';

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

import { ActionButton } from './ActionButton';
import { colors } from './theme';

let renderedTrees: ReactTestRenderer[] = [];

function renderButton(props: Partial<React.ComponentProps<typeof ActionButton>> = {}): ReactTestRenderer {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(React.createElement(ActionButton, { label: 'Let’s Go!', onPress: jest.fn(), ...props }));
  });
  renderedTrees.push(tree);
  return tree;
}

function fireLayout(tree: ReactTestRenderer, width = 320, height = 60) {
  act(() => {
    tree.root.findByProps({ accessibilityRole: 'button' }).props.onLayout({ nativeEvent: { layout: { height, width, x: 0, y: 0 } } });
  });
}

afterEach(() => {
  renderedTrees.forEach((tree) => { act(() => { try { tree.unmount(); } catch { /* already unmounted */ } }); });
  renderedTrees = [];
  jest.restoreAllMocks();
});

const ACCENT_TEST_IDS = ['action-button-ring-accent', 'action-button-flash-accent'];

function expectNoAccents(tree: ReactTestRenderer) {
  for (const testID of ACCENT_TEST_IDS) {
    expect(tree.root.findAllByProps({ testID })).toHaveLength(0);
  }
}

describe('ActionButton: accents', () => {
  it('renders no accents by default, before and after layout', () => {
    const tree = renderButton();
    expectNoAccents(tree);

    fireLayout(tree);

    expectNoAccents(tree);
  });

  it('does not render the ring accent until a real layout size is known, then renders it', () => {
    const tree = renderButton({ neonRingAccent: true });
    expect(tree.root.findAllByProps({ testID: 'action-button-ring-accent' })).toHaveLength(0);

    fireLayout(tree);

    expect(tree.root.findAllByProps({ testID: 'action-button-ring-accent' }).length).toBeGreaterThan(0);
  });

  it('renders the flash accent immediately — it needs no measured layout size', () => {
    const tree = renderButton({ flashAccent: true });
    expect(tree.root.findAllByProps({ testID: 'action-button-flash-accent' }).length).toBeGreaterThan(0);
  });

  it('can render both accents on the same button at once', () => {
    const tree = renderButton({ flashAccent: true, neonRingAccent: true });
    fireLayout(tree);

    for (const testID of ACCENT_TEST_IDS) {
      expect(tree.root.findAllByProps({ testID }).length).toBeGreaterThan(0);
    }
  });

  it('suppresses all accents under reduced motion, even with a known layout size', () => {
    const tree = renderButton({ flashAccent: true, neonRingAccent: true, reducedMotion: true });
    fireLayout(tree);

    expectNoAccents(tree);
  });

  it('suppresses all accents while the button is disabled', () => {
    const tree = renderButton({ disabled: true, flashAccent: true, neonRingAccent: true });
    fireLayout(tree);

    expectNoAccents(tree);
  });

  it('still calls onPress normally with an accent enabled — the accents never intercept touches', () => {
    const onPress = jest.fn();
    const tree = renderButton({ neonRingAccent: true, onPress });
    fireLayout(tree);

    act(() => { tree.root.findByProps({ accessibilityRole: 'button' }).props.onPress(); });

    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe('ActionButton: depress pulse', () => {
  it('applies a scale transform to the button when flashAccent is on', () => {
    const tree = renderButton({ flashAccent: true });
    const scaled = tree.root.findAll((node) => {
      const style = node.props.style;
      if (!style) return false;
      const flat = StyleSheet.flatten(Array.isArray(style) ? style : [style]) as { transform?: unknown };
      return Array.isArray(flat.transform);
    });
    expect(scaled.length).toBeGreaterThan(0);
  });
});

describe('ActionButton: large', () => {
  it('is the standard 60pt-minimum height by default', () => {
    const tree = renderButton();
    const button = tree.root.findByProps({ accessibilityRole: 'button' });
    expect(StyleSheet.flatten(button.props.style({ pressed: false })).minHeight).toBe(60);
  });

  it('grows taller and the label gets a bigger font when large', () => {
    const tree = renderButton({ large: true });
    const button = tree.root.findByProps({ accessibilityRole: 'button' });
    const label = tree.root.findAllByType(Text)[0];
    const buttonStyle = StyleSheet.flatten(button.props.style({ pressed: false }));
    const labelStyle = StyleSheet.flatten(label.props.style);

    expect(buttonStyle.minHeight).toBeGreaterThan(60);
    expect(labelStyle.fontSize).toBeGreaterThan(14);
  });

  it('inverts a primary button to cream with dark text on a dark surface', () => {
    const tree = renderButton({ onDarkSurface: true });
    const button = tree.root.findByProps({ accessibilityRole: 'button' });
    const label = tree.root.findAllByType(Text)[0];
    expect(StyleSheet.flatten(button.props.style({ pressed: false })).backgroundColor).toBe(colors.stageText);
    expect(StyleSheet.flatten(label.props.style).color).toBe(colors.textInverse);
  });
});
