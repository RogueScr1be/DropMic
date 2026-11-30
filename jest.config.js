module.exports = {
  preset: 'jest-expo',
  // react-native-worklets (react-native-reanimated 4's native engine) otherwise
  // resolves to its own `.native.ts` entry under Jest, which reaches for the
  // real native module and crashes — this picks the plain `.ts` fallback instead.
  resolver: 'react-native-worklets/jest/resolver',
  testMatch: ['<rootDir>/src/**/*.test.ts', '<rootDir>/src/**/*.test.tsx'],
  testPathIgnorePatterns: ['/node_modules/', '/e2e/'],
  moduleNameMapper: {
    '^@react-native-async-storage/async-storage$': '<rootDir>/node_modules/@react-native-async-storage/async-storage/jest/async-storage-mock.js',
    // Skia's own jestSetup.js needs a global.CanvasKit + custom test
    // environment to exercise its real mock renderer — far more than
    // SolariTransitionOverlay's own tests need. See test/mocks/react-native-skia.tsx.
    '^@shopify/react-native-skia$': '<rootDir>/test/mocks/react-native-skia.tsx',
    // Without this, `useSafeAreaInsets()` throws outside a real
    // `<SafeAreaProvider>`, which none of these component tests render. See
    // test/mocks/react-native-safe-area-context.tsx for why this is a small
    // local mock rather than the library's own (export-shape mismatch).
    '^react-native-safe-area-context$': '<rootDir>/test/mocks/react-native-safe-area-context.tsx',
  },
};
