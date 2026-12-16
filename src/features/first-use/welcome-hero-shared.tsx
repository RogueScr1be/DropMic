import { useDerivedValue } from 'react-native-reanimated';
import Animated, { Extrapolation, interpolate, useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { Canvas, Circle, Path, RadialGradient, Skia, vec } from '@shopify/react-native-skia';
import { StyleSheet, View, type StyleProp, type TextStyle } from 'react-native';

/**
 * Pieces shared between `WelcomeHeroTablet` and `WelcomeHeroPhone` — the two
 * dedicated `USE_WELCOME_V2` stages. Each caller supplies its own typography
 * and timing (tablet and phone use different font sizes and durations per
 * their own task specs), so nothing here hardcodes a size or a duration;
 * only the staggering/rendering MECHANISM is shared.
 */

/** One letter of a per-letter-staggered headline, riding a single shared
 * "clock" (`elapsedMs`) rather than its own independent timer — see either
 * caller's own entrance-choreography comment for why. */
export function AnimatedLetter({ char, durationMs, elapsedMs, risePx = 32, startMs, style }: {
  char: string;
  durationMs: number;
  elapsedMs: SharedValue<number>;
  risePx?: number;
  startMs: number;
  style: StyleProp<TextStyle>;
}) {
  const animatedStyle = useAnimatedStyle(() => {
    const progress = interpolate(elapsedMs.value, [startMs, startMs + durationMs], [0, 1], Extrapolation.CLAMP);
    return { opacity: progress, transform: [{ translateY: interpolate(progress, [0, 1], [risePx, 0]) }] };
  });
  return <Animated.Text style={[style, animatedStyle]}>{char === ' ' ? ' ' : char}</Animated.Text>;
}

/** One word of a word-by-word-staggered tagline, on the same shared clock. */
export function AnimatedWord({ durationMs, elapsedMs, isLast, lastStyle, risePx = 12, startMs, style, word }: {
  durationMs: number;
  elapsedMs: SharedValue<number>;
  isLast: boolean;
  lastStyle?: StyleProp<TextStyle>;
  risePx?: number;
  startMs: number;
  style: StyleProp<TextStyle>;
  word: string;
}) {
  const animatedStyle = useAnimatedStyle(() => {
    const progress = interpolate(elapsedMs.value, [startMs, startMs + durationMs], [0, 1], Extrapolation.CLAMP);
    return { opacity: isLast ? interpolate(progress, [0, 1], [0, 0.95]) : progress, transform: [{ translateY: interpolate(progress, [0, 1], [risePx, 0]) }] };
  });
  return <Animated.Text style={[style, isLast && lastStyle, animatedStyle]}>{word}</Animated.Text>;
}

/**
 * The radial studio spotlight behind the Solari board and a faint,
 * continuously drifting acoustic horizon line — purely decorative
 * (`pointerEvents="none"` is the caller's job to set on its wrapper), and
 * entirely inert when `phase` never starts moving (the reduced-motion branch
 * in both callers never schedules its `withRepeat`, so this just draws one
 * still frame at phase 0 — a flat, static line rather than an animated one).
 * Same convention as `PostRecordWaveformPlayer`'s own waveform: a plain
 * worklet function building a fresh Skia path every frame, wrapped in
 * `useDerivedValue` so `<Path>` re-renders on the UI thread whenever `phase`
 * advances — never a mutated long-lived path instance.
 */
export function AmbientBackdrop({
  glowCenterYFraction = 0.34,
  glowColor = 'rgba(231, 212, 187, 0.08)',
  height,
  lineBaselineFraction = 0.58,
  lineColor = 'rgba(231, 212, 187, 0.14)',
  phase,
  width,
}: {
  glowCenterYFraction?: number;
  glowColor?: string;
  height: number;
  lineBaselineFraction?: number;
  lineColor?: string;
  phase: SharedValue<number>;
  width: number;
}) {
  const glowCenterX = width / 2;
  const glowCenterY = Math.min(height * glowCenterYFraction, 260);
  const glowRadius = Math.max(width, 240) * 0.55;

  const linePath = useDerivedValue(() => {
    const path = Skia.Path.Make();
    const amplitude = Math.min(10, height * 0.012);
    const baseline = Math.min(height * lineBaselineFraction, height - 40);
    const steps = 48;
    for (let index = 0; index <= steps; index += 1) {
      const x = (index / steps) * width;
      const y = baseline + Math.sin((index / steps) * Math.PI * 4 + phase.value) * amplitude;
      if (index === 0) {
        path.moveTo(x, y);
      } else {
        path.lineTo(x, y);
      }
    }
    return path;
  });

  return (
    <View style={StyleSheet.absoluteFill}>
      <Canvas style={StyleSheet.absoluteFill}>
        <Circle cx={glowCenterX} cy={glowCenterY} r={glowRadius}>
          <RadialGradient c={vec(glowCenterX, glowCenterY)} colors={[glowColor, 'rgba(231, 212, 187, 0)']} r={glowRadius} />
        </Circle>
        <Path color={lineColor} path={linePath} style="stroke" strokeWidth={1.2} />
      </Canvas>
    </View>
  );
}
