/**
 * Pure geometry/timing for StudioDigitTimer's per-character blur-morph
 * transition — kept Skia- and Reanimated-free so the actual math is directly
 * unit-testable, the same split action-button-accents.ts and
 * SolariTransitionOverlay use for their own animation math. The component
 * files just wire these into `useDerivedValue` callbacks.
 *
 * Timing was reverse-engineered from a 60fps frame-by-frame extraction of a
 * reference counter app: the outgoing digit visibly blurs/fades across
 * roughly the first 100ms, the incoming digit resolves to fully crisp by
 * ~120-150ms. `MORPH_DURATION_MS` below sits in that measured range.
 */

/** Total duration of one digit's blur-morph transition, start to fully settled. */
export const MORPH_DURATION_MS = 170;

/** Peak blur radius (px) either digit reaches mid-transition. */
export const MORPH_MAX_BLUR = 9;

/** How far the outgoing digit shrinks as it recedes/fades. */
export const MORPH_SCALE_OUT = 0.94;

/** How far oversized the incoming digit starts before settling to 1. */
export const MORPH_SCALE_IN_START = 1.06;

/** Extra, constant blur layered on top of the morph blur for the reflection only — it's never meant to be sharp even at rest. */
export const REFLECTION_BASE_BLUR = 6;

function clamp01(p: number): number {
  'worklet';
  if (p <= 0) return 0;
  if (p >= 1) return 1;
  return p;
}

/** The outgoing (previous-value) layer's opacity at progress `p` (0-1) — gone by 70% of the way through. */
export function outgoingOpacityAtProgress(p: number): number {
  'worklet';
  const t = clamp01(p);
  if (t >= 0.7) return 0;
  return 1 - t / 0.7;
}

/** The incoming (current-value) layer's opacity at progress `p` (0-1) — starts appearing at 20%, fully in by 100%. */
export function incomingOpacityAtProgress(p: number): number {
  'worklet';
  const t = clamp01(p);
  if (t <= 0.2) return 0;
  return (t - 0.2) / 0.8;
}

/** The outgoing layer's blur radius (px) at progress `p` — grows from 0 to the peak as it recedes. */
export function outgoingBlurAtProgress(p: number): number {
  'worklet';
  return clamp01(p) * MORPH_MAX_BLUR;
}

/** The incoming layer's blur radius (px) at progress `p` — starts at the peak and resolves to 0 (crisp). */
export function incomingBlurAtProgress(p: number): number {
  'worklet';
  return (1 - clamp01(p)) * MORPH_MAX_BLUR;
}

/** The outgoing layer's scale at progress `p` — settles down to `MORPH_SCALE_OUT`. */
export function outgoingScaleAtProgress(p: number): number {
  'worklet';
  const t = clamp01(p);
  return 1 - (1 - MORPH_SCALE_OUT) * t;
}

/** The incoming layer's scale at progress `p` — settles down from `MORPH_SCALE_IN_START` to 1. */
export function incomingScaleAtProgress(p: number): number {
  'worklet';
  const t = clamp01(p);
  return MORPH_SCALE_IN_START - (MORPH_SCALE_IN_START - 1) * t;
}

/** The total blur (px) applied to the reflection's copy of a layer, given that layer's own hero blur. */
export function reflectionBlurFor(heroBlur: number): number {
  'worklet';
  return REFLECTION_BASE_BLUR + heroBlur;
}
