import { StyleSheet, View } from 'react-native';

import { colors } from '@/ui/theme';

type SplashRevealProps = {
  reducedMotion: boolean;
};

// The branded title moment now lives in the Welcome screen header (WelcomeTitle).
// This screen only bridges the native static splash image to the first real
// screen while first-use state (age gate, deep-link challenge) resolves.
export function SplashReveal(_props: SplashRevealProps) {
  return <View style={styles.container} testID="splash-reveal" />;
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: colors.inkStrong,
    flex: 1,
  },
});
