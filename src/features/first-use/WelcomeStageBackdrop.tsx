import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { Canvas, LinearGradient, Path, RadialGradient, Rect, Skia, vec } from '@shopify/react-native-skia';
import { Easing, cancelAnimation, useDerivedValue, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

import { colors } from '@/ui/theme';

/**
 * Studio lighting for the iPad Welcome: a deep navy vertical gradient, a soft warm
 * spotlight behind the Solari housing, and a faint slow-breathing horizon wave
 * beneath it. Decorative only; the wave is skipped entirely under Reduced Motion.
 */
export function WelcomeStageBackdrop({
  animated,
  glowY,
  height,
  waveY,
  width,
}: {
  animated: boolean;
  glowY: number;
  height: number;
  waveY: number;
  width: number;
}) {
  const phase = useSharedValue(0);

  useEffect(() => {
    if (!animated) {
      return;
    }
    phase.value = 0;
    phase.value = withRepeat(withTiming(1, { duration: 9000, easing: Easing.linear }), -1, false);
    return () => cancelAnimation(phase);
  }, [animated, phase]);

  const wavePath = useDerivedValue(() => {
    'worklet';
    const path = Skia.Path.Make();
    const steps = 64;
    const t = phase.value * Math.PI * 2;
    // Slow breathing: amplitude swells and falls once per cycle.
    const amplitude = 7 + 5 * Math.sin(t);
    for (let i = 0; i <= steps; i += 1) {
      const x = (i / steps) * width;
      const edge = Math.sin((i / steps) * Math.PI);
      const y = waveY + Math.sin((i / steps) * Math.PI * 4 + t) * amplitude * edge;
      if (i === 0) {
        path.moveTo(x, y);
      } else {
        path.lineTo(x, y);
      }
    }
    return path;
  });

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} testID="welcome-stage-backdrop">
      <Canvas style={StyleSheet.absoluteFill}>
        <Rect height={height} width={width} x={0} y={0}>
          <LinearGradient colors={[colors.bgCanvas, colors.bgSurface]} end={vec(0, height)} start={vec(0, 0)} />
        </Rect>
        <Rect height={height} width={width} x={0} y={0}>
          <RadialGradient c={vec(width / 2, glowY)} colors={['rgba(245,239,230,0.08)', 'rgba(245,239,230,0)']} r={Math.max(width, 1) * 0.55} />
        </Rect>
        <Path color="rgba(245,239,230,0.14)" path={wavePath} strokeWidth={2} style="stroke" />
      </Canvas>
    </View>
  );
}
