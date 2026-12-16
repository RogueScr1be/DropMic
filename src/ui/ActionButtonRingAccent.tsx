import { Component, type ReactNode, useEffect } from 'react';
import { StyleSheet } from 'react-native';
import Animated, { Easing, useDerivedValue, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

import { colors } from './theme';
import { RING_TOTAL_MS, ringDrawEnd, ringGlowBoostAt, ringHalfPaths, ringOpacityAt } from './action-button-accents';

const GLOW_STROKE_WIDTH = 4.5;
/** How much wider/blurrier the glow gets once it blooms (see `ringGlowBoostAt`) — the "soft full-perimeter glow pulse" right after the sweep finishes. */
const GLOW_BLOOM_WIDTH = 3;
const GLOW_BLUR_BASE = 3;
const GLOW_BLOOM_BLUR = 5;
const GLOW_OPACITY = 0.78;
/**
 * A crisp, barely-blurred coral stroke sandwiched between the soft ambient
 * halo and the white core. On its own, a heavily `BlurMask`-diffused halo can
 * read as a faint colorless haze rather than a distinct color (reported live:
 * "I can't see any color, it looks translucent") — this rim is what actually
 * guarantees `colors.flow` is unmistakably visible right at the edge of the
 * white line, the way a neon sign's tube color reads even once its glow has
 * spread. Width/opacity are fixed (no glow-bloom animation) so the color is
 * always present, with the softer halo doing the animated bloom on top of it.
 */
const RIM_STROKE_WIDTH = 2.8;
const RIM_BLUR = 0.6;
const RIM_OPACITY = 0.95;
const CORE_STROKE_WIDTH = 2;

type SkiaModule = typeof import('@shopify/react-native-skia');

let skia: SkiaModule | null = null;
try {
  // The decorative ring must not prevent the app root from mounting when an
  // existing dev client has not yet been rebuilt with Skia's native module.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  skia = require('@shopify/react-native-skia') as SkiaModule;
} catch {
  skia = null;
}

function FallbackRing({ radius }: { radius: number }) {
  return (
    <Animated.View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { borderColor: colors.flow, borderRadius: radius, borderWidth: RIM_STROKE_WIDTH, opacity: RIM_OPACITY }]}
      testID="action-button-ring-fallback"
    />
  );
}

class RingAccentErrorBoundary extends Component<{ children: ReactNode; radius: number }, { hasError: boolean }> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    return this.state.hasError ? <FallbackRing radius={this.props.radius} /> : this.props.children;
  }
}

/**
 * A thin neon ring that starts at the top-center of a button and traces both
 * ways around the border, meeting again at the bottom — a decorative,
 * non-interactive overlay drawn over an already-laid-out button. Loops
 * continuously; the parent is responsible for not rendering this under
 * reduced motion or on web (no Canvas on web in this app — see
 * SolariTransitionOverlay's own web fallback).
 *
 * `radius` must match the exact corner radius of the button/card this is
 * layered over — the path is built from it directly, so a mismatch is what
 * makes the trace visibly cut across (or fall short of) the real rounded
 * corner. A crisp white core stroke (reads clearly against this app's dark,
 * `colors.ink`-background selected surfaces) sits over a wider, Skia
 * `BlurMask`-blurred halo in `colors.flow` — the same token the "Flow: N
 * days" pulse is built from — which blooms into a brief, soft full-perimeter
 * glow right as the sweep completes, then fades with it into the pause.
 */
export function ActionButtonRingAccent({ height, radius, width }: { height: number; radius: number; width: number }) {
  const t = useSharedValue(0);

  useEffect(() => {
    t.value = withRepeat(withTiming(RING_TOTAL_MS, { duration: RING_TOTAL_MS, easing: Easing.linear }), -1, false);
  }, [t]);

  const end = useDerivedValue(() => ringDrawEnd(t.value));
  const ringOpacity = useDerivedValue(() => ringOpacityAt(t.value));
  const glowBoost = useDerivedValue(() => ringGlowBoostAt(t.value));
  const glowStrokeWidth = useDerivedValue(() => GLOW_STROKE_WIDTH + glowBoost.value * GLOW_BLOOM_WIDTH);
  const glowBlur = useDerivedValue(() => GLOW_BLUR_BASE + glowBoost.value * GLOW_BLOOM_BLUR);

  if (width <= 0 || height <= 0) return null;

  if (!skia) {
    return <FallbackRing radius={radius} />;
  }

  const { BlurMask, Canvas, Group, Path } = skia;

  const { leftPath, rightPath } = ringHalfPaths(width, height, radius);

  return (
    <RingAccentErrorBoundary radius={radius}>
      <Animated.View pointerEvents="none" style={StyleSheet.absoluteFill} testID="action-button-ring-accent">
        <Canvas style={StyleSheet.absoluteFill}>
          <Group opacity={ringOpacity}>
            <Path color={colors.flow} end={end} opacity={GLOW_OPACITY} path={leftPath} start={0} strokeCap="round" strokeWidth={glowStrokeWidth} style="stroke">
              <BlurMask blur={glowBlur} style="normal" />
            </Path>
            <Path color={colors.flow} end={end} opacity={GLOW_OPACITY} path={rightPath} start={0} strokeCap="round" strokeWidth={glowStrokeWidth} style="stroke">
              <BlurMask blur={glowBlur} style="normal" />
            </Path>
            <Path color={colors.flow} end={end} opacity={RIM_OPACITY} path={leftPath} start={0} strokeCap="round" strokeWidth={RIM_STROKE_WIDTH} style="stroke">
              <BlurMask blur={RIM_BLUR} style="normal" />
            </Path>
            <Path color={colors.flow} end={end} opacity={RIM_OPACITY} path={rightPath} start={0} strokeCap="round" strokeWidth={RIM_STROKE_WIDTH} style="stroke">
              <BlurMask blur={RIM_BLUR} style="normal" />
            </Path>
            <Path color={colors.white} end={end} path={leftPath} start={0} strokeCap="round" strokeWidth={CORE_STROKE_WIDTH} style="stroke" />
            <Path color={colors.white} end={end} path={rightPath} start={0} strokeCap="round" strokeWidth={CORE_STROKE_WIDTH} style="stroke" />
          </Group>
        </Canvas>
      </Animated.View>
    </RingAccentErrorBoundary>
  );
}
