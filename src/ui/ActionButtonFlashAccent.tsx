import { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

import { flashOpacityAt, FLASH_TOTAL_MS } from './action-button-accents';
import { colors } from './theme';

/**
 * A soft, infrequent white brightening across the whole button — a quiet
 * "breathing" pulse underneath the flowing highlight (ActionButtonHighlightAccent),
 * not the main event itself. Plain Reanimated (no Skia/Canvas needed for a
 * flat opacity overlay), so it works identically on every platform including
 * web, and needs no measured size — `StyleSheet.absoluteFill` already matches
 * whatever box it's dropped into; only the corner radius has to be passed in
 * to match the button's own shape. Loops continuously; the parent decides
 * whether to render this at all (skipped under reduced motion/disabled) and
 * pairs it with its own, independently-timelined but identically-timed
 * press-depress scale (see ActionButton's own flash timeline).
 */
export function ActionButtonFlashAccent({ radius }: { radius: number }) {
  const t = useSharedValue(0);

  useEffect(() => {
    t.value = withRepeat(withTiming(FLASH_TOTAL_MS, { duration: FLASH_TOTAL_MS, easing: Easing.linear }), -1, false);
  }, [t]);

  const animatedStyle = useAnimatedStyle(() => ({ opacity: flashOpacityAt(t.value) }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, styles.flash, { borderRadius: radius }, animatedStyle]}
      testID="action-button-flash-accent"
    />
  );
}

const styles = StyleSheet.create({
  flash: { backgroundColor: colors.white },
});
