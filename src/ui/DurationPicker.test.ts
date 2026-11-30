import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { act, create } from 'react-test-renderer';
import { describe, expect, it, jest } from '@jest/globals';

import { DurationPicker } from './DurationPicker';

describe('DurationPicker: large', () => {
  function render(large: boolean) {
    let tree!: ReturnType<typeof create>;
    act(() => {
      tree = create(React.createElement(DurationPicker, { large, onChange: jest.fn(), selected: 30 }));
    });
    return tree.root;
  }

  it('enlarges each tile and its number/unit text when large', () => {
    const defaultRoot = render(false);
    const largeRoot = render(true);

    const defaultOption = StyleSheet.flatten(defaultRoot.findAllByProps({ accessibilityRole: 'radio' })[0].props.style({ pressed: false }));
    const largeOption = StyleSheet.flatten(largeRoot.findAllByProps({ accessibilityRole: 'radio' })[0].props.style({ pressed: false }));
    expect(largeOption.minHeight).toBeGreaterThan(defaultOption.minHeight as number);

    const defaultNumber = StyleSheet.flatten(defaultRoot.findAllByType(Text)[0].props.style);
    const largeNumber = StyleSheet.flatten(largeRoot.findAllByType(Text)[0].props.style);
    expect(largeNumber.fontSize).toBeGreaterThan(defaultNumber.fontSize as number);

    const defaultUnit = StyleSheet.flatten(defaultRoot.findAllByType(Text)[1].props.style);
    const largeUnit = StyleSheet.flatten(largeRoot.findAllByType(Text)[1].props.style);
    expect(largeUnit.fontSize).toBeGreaterThan(defaultUnit.fontSize as number);
  });
});
