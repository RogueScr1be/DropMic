import { useEffect, useState } from 'react';
import * as Haptics from 'expo-haptics';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { Easing, cancelAnimation, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';

import { CompletionMark } from '@/features/completion/CompletionMark';
import { responsiveLayout } from '@/ui/responsive';
import { colors, spacing } from '@/ui/theme';
import {
  BURST_DOT_COUNT,
  COLLAPSE_END_MS,
  RING1_MAX_EXTRA,
  RING1_PEAK_AT,
  RING1_PEAK_OPACITY,
  RING2_MAX_EXTRA,
  RING2_PEAK_AT,
  RING2_PEAK_OPACITY,
  TOTAL_SEQUENCE_MS,
  burstDotOpacity,
  burstDotPosition,
  burstDotRadius,
  burstDotSpecs,
  burstProgressAtElapsed,
  maskRadiusAtElapsed,
  maxCoverRadius,
  rippleOpacityFromProgress,
  rippleProgressAtElapsed,
  rippleRadiusFromProgress,
  type BurstDotSpec,
} from './completion-reveal';

/** The exact size CompletionMark's own badge renders at. */
const BADGE_SIZE = 82;
const BADGE_R = BADGE_SIZE / 2;
/**
 * Where the real completion screen's own badge sits, so the handoff reads as
 * one continuous element rather than two badges swapping places. That badge
 * lives inside `AppShell`'s `SafeAreaView` > `ScrollView` (`paddingTop:
 * spacing.sm`) > `content` (`paddingTop: spacing.lg`) > `CompletionView`'s
 * `completionHeaderRow` (a 48pt-tall close-button row, since `minHeight: 48`
 * is the row's tallest child) > `section`'s own `gap: xl` before the badge.
 * A flat constant here previously ignored safe-area insets entirely (it was
 * only ever close on a device with no notch/Dynamic Island), producing a
 * visible jump to a second, differently-positioned badge right as the real
 * completion screen took over — this mirrors that exact stack instead, so it
 * can't silently drift from wherever the real badge actually renders.
 */
const BADGE_TOP_OFFSET_BELOW_INSETS = spacing.sm + spacing.lg + 48 + spacing.xl;

const RING_COLOR = colors.textPrimary;
const DOT_COLORS: string[] = [colors.onAir, colors.textPrimary, colors.shine, colors.work];
const DOTS = burstDotSpecs(BURST_DOT_COUNT);

type Phase = 'idle' | 'shown' | 'revealing' | 'done';

/**
 * The recording→completion handoff. The instant recording naturally
 * finishes, the completion badge fades in right where it'll sit on the real
 * completion screen (`shown`) — no bloom yet, just the quiet checkmark,
 * exactly as before. Once persistence actually confirms the drop is saved
 * (`isReady`), a navy field blooms outward from that same badge to cover
 * the screen, two soft rings pulse behind it during a brief hold, then it
 * collapses back into the badge and fires a restrained radial dot burst
 * (plus a single success haptic) as it locks into place (`revealing`). The
 * destination screen mounts silently underneath throughout, so the reveal
 * never has to wait on it — it only decides what the handoff looks like.
 *
 * Every shape here is a plain Reanimated `Animated.View` sized/positioned
 * via `useAnimatedStyle` — deliberately NOT a Skia `<Canvas>`: an earlier
 * version drew the mask as a Skia circle and it reliably undershot full
 * screen coverage live on device (confirmed via a temporary on-screen
 * `maxR`/`screenWidth`/`screenHeight` readout plus a debug reference
 * circle), even though the same geometry correctly covers the screen when
 * driven as a `transform: scale` on a plain View — the same technique this
 * component's own original, simpler version already proved reliable.
 *
 * Purely additive: this never gates or delays the real screen swap itself
 * (unlike SolariTransitionOverlay, which owns the swap via its own
 * callback) — it only decides what the handoff looks like.
 */
export function CompletionBloomTransition({
  active,
  color,
  isReady,
  reducedMotion,
}: {
  /** True once recording has naturally finished (whether or not persistence has confirmed yet). */
  active: boolean;
  color: string;
  /** True once the real completion screen has real data to show. */
  isReady: boolean;
  reducedMotion: boolean;
}) {
  const { height: screenHeight, width: screenWidth } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { horizontalPadding } = responsiveLayout({ height: screenHeight, insets, width: screenWidth });
  const badgeTopOffset = insets.top + BADGE_TOP_OFFSET_BELOW_INSETS;
  const badgeLeftOffset = insets.left + horizontalPadding;
  const originX = badgeLeftOffset + BADGE_R;
  const originY = badgeTopOffset + BADGE_R;
  const maxR = maxCoverRadius({ originX, originY, screenHeight, screenWidth });

  const elapsed = useSharedValue(0);

  // Render-time derived state (React's own documented pattern for adjusting
  // state in response to a prop change, rather than inside an effect):
  // `trackedActive`/`trackedIsReady`/`trackedReducedMotion` mirror the live
  // props every render; the moment any of them differs from what was last
  // seen, the next phase is decided right here, synchronously. The effect
  // below only ever reacts to an already-decided phase — it never decides
  // one itself.
  const [trackedActive, setTrackedActive] = useState(active);
  const [trackedIsReady, setTrackedIsReady] = useState(isReady);
  const [trackedReducedMotion, setTrackedReducedMotion] = useState(reducedMotion);
  const [phase, setPhase] = useState<Phase>(() => {
    if (!active) {
      return 'idle';
    }
    if (reducedMotion) {
      return 'done';
    }
    return isReady ? 'revealing' : 'shown';
  });
  if (active !== trackedActive || isReady !== trackedIsReady || reducedMotion !== trackedReducedMotion) {
    setTrackedActive(active);
    setTrackedIsReady(isReady);
    setTrackedReducedMotion(reducedMotion);
    if (!active) {
      setPhase('idle');
    } else if (reducedMotion) {
      // No transition at all under reduced motion — the real screen swap
      // (driven entirely elsewhere) is the only thing that happens, matching
      // every other animation's Reduced Motion treatment in this app:
      // instant settle, never a softer cross-fade.
      setPhase('done');
    } else {
      setPhase((current) => {
        if (current === 'revealing' || current === 'done') {
          // Once the reveal has started (or finished), a later `isReady`
          // flicker (true -> false -> true, which shouldn't happen in
          // practice but is cheap to guard) must never restart or
          // downgrade it back to the plain pre-reveal badge.
          return current;
        }
        return isReady ? 'revealing' : 'shown';
      });
    }
  }

  useEffect(() => {
    if (phase !== 'revealing') {
      return undefined;
    }
    elapsed.value = 0;
    elapsed.value = withTiming(TOTAL_SEQUENCE_MS, { duration: TOTAL_SEQUENCE_MS, easing: Easing.linear });
    const hapticTimer = setTimeout(() => {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
    }, COLLAPSE_END_MS);
    const doneTimer = setTimeout(() => setPhase('done'), TOTAL_SEQUENCE_MS);
    return () => {
      cancelAnimation(elapsed);
      clearTimeout(hapticTimer);
      clearTimeout(doneTimer);
    };
  }, [phase, elapsed]);

  const maskStyle = useAnimatedStyle(() => {
    const radius = maskRadiusAtElapsed(elapsed.value, BADGE_R, maxR);
    return { transform: [{ scale: radius / BADGE_R }] };
  });

  const ring1Style = useAnimatedStyle(() => {
    const progress = rippleProgressAtElapsed(elapsed.value);
    const radius = rippleRadiusFromProgress(progress, BADGE_R, RING1_MAX_EXTRA);
    return {
      borderRadius: radius,
      height: radius * 2,
      left: originX - radius,
      opacity: rippleOpacityFromProgress(progress, RING1_PEAK_AT, RING1_PEAK_OPACITY),
      top: originY - radius,
      width: radius * 2,
    };
  });

  const ring2Style = useAnimatedStyle(() => {
    const progress = rippleProgressAtElapsed(elapsed.value);
    const radius = rippleRadiusFromProgress(progress, BADGE_R, RING2_MAX_EXTRA);
    return {
      borderRadius: radius,
      height: radius * 2,
      left: originX - radius,
      opacity: rippleOpacityFromProgress(progress, RING2_PEAK_AT, RING2_PEAK_OPACITY),
      top: originY - radius,
      width: radius * 2,
    };
  });

  if (phase === 'idle' || phase === 'done') {
    return null;
  }

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} testID="completion-bloom-transition">
      {phase === 'revealing' && (
        <View testID="completion-bloom-canvas">
          <Animated.View style={[styles.mask, { backgroundColor: color, left: originX - BADGE_R, top: originY - BADGE_R }, maskStyle]} />
          <Animated.View style={[styles.ring, { backgroundColor: RING_COLOR }, ring1Style]} />
          <Animated.View style={[styles.ring, { backgroundColor: RING_COLOR }, ring2Style]} />
          {DOTS.map((spec, index) => (
            <BurstDot key={index} color={DOT_COLORS[index % DOT_COLORS.length]} elapsed={elapsed} originX={originX} originY={originY} spec={spec} />
          ))}
        </View>
      )}
      <View style={[styles.badgeWrap, { left: badgeLeftOffset, top: badgeTopOffset }]}>
        <CompletionMark reducedMotion={reducedMotion} />
      </View>
    </View>
  );
}

function BurstDot({
  color,
  elapsed,
  originX,
  originY,
  spec,
}: {
  color: string;
  elapsed: SharedValue<number>;
  originX: number;
  originY: number;
  spec: BurstDotSpec;
}) {
  const dotStyle = useAnimatedStyle(() => {
    const progress = burstProgressAtElapsed(elapsed.value);
    const { x, y } = burstDotPosition(spec, BADGE_R, progress);
    const radius = burstDotRadius(progress, spec.radius);
    return {
      borderRadius: radius,
      height: radius * 2,
      left: originX + x - radius,
      opacity: burstDotOpacity(progress),
      top: originY + y - radius,
      width: radius * 2,
    };
  });

  return <Animated.View style={[styles.dot, { backgroundColor: color }, dotStyle]} />;
}

const styles = StyleSheet.create({
  badgeWrap: { position: 'absolute' },
  dot: { position: 'absolute' },
  mask: { borderRadius: BADGE_SIZE / 2, height: BADGE_SIZE, position: 'absolute', width: BADGE_SIZE },
  ring: { position: 'absolute' },
});
