import React from 'react';
import { View, type ViewProps } from 'react-native';

/**
 * A minimal stand-in for `react-native-safe-area-context` in tests — the
 * library's own official jest mock (`react-native-safe-area-context/jest/mock`)
 * only exposes its hooks via a single `export default {...}` object, which
 * doesn't line up with this codebase's plain named imports
 * (`import { useSafeAreaInsets } from ...`) once compiled, and throws
 * "is not a function". None of this app's current usages need real device
 * insets in a test — just a value that doesn't throw outside a real
 * `<SafeAreaProvider>`.
 */
export function useSafeAreaInsets() {
  return { bottom: 0, left: 0, right: 0, top: 0 };
}

export function SafeAreaView(props: ViewProps) {
  return <View {...props} />;
}
