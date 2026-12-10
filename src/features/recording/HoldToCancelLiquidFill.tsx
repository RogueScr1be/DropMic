import { useEffect } from 'react';
import { StyleSheet } from 'react-native';
import { Canvas, Path, Skia, type SkSize } from '@shopify/react-native-skia';
import { Easing, cancelAnimation, useDerivedValue, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

import { colors } from '@/ui/theme';
import { waveSurfaceOffset } from '@/ui/liquid-loading';

const WAVE_SEGMENTS = 10;
// `waveSurfaceOffset` was tuned for DropMicLiquidLoader's full-bleed canvas
// (±24px); scaled down here so the wobble reads as a small liquid edge
// inside a 56px-tall pill rather than a seasick one.
const WAVE_AMPLITUDE_SCALE = 0.3;
const CREST_STROKE_WIDTH = 2;
// A hold never lasts anywhere near this long (HOLD_TO_CANCEL_MS is 1.5s), so
// the loop point is never reached in real use — driven by `withRepeat` on a
// shared value (like ElectricBorder's own strand clock), not
// `useFrameCallback`, which doesn't tolerate this app's fake-timer unmount
// tests well (a native-driver RAF outliving unmount can throw mid-tick).
const LOOP_MS = 8000;

type Props = {
  /** 0–1 hold progress, the same value `HoldToCancel` already tracks — this never invents its own timing. */
  progress: number;
  testID?: string;
};

/**
 * Hold to Cancel's progress fill, redrawn as a small liquid wave instead of
 * a flat rectangle — reuses `waveSurfaceOffset` from the Quick Read loader
 * (`liquid-loading.ts`/`DropMicLiquidLoader`) so the two liquid visuals in
 * this app share one wave, at this pill's own scale rather than full-bleed.
 * The caller only renders this on native with motion enabled; it assumes
 * both are already true.
 */
export function HoldToCancelLiquidFill({ progress, testID }: Props) {
  const canvasSize = useSharedValue<SkSize>({ height: 0, width: 0 });
  const t = useSharedValue(0);
  const progressValue = useSharedValue(progress);

  useEffect(() => {
    progressValue.value = progress;
  }, [progress, progressValue]);

  useEffect(() => {
    t.value = withRepeat(withTiming(LOOP_MS, { duration: LOOP_MS, easing: Easing.linear }), -1, false);
    // The hold gesture is brief, but the repeat is infinite — without this,
    // the underlying real timer outlives unmount and can hang a Jest worker
    // that has nothing else keeping it alive (see this file's own test).
    return () => cancelAnimation(t);
  }, [t]);

  const fillPath = useDerivedValue(() => {
    const { height, width } = canvasSize.value;
    const path = Skia.Path.Make();
    if (width <= 0 || height <= 0 || progressValue.value <= 0) {
      return path;
    }
    const elapsedSec = t.value / 1000;
    const baseX = width * progressValue.value;
    path.moveTo(0, 0);
    path.lineTo(baseX, 0);
    for (let i = 0; i <= WAVE_SEGMENTS; i++) {
      const yFraction = i / WAVE_SEGMENTS;
      const offset = waveSurfaceOffset(yFraction, elapsedSec) * WAVE_AMPLITUDE_SCALE;
      path.lineTo(baseX + offset, yFraction * height);
    }
    path.lineTo(0, height);
    path.close();
    return path;
  });

  // A brighter stroke traced right along the fill's own wavy leading edge —
  // the same "crest highlight riding the surface" idea as the glow cap this
  // replaces, just following the wave instead of a flat vertical line.
  const crestPath = useDerivedValue(() => {
    const { height, width } = canvasSize.value;
    const path = Skia.Path.Make();
    if (width <= 0 || height <= 0 || progressValue.value <= 0) {
      return path;
    }
    const elapsedSec = t.value / 1000;
    const baseX = width * progressValue.value;
    path.moveTo(baseX, 0);
    for (let i = 0; i <= WAVE_SEGMENTS; i++) {
      const yFraction = i / WAVE_SEGMENTS;
      const offset = waveSurfaceOffset(yFraction, elapsedSec) * WAVE_AMPLITUDE_SCALE;
      path.lineTo(baseX + offset, yFraction * height);
    }
    return path;
  });

  return (
    <Canvas onSize={canvasSize} style={StyleSheet.absoluteFill} testID={testID}>
      <Path color={colors.danger} path={fillPath} />
      <Path color={colors.dangerSoft} path={crestPath} strokeWidth={CREST_STROKE_WIDTH} style="stroke" />
    </Canvas>
  );
}
