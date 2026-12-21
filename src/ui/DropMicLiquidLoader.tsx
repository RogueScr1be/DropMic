import { useEffect, useRef } from 'react';
import { AppState, Platform, StyleSheet, Text, View } from 'react-native';
import { Canvas, Group, LinearGradient, Mask, Path, Rect, Skia, vec, type SkSize } from '@shopify/react-native-skia';
import Animated, { useAnimatedStyle, useDerivedValue, useFrameCallback, useSharedValue, type DerivedValue, type SharedValue } from 'react-native-reanimated';

import type { QuickReadProcessingStage } from '@/features/quick-read/quick-read-service';
import { colors } from './theme';
import {
  DRAIN_DURATION_MS,
  PENDING_FILL_START,
  READY_SURGE_DURATION_MS,
  drainFillAtElapsed,
  pendingFillAtElapsed,
  readySurgeFillAtElapsed,
  teardropSpecs,
  teardropYAtElapsed,
  waveSurfaceOffset,
} from './liquid-loading';

/**
 * DropMic's full-bleed Quick Read loader — a dual-sine liquid wave rising
 * edge-to-edge, with teardrop silhouettes falling into it, modeled on a
 * reference app's full-viewport liquid reveal. Replaces the earlier small,
 * boxed loader entirely.
 *
 * Keeps this app's "never invented progress" rule exactly: while genuinely
 * waiting (`isReady`/`didFail` both false) the fill rises on a decelerating
 * curve toward `PENDING_RISE_TARGET` and holds there — the wave's own
 * continuous motion keeps it visually alive without the fill level itself
 * ever claiming the read is further along than it is. Once `isReady`
 * becomes true, it surges the rest of the way and calls `onRevealComplete`.
 * If the request fails instead, `didFail` drains the liquid cleanly back to
 * empty and calls `onDrainComplete` — a different, calmer resolution for a
 * different outcome, never a hard cut to the retry screen. Neither prop is
 * ever meant to be true at once; `isReady` wins if both somehow are.
 *
 * Skia is deliberately skipped on web (this app's existing convention for
 * every other Skia-backed view — see StudioDigitTimer) and under reduced
 * motion, in favor of a plain static panel carrying the same label.
 *
 * All per-stage labels are unchanged from the component this replaces
 * (see `r0f-d-take-two.test.ts`'s "Codex's observation contract", which
 * asserts these exact strings) — only their on-screen presentation is new
 * (`textTransform: 'uppercase'` is a style, not a content change, so that
 * contract keeps passing unmodified).
 */

export const QUICK_READ_STAGE_LABELS: Record<QuickReadProcessingStage, string> = {
  preparing: 'Preparing your Quick Read',
  uploading: 'Uploading your saved Drop',
  waiting: 'Waiting for your Quick Read',
  comparing: 'Comparing your two takes',
};

/** Shown whenever no client-observed boundary has been reported yet — never a guess at one. */
export const GENERIC_WAITING_LABEL = 'Analyzing Your Drop';

/**
 * Pulled from DropMic's own theme tokens (`@/ui/theme`) rather than
 * hardcoded hex values, so the loader always matches the On-Air Authority
 * identity — a pulsing On-Air Crimson liquid fill on the canvas backdrop,
 * never a separate purple/blue palette of its own.
 */
const PALETTE = {
  backdrop: colors.bgCanvas,
  dropBottom: colors.onAirPressed,
  dropMid: colors.onAir,
  dropTop: colors.white,
  liquidCrest: colors.onAir,
  liquidMid: colors.onAirPressed,
  liquidBase: colors.onAirPressed,
  // The second, further-back wave layer — a flat, lighter tint (not the
  // front wave's full gradient) so it reads as sitting behind glass rather
  // than competing with the real surface for attention.
  backWave: colors.onAir,
  // A crisp, bright stroke traced along just the front wave's own crest —
  // distinct from `liquidCrest` (which tints the fill near the surface).
  crestHighlight: colors.white,
  statusText: colors.textPrimary,
} as const;

const DROPS = teardropSpecs();
const WAVE_SEGMENTS = 28;
const DROP_FADE_ZONE = 24;
/** The back wave moves at a different speed/phase than the front one, so the two never fall into lockstep. */
const BACK_WAVE_SPEED = 0.68;
const BACK_WAVE_PHASE = 9.4;
const BACK_WAVE_OPACITY = 0.25;
const CREST_STROKE_WIDTH = 1.5;

/** The generic waiting copy, split into independently floating words — see BuoyantWord. */
const BUOYANT_WORDS = [
  { label: 'ANALYZING', phaseOffset: 0, xRatio: 0.28 },
  { label: 'YOUR', phaseOffset: 0.8, xRatio: 0.52 },
  { label: 'DROP', phaseOffset: 1.5, xRatio: 0.74 },
] as const;
const BUOYANT_WORD_WIDTH = 160;

function createTeardropPath(cx: number, topY: number, size: number) {
  'worklet';
  const path = Skia.Path.Make();
  const r = size * 0.36;
  const bottomY = topY + size;
  path.moveTo(cx, topY);
  path.cubicTo(cx + r * 0.9, topY + size * 0.5, cx + r, bottomY - r * 1.4, cx + r, bottomY - r * 0.4);
  path.cubicTo(cx + r, bottomY + r * 0.4, cx - r, bottomY + r * 0.4, cx - r, bottomY - r * 0.4);
  path.cubicTo(cx - r, bottomY - r * 1.4, cx - r * 0.9, topY + size * 0.5, cx, topY);
  path.close();
  return path;
}

type Props = {
  /** Flip to true once the request has come back a failure — drains the liquid instead of surging it. */
  didFail?: boolean;
  /** Top safe-area inset, so falling teardrops fade in below the status bar instead of emerging through it. Defaults to 0 for callers with no inset to report. */
  insetsTop?: number;
  /** Flip to true once the real Quick Read result has arrived. */
  isReady?: boolean;
  /** Overrides the stage-derived label entirely, for a caller with no real stage to report. */
  label?: string;
  /** Called exactly once, after the failure drain finishes. */
  onDrainComplete?: () => void;
  /** Called exactly once, after the ready surge finishes. */
  onRevealComplete?: () => void;
  reducedMotion: boolean;
  /** Omit until a real client-observed boundary is known; shows GENERIC_WAITING_LABEL until then. */
  stage?: QuickReadProcessingStage;
};

export function DropMicLiquidLoader({ didFail = false, insetsTop = 0, isReady = false, label, onDrainComplete, onRevealComplete, reducedMotion, stage }: Props) {
  const effectiveLabel = label ?? (stage ? QUICK_READ_STAGE_LABELS[stage] : GENERIC_WAITING_LABEL);
  const useStaticFallback = reducedMotion || Platform.OS === 'web';

  const canvasSize = useSharedValue<SkSize>({ height: 0, width: 0 });
  const elapsedSec = useSharedValue(0);
  // -1 means "still pending" — fillProgress reads pendingFillAtElapsed below
  // until the instant `isReady` flips true, at which point this captures
  // the clock's own current value (so the surge is timed from when it
  // actually started) and `fillAtReadyStart` snapshots the pending rise's
  // own current fill (so the surge starts from wherever it really was, not
  // an assumed value).
  const readyStartSec = useSharedValue(-1);
  const fillAtReadyStart = useSharedValue(PENDING_FILL_START);
  // Same pattern, for the failure/drain path — see the comment above.
  const drainStartSec = useSharedValue(-1);
  const fillAtDrainStart = useSharedValue(PENDING_FILL_START);

  const frameCallback = useFrameCallback((info) => {
    elapsedSec.value += (info.timeSincePreviousFrame ?? 16.67) / 1000;
  }, !useStaticFallback);

  useEffect(() => {
    if (useStaticFallback) {
      return undefined;
    }
    const subscription = AppState.addEventListener('change', (state) => {
      frameCallback.setActive(state === 'active');
    });
    return () => {
      frameCallback.setActive(false);
      subscription.remove();
    };
  }, [frameCallback, useStaticFallback]);

  const wasReady = useRef(false);
  const wasFailed = useRef(false);
  useEffect(() => {
    if (useStaticFallback) {
      return;
    }
    if (isReady && !wasReady.current) {
      fillAtReadyStart.value = pendingFillAtElapsed(elapsedSec.value * 1000);
      readyStartSec.value = elapsedSec.value;
    }
    if (didFail && !wasFailed.current) {
      fillAtDrainStart.value = pendingFillAtElapsed(elapsedSec.value * 1000);
      drainStartSec.value = elapsedSec.value;
    }
    wasReady.current = isReady;
    wasFailed.current = didFail;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [didFail, isReady, useStaticFallback]);

  // Both callbacks fire from plain JS timers — not a UI-thread Reanimated
  // reaction tied to the frame-driven `elapsedSec` clock — purely so this is
  // unit-testable with fake timers the same way the component it replaces
  // was (a UI-thread reaction can't be driven from a Jest test, and never
  // actually fires in this app's own test environment, since nothing pumps
  // a real frame loop there). Both durations are short enough that these
  // timers and the visual animations above — which keep running on their
  // own, independent clock — are never perceptibly out of sync in real use.
  useEffect(() => {
    if (!isReady || !onRevealComplete) {
      return undefined;
    }
    if (useStaticFallback) {
      onRevealComplete();
      return undefined;
    }
    const timer = setTimeout(onRevealComplete, READY_SURGE_DURATION_MS);
    return () => clearTimeout(timer);
  }, [isReady, onRevealComplete, useStaticFallback]);

  useEffect(() => {
    if (!didFail || !onDrainComplete) {
      return undefined;
    }
    if (useStaticFallback) {
      onDrainComplete();
      return undefined;
    }
    const timer = setTimeout(onDrainComplete, DRAIN_DURATION_MS);
    return () => clearTimeout(timer);
  }, [didFail, onDrainComplete, useStaticFallback]);

  const fillProgress = useDerivedValue(() => {
    if (drainStartSec.value >= 0) {
      return drainFillAtElapsed((elapsedSec.value - drainStartSec.value) * 1000, fillAtDrainStart.value);
    }
    if (readyStartSec.value >= 0) {
      return readySurgeFillAtElapsed((elapsedSec.value - readyStartSec.value) * 1000, fillAtReadyStart.value);
    }
    return pendingFillAtElapsed(elapsedSec.value * 1000);
  });

  const wavePath = useDerivedValue(() => {
    const { height, width } = canvasSize.value;
    const path = Skia.Path.Make();
    if (width <= 0 || height <= 0) {
      return path;
    }
    const baseY = height * (1 - fillProgress.value);
    path.moveTo(0, height);
    path.lineTo(0, baseY);
    for (let i = 0; i <= WAVE_SEGMENTS; i++) {
      const xFraction = i / WAVE_SEGMENTS;
      path.lineTo(xFraction * width, baseY + waveSurfaceOffset(xFraction, elapsedSec.value));
    }
    path.lineTo(width, height);
    path.close();
    return path;
  });

  // A second, further-back wave layer at a different phase speed (see
  // `BACK_WAVE_SPEED`/`BACK_WAVE_PHASE`) so the two surfaces drift apart and
  // back together rather than moving in lockstep — the "flat single
  // silhouette" the front wave alone reads as over a long wait becomes a
  // genuine sense of depth once this is visible shifting independently
  // behind it. Same fill level as the front wave; only its own crest wobble
  // differs.
  const backWavePath = useDerivedValue(() => {
    const { height, width } = canvasSize.value;
    const path = Skia.Path.Make();
    if (width <= 0 || height <= 0) {
      return path;
    }
    const baseY = height * (1 - fillProgress.value);
    path.moveTo(0, height);
    path.lineTo(0, baseY);
    for (let i = 0; i <= WAVE_SEGMENTS; i++) {
      const xFraction = i / WAVE_SEGMENTS;
      path.lineTo(xFraction * width, baseY + waveSurfaceOffset(xFraction, elapsedSec.value * BACK_WAVE_SPEED + BACK_WAVE_PHASE));
    }
    path.lineTo(width, height);
    path.close();
    return path;
  });

  // Just the front wave's own top edge, open (not closed into a fill) and
  // stroked — a crisp, bright line tracing the crest itself, distinct from
  // the gradient tint already in the fill beneath it.
  const crestPath = useDerivedValue(() => {
    const { height, width } = canvasSize.value;
    const path = Skia.Path.Make();
    if (width <= 0 || height <= 0) {
      return path;
    }
    const baseY = height * (1 - fillProgress.value);
    path.moveTo(0, baseY + waveSurfaceOffset(0, elapsedSec.value));
    for (let i = 1; i <= WAVE_SEGMENTS; i++) {
      const xFraction = i / WAVE_SEGMENTS;
      path.lineTo(xFraction * width, baseY + waveSurfaceOffset(xFraction, elapsedSec.value));
    }
    return path;
  });

  const dropsPath = useDerivedValue(() => {
    const { height, width } = canvasSize.value;
    const combined = Skia.Path.Make();
    if (width <= 0 || height <= 0) {
      return combined;
    }
    const surfaceY = height * (1 - fillProgress.value);
    if (surfaceY < DROP_FADE_ZONE) {
      return combined;
    }
    const travelHeight = surfaceY + DROP_FADE_ZONE;
    for (const spec of DROPS) {
      const y = teardropYAtElapsed(elapsedSec.value, spec, travelHeight);
      if (y < surfaceY) {
        combined.addPath(createTeardropPath(spec.xFraction * width, y, spec.sizePt));
      }
    }
    return combined;
  });

  const waveGradientEnd = useDerivedValue(() => vec(canvasSize.value.width, canvasSize.value.height));
  const dropsGradientEnd = useDerivedValue(() => vec(0, canvasSize.value.height * 0.7));

  // Only the generic "still waiting, nothing known yet" copy gets the
  // buoyant per-word treatment — a real client-observed stage, or a caller's
  // own custom label, keeps rendering as the single static line it always
  // has (unchanged presentation; see this file's own top comment on why
  // those exact strings are a cross-file contract).
  const isGenericLabel = !label && !stage;

  if (useStaticFallback) {
    return (
      <View style={styles.fallback} testID="dropmic-liquid-loader">
        <Text accessibilityLiveRegion="polite" accessibilityRole="header" style={styles.statusText}>{effectiveLabel}</Text>
      </View>
    );
  }

  return (
    <View style={styles.root} testID="dropmic-liquid-loader">
      <Canvas onSize={canvasSize} style={styles.canvas}>
        {/*
          Luminance mask: fully opaque (white) at/below `insetsTop + 50`,
          fully transparent (black) at/above `insetsTop + 8`, linearly
          blended in between — so a falling teardrop softly fades into view
          as it crosses below the status bar instead of visibly emerging
          from behind/through it. The mask rect is oversized on purpose; it
          only shapes opacity, so overflow past the real canvas is harmless.
        */}
        <Mask
          mask={
            <Rect height={4000} width={4000} x={-2000} y={0}>
              <LinearGradient colors={['black', 'white']} end={vec(0, insetsTop + 50)} start={vec(0, insetsTop + 8)} />
            </Rect>
          }
          mode="luminance">
          <Path path={dropsPath}>
            <LinearGradient colors={[PALETTE.dropTop, PALETTE.dropMid, PALETTE.dropBottom]} end={dropsGradientEnd} start={vec(0, 0)} />
          </Path>
        </Mask>
        <Group>
          <Path color={PALETTE.backWave} opacity={BACK_WAVE_OPACITY} path={backWavePath} />
          <Path path={wavePath}>
            <LinearGradient colors={[PALETTE.liquidCrest, PALETTE.liquidMid, PALETTE.liquidBase]} end={waveGradientEnd} start={vec(0, 0)} />
          </Path>
          <Path color={PALETTE.crestHighlight} opacity={0.55} path={crestPath} style="stroke" strokeWidth={CREST_STROKE_WIDTH} />
        </Group>
      </Canvas>
      {isGenericLabel ? (
        <>
          {BUOYANT_WORDS.map((word) => (
            <BuoyantWord canvasSize={canvasSize} elapsedSec={elapsedSec} fillProgress={fillProgress} key={word.label} {...word} />
          ))}
          {/* Visually hidden (not decorative — still reachable for VoiceOver
              and for tests that assert the exact combined label), carrying
              the full phrase the three floating words above spell out. */}
          <Text accessibilityLiveRegion="polite" accessibilityRole="header" style={styles.visuallyHiddenLabel}>{effectiveLabel}</Text>
        </>
      ) : (
        <BuoyantLine elapsedSec={elapsedSec} label={effectiveLabel} />
      )}
    </View>
  );
}

/**
 * One word of the generic waiting copy, floating on the liquid surface: its
 * vertical position and slight tilt are sampled directly from the same
 * dual-sine `waveSurfaceOffset` the Skia wave itself is drawn from (at this
 * word's own horizontal position), so it physically bobs and tips with the
 * actual crest rather than animating along some separate, disconnected clock.
 */
function BuoyantWord({ canvasSize, elapsedSec, fillProgress, label, phaseOffset, xRatio }: {
  canvasSize: SharedValue<SkSize>;
  elapsedSec: SharedValue<number>;
  fillProgress: DerivedValue<number>;
  label: string;
  phaseOffset: number;
  xRatio: number;
}) {
  const style = useAnimatedStyle(() => {
    const { height, width } = canvasSize.value;
    if (width <= 0 || height <= 0) {
      return { opacity: 0 };
    }
    const t = elapsedSec.value;
    const surfaceY = height * (1 - fillProgress.value);
    const waveOffset = waveSurfaceOffset(xRatio, t + phaseOffset);
    const slopeTilt = Math.cos(xRatio * Math.PI * 2.2 + t * 2.6 + phaseOffset) * 2.4;
    // Keeps every word comfortably inside the upper liquid body — never
    // floating off the top edge while the fill is still low.
    const clampedY = Math.max(height * 0.42, surfaceY + 72) + waveOffset;
    return {
      left: xRatio * width - BUOYANT_WORD_WIDTH / 2,
      opacity: 1,
      transform: [{ translateY: clampedY }, { rotate: `${slopeTilt}deg` }],
    };
  });

  return (
    <Animated.Text accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.buoyantWord, style]}>
      {label}
    </Animated.Text>
  );
}

/**
 * The single-line treatment for a real, client-observed stage (or a
 * caller-supplied custom label) — unlike the three independently floating
 * `BuoyantWord`s used for the fully-generic copy, a longer sentence like
 * "Waiting for your Quick Read" stays as ONE line (splitting it word-by-word
 * would read as chaotic rather than alive), gently bobbing/tilting with the
 * same crest sample as the buoyant words so a long "waiting" stage never
 * sits frozen — the complaint this replaces.
 */
function BuoyantLine({ elapsedSec, label }: {
  elapsedSec: SharedValue<number>;
  label: string;
}) {
  const style = useAnimatedStyle(() => {
    const t = elapsedSec.value;
    const waveOffset = waveSurfaceOffset(0.5, t);
    const slopeTilt = Math.cos(t * 2.6) * 1.6;
    return {
      transform: [{ translateY: waveOffset * 0.5 }, { rotate: `${slopeTilt}deg` }],
    };
  });

  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents="none" style={styles.labelWrap}>
      <Animated.Text accessibilityLiveRegion="polite" accessibilityRole="header" style={[styles.statusText, style]}>{label}</Animated.Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { backgroundColor: PALETTE.backdrop, flex: 1 },
  canvas: { flex: 1 },
  fallback: { alignItems: 'center', backgroundColor: PALETTE.backdrop, flex: 1, justifyContent: 'center', padding: 32 },
  labelWrap: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32, position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 },
  statusText: {
    color: PALETTE.statusText,
    fontSize: 14,
    fontWeight: '900',
    letterSpacing: 2.2,
    textAlign: 'center',
    textTransform: 'uppercase',
  },
  buoyantWord: {
    color: PALETTE.statusText,
    fontSize: 17,
    fontWeight: '900',
    letterSpacing: 2.2,
    position: 'absolute',
    textAlign: 'center',
    textTransform: 'uppercase',
    top: 0,
    width: BUOYANT_WORD_WIDTH,
  },
  // Standard "accessible but invisible" treatment: still a real node with
  // real text (for VoiceOver and for tests asserting the full label), just
  // never actually painted — the three BuoyantWord pieces are what's seen.
  visuallyHiddenLabel: { height: 1, opacity: 0, overflow: 'hidden', position: 'absolute', width: 1 },
});
