import { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';

import { colors, typography } from '@/ui/theme';

const DROP_DURATION_MS = 450;
const DROP_START_OFFSET = -28;

export function WelcomeTitle({ reducedMotion }: { reducedMotion: boolean }) {
  const [translateY] = useState(() => new Animated.Value(reducedMotion ? 0 : DROP_START_OFFSET));
  const [titleOpacity] = useState(() => new Animated.Value(reducedMotion ? 1 : 0));
  const [dotScale] = useState(() => new Animated.Value(1));

  useEffect(() => {
    if (reducedMotion) {
      translateY.setValue(0);
      titleOpacity.setValue(1);
      dotScale.setValue(1);
      return undefined;
    }

    const drop = Animated.parallel([
      Animated.timing(translateY, { duration: DROP_DURATION_MS, easing: Easing.out(Easing.cubic), toValue: 0, useNativeDriver: true }),
      Animated.timing(titleOpacity, { duration: DROP_DURATION_MS, toValue: 1, useNativeDriver: true }),
    ]);

    dotScale.setValue(0);
    drop.start(({ finished }) => {
      if (!finished) return;
      Animated.sequence([
        Animated.spring(dotScale, { friction: 3, toValue: 1.3, useNativeDriver: true }),
        Animated.spring(dotScale, { friction: 4, toValue: 1, useNativeDriver: true }),
      ]).start();
    });

    return () => {
      drop.stop();
    };
  }, [dotScale, reducedMotion, titleOpacity, translateY]);

  return (
    <View accessibilityLabel="DropMic" accessibilityRole="text" style={styles.wrap}>
      <Animated.Text
        maxFontSizeMultiplier={1.4}
        style={[styles.wordmark, { opacity: titleOpacity, transform: [{ translateY }] }]}
      >
        DropMic
      </Animated.Text>
      <Animated.View style={[styles.signal, { transform: [{ scale: dotScale }] }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  signal: { backgroundColor: colors.coral, borderRadius: 99, height: 7, marginLeft: 6, width: 7 },
  wordmark: { color: colors.ink, fontFamily: typography.displayFamily, fontSize: 24, fontWeight: '700', letterSpacing: -0.6 },
  wrap: { alignItems: 'center', flexDirection: 'row' },
});
