import { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';

import { colors, radii } from '@/ui/theme';
import {
  SPARKLE_BURST_MS,
  SPARKLE_COUNT,
  SPARKLE_OPACITY_INPUT_RANGE,
  SPARKLE_OPACITY_OUTPUT_RANGE,
  SPARKLE_PAUSE_MS,
  sparkleAngleForIndex,
  sparkleDotOffset,
} from './completion-sparkle';

const SPARKLE_COLORS = [colors.coral, colors.brightBlue, colors.success, colors.successSoft];
const SPARKLE_DOTS = Array.from({ length: SPARKLE_COUNT }, (_, index) => sparkleDotOffset(sparkleAngleForIndex(index)));

export function CompletionMark({ reducedMotion }: { reducedMotion: boolean }) {
  const [circleOpacity] = useState(() => new Animated.Value(reducedMotion ? 1 : 0));
  const [checkOpacity] = useState(() => new Animated.Value(reducedMotion ? 1 : 0));
  const [checkScale] = useState(() => new Animated.Value(reducedMotion ? 1 : 0.7));
  const [burstProgress] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (reducedMotion) {
      circleOpacity.setValue(1);
      checkOpacity.setValue(1);
      checkScale.setValue(1);
      return;
    }
    circleOpacity.setValue(0);
    checkOpacity.setValue(0);
    checkScale.setValue(0.7);
    const circleAnimation = Animated.timing(circleOpacity, { duration: 140, toValue: 1, useNativeDriver: true });
    const checkAnimation = Animated.parallel([
      Animated.timing(checkOpacity, { delay: 70, duration: 150, toValue: 1, useNativeDriver: true }),
      Animated.timing(checkScale, { delay: 70, duration: 150, toValue: 1, useNativeDriver: true }),
    ]);
    circleAnimation.start();
    checkAnimation.start();
    return () => {
      circleAnimation.stop();
      checkAnimation.stop();
    };
  }, [checkOpacity, checkScale, circleOpacity, reducedMotion]);

  // A quiet, infrequent celebratory sparkle — never during the entrance
  // itself (the first burst waits a full pause after mount, matching this
  // app's established "subtle, non-distracting" treatment for a looping
  // accent, e.g. ActionButton's own flash). Skipped entirely under reduced
  // motion, same as every other decorative loop in this app.
  useEffect(() => {
    if (reducedMotion) {
      return undefined;
    }
    let cancelled = false;
    let pauseTimeout: ReturnType<typeof setTimeout> | null = null;

    function burstThenWait() {
      if (cancelled) {
        return;
      }
      burstProgress.setValue(0);
      Animated.timing(burstProgress, {
        duration: SPARKLE_BURST_MS,
        easing: Easing.out(Easing.quad),
        toValue: 1,
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (cancelled || !finished) {
          return;
        }
        pauseTimeout = setTimeout(burstThenWait, SPARKLE_PAUSE_MS);
      });
    }

    pauseTimeout = setTimeout(burstThenWait, SPARKLE_PAUSE_MS);
    return () => {
      cancelled = true;
      if (pauseTimeout) {
        clearTimeout(pauseTimeout);
      }
    };
  }, [burstProgress, reducedMotion]);

  return (
    <View style={styles.wrap}>
      {!reducedMotion && (
        <View pointerEvents="none" style={styles.sparkleField} testID="completion-mark-sparkles">
          {SPARKLE_DOTS.map((offset, index) => {
            const translateX = burstProgress.interpolate({ inputRange: [0, 1], outputRange: [0, offset.x] });
            const translateY = burstProgress.interpolate({ inputRange: [0, 1], outputRange: [0, offset.y] });
            const opacity = burstProgress.interpolate({ inputRange: SPARKLE_OPACITY_INPUT_RANGE, outputRange: SPARKLE_OPACITY_OUTPUT_RANGE });
            return (
              <Animated.View
                key={index}
                style={[
                  styles.sparkleDot,
                  { backgroundColor: SPARKLE_COLORS[index % SPARKLE_COLORS.length], opacity, transform: [{ translateX }, { translateY }] },
                ]}
              />
            );
          })}
        </View>
      )}
      <Animated.View testID="completion-mark" style={[styles.completionMark, { opacity: circleOpacity }]}>
        <Animated.Text
          testID="completion-mark-check"
          style={[styles.completionMarkText, !reducedMotion && { opacity: checkOpacity, transform: [{ scale: checkScale }] }]}>✓</Animated.Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', height: 82, justifyContent: 'center', width: 82 },
  completionMark: { alignItems: 'center', backgroundColor: colors.shine, borderRadius: radii.pill, height: 82, justifyContent: 'center', width: 82 },
  completionMarkText: { color: colors.textInverse, fontSize: 48, fontWeight: '300' },
  // Centered on the badge, sized to its own bounds — each dot is positioned
  // via its own translateX/translateY from that shared center, so the field
  // itself never needs to grow past the badge's own footprint.
  sparkleField: { alignItems: 'center', height: 82, justifyContent: 'center', position: 'absolute', width: 82 },
  sparkleDot: { borderRadius: 4, height: 8, position: 'absolute', width: 8 },
});
