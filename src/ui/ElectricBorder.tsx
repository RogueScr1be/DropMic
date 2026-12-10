import { useEffect, useState, type ReactNode } from 'react';
import { Platform, StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import { BlurMask, Canvas, DashPathEffect, Group, RoundedRect } from '@shopify/react-native-skia';
import { Easing, useDerivedValue, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

import {
  ELECTRIC_BORDER_DASH_GAP,
  ELECTRIC_BORDER_DASH_LENGTH,
  ELECTRIC_BORDER_MAX_STRANDS,
  electricBorderDashPhase,
  electricBorderGlowBlur,
  electricBorderStrandOpacity,
  electricBorderStrandWidth,
} from './electric-border-accent';

// Same gating this app's other Skia accents use (ActionButtonRingAccent) — no
// Canvas on web in this app.
const SUPPORTS_SKIA_ACCENTS = Platform.OS !== 'web';
const LOOP_MS = 4000;

/**
 * A thin, jittery, multi-strand glowing border traced around a rounded rect —
 * this app's RN-native reinterpretation of a web "electric border" effect
 * (true SVG turbulence/displacement filters have no equivalent in this app's
 * Skia renderer). Built from the same conventions as ActionButtonRingAccent:
 * overlapping dashed, blurred RoundedRect strokes whose width/opacity/dash
 * phase drift on cheap deterministic noise (`electric-border-accent.ts`)
 * rather than a real turbulence field.
 *
 * Used two ways: pass `width`/`height` to render as a precise overlay around
 * an already-measured sibling (the same pattern ActionButton/DurationPicker
 * use for their own accents) — `children` is then optional and ignored for
 * layout. Omit them to self-measure by wrapping `children` directly, for any
 * standalone use elsewhere.
 */
export function ElectricBorder({
  borderRadius = 24,
  chaos = 0.5,
  children,
  color,
  height,
  outset = 0,
  reducedMotion = false,
  speed = 1,
  spread = 0.6,
  strands = 3,
  style,
  thickness = 2.4,
  width,
}: {
  borderRadius?: number;
  chaos?: number;
  children?: ReactNode;
  color: string;
  /** Skips self-measuring via `children`'s layout — pass alongside `width` for use as a precise overlay. */
  height?: number;
  /** How far outside the measured bounds the strands are traced, in px — so this reads as a halo outlining what it wraps rather than a stroke sitting on top of its edge. 0 traces exactly on the edge. */
  outset?: number;
  reducedMotion?: boolean;
  speed?: number;
  spread?: number;
  strands?: number;
  style?: StyleProp<ViewStyle>;
  thickness?: number;
  /** Skips self-measuring via `children`'s layout — pass alongside `height` for use as a precise overlay. */
  width?: number;
}) {
  const [measured, setMeasured] = useState<{ height: number; width: number } | null>(null);
  const selfMeasures = width === undefined || height === undefined;
  const size = selfMeasures ? measured : { height, width };
  const strandCount = Math.max(1, Math.min(ELECTRIC_BORDER_MAX_STRANDS, Math.round(strands)));
  const showAccent = SUPPORTS_SKIA_ACCENTS && !reducedMotion && size !== null && size.height > 0 && size.width > 0;

  const t = useSharedValue(0);
  useEffect(() => {
    if (!showAccent) {
      t.value = 0;
      return;
    }
    t.value = withRepeat(withTiming(LOOP_MS, { duration: LOOP_MS, easing: Easing.linear }), -1, false);
  }, [showAccent, t]);

  // A fixed number of hooks regardless of `strands` (never inside a loop) —
  // Skia's declarative props accept a SharedValue wherever a plain number is
  // expected (see ActionButtonRingAccent's own `end`/`strokeWidth`), so each
  // strand's per-frame values are derived once here, not recomputed per render.
  const phase0 = useDerivedValue(() => electricBorderDashPhase(t.value, 0, speed));
  const phase1 = useDerivedValue(() => electricBorderDashPhase(t.value, 1, speed));
  const phase2 = useDerivedValue(() => electricBorderDashPhase(t.value, 2, speed));
  const phase3 = useDerivedValue(() => electricBorderDashPhase(t.value, 3, speed));
  const width0 = useDerivedValue(() => electricBorderStrandWidth(thickness, spread, 0, chaos, t.value));
  const width1 = useDerivedValue(() => electricBorderStrandWidth(thickness, spread, 1, chaos, t.value));
  const width2 = useDerivedValue(() => electricBorderStrandWidth(thickness, spread, 2, chaos, t.value));
  const width3 = useDerivedValue(() => electricBorderStrandWidth(thickness, spread, 3, chaos, t.value));
  const opacity0 = useDerivedValue(() => electricBorderStrandOpacity(chaos, t.value, 0));
  const opacity1 = useDerivedValue(() => electricBorderStrandOpacity(chaos, t.value, 1));
  const opacity2 = useDerivedValue(() => electricBorderStrandOpacity(chaos, t.value, 2));
  const opacity3 = useDerivedValue(() => electricBorderStrandOpacity(chaos, t.value, 3));
  const blur0 = useDerivedValue(() => electricBorderGlowBlur(spread, chaos, t.value, 0));
  const blur1 = useDerivedValue(() => electricBorderGlowBlur(spread, chaos, t.value, 1));
  const blur2 = useDerivedValue(() => electricBorderGlowBlur(spread, chaos, t.value, 2));
  const blur3 = useDerivedValue(() => electricBorderGlowBlur(spread, chaos, t.value, 3));
  const phases = [phase0, phase1, phase2, phase3];
  const strandWidths = [width0, width1, width2, width3];
  const opacities = [opacity0, opacity1, opacity2, opacity3];
  const blurs = [blur0, blur1, blur2, blur3];

  function onLayout(event: LayoutChangeEvent) {
    const { height: h, width: w } = event.nativeEvent.layout;
    setMeasured((previous) => (previous && previous.height === h && previous.width === w ? previous : { height: h, width: w }));
  }

  // Drawing at `outset` beyond the measured bounds, with the corner radius
  // grown to match, is what makes this read as a halo outlining the button
  // rather than a stroke sitting right on its edge.
  const overlayStyle = outset > 0
    ? { bottom: -outset, left: -outset, position: 'absolute' as const, right: -outset, top: -outset }
    : StyleSheet.absoluteFill;
  const overlay = showAccent && size ? (
    <View pointerEvents="none" style={overlayStyle} testID="electric-border-accent">
      <Canvas style={StyleSheet.absoluteFill}>
        <Group>
          {Array.from({ length: strandCount }, (_, index) => (
            <RoundedRect
              color={color}
              height={size.height + outset * 2}
              key={index}
              opacity={opacities[index]}
              r={borderRadius + outset}
              strokeWidth={strandWidths[index]}
              style="stroke"
              width={size.width + outset * 2}
              x={0}
              y={0}>
              <DashPathEffect intervals={[ELECTRIC_BORDER_DASH_LENGTH, ELECTRIC_BORDER_DASH_GAP]} phase={phases[index]} />
              <BlurMask blur={blurs[index]} style="normal" />
            </RoundedRect>
          ))}
        </Group>
      </Canvas>
    </View>
  ) : null;

  if (!selfMeasures) {
    return overlay;
  }

  return (
    <View onLayout={onLayout} style={style} testID="electric-border">
      {children}
      {overlay}
    </View>
  );
}
