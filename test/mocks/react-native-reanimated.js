// Minimal Jest mock for react-native-reanimated: logic tests only need these
// modules to import without touching the native Worklets binding. No test in
// this project renders reanimated-driven animation, so the values are inert.
const { Text, View } = require('react-native');

module.exports = {
  __esModule: true,
  default: {
    createAnimatedComponent: (Component) => Component,
    Text,
    View,
  },
  Easing: {
    cubic: (t) => t,
    out: (fn) => fn,
  },
  runOnJS: (fn) => fn,
  useAnimatedProps: () => ({}),
  useAnimatedStyle: () => ({}),
  useSharedValue: (initial) => ({ value: initial }),
  withDelay: (_delayMs, animation) => animation,
  withSpring: (toValue) => toValue,
  withTiming: (toValue) => toValue,
};
