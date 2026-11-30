/**
 * Pure geometry/timing for ActionButton's decorative accents (the "New Drop!"
 * neon ring trace and the primary CTAs' subtle periodic flash+depress pulse).
 * Kept Skia- and Reanimated-free so the actual math is directly unit-testable,
 * the same split SolariTransitionOverlay uses for its own tile geometry: the
 * component files just wire these into `useDerivedValue`/`useAnimatedStyle`
 * callbacks.
 */

// --- Ring (New Drop!) ---------------------------------------------------

/** Time to draw each half-stroke from the top-center start to the bottom-center meeting point. */
export const RING_DRAW_MS = 650;
/** How long the fully-drawn ring is held before fading. */
export const RING_HOLD_MS = 280;
/** How long the fade-out takes once the hold ends. */
export const RING_FADE_MS = 220;
/** Idle gap, fully hidden, before the next loop starts. */
export const RING_PAUSE_MS = 2200;
export const RING_TOTAL_MS = RING_DRAW_MS + RING_HOLD_MS + RING_FADE_MS + RING_PAUSE_MS;

/**
 * SVG path strings for the two symmetric halves of a rounded rect's border,
 * each starting at top-center and ending at bottom-center — one going
 * clockwise via the right side, the other counter-clockwise via the left —
 * so animating both with the same `end` value draws them outward together
 * and lands them at the bottom at the same instant.
 */
export function ringHalfPaths(width: number, height: number, radius: number): { leftPath: string; rightPath: string } {
  const w = Math.max(0, width);
  const h = Math.max(0, height);
  const r = Math.max(0, Math.min(radius, w / 2, h / 2));
  const cx = w / 2;

  const rightPath = `M ${cx} 0 L ${w - r} 0 A ${r} ${r} 0 0 1 ${w} ${r} L ${w} ${h - r} A ${r} ${r} 0 0 1 ${w - r} ${h} L ${cx} ${h}`;
  const leftPath = `M ${cx} 0 L ${r} 0 A ${r} ${r} 0 0 0 0 ${r} L 0 ${h - r} A ${r} ${r} 0 0 0 ${r} ${h} L ${cx} ${h}`;

  return { leftPath, rightPath };
}

/**
 * How much of each half-stroke is drawn (0–1) at elapsed time `tMs` within
 * one loop. Called from inside `useDerivedValue` on the UI thread, so it
 * must be a worklet itself — a plain JS function only exists on the JS
 * thread, and calling it synchronously from there throws.
 */
export function ringDrawEnd(tMs: number): number {
  'worklet';
  if (tMs <= 0) return 0;
  if (tMs >= RING_DRAW_MS) return 1;
  return tMs / RING_DRAW_MS;
}

/**
 * The ring's overall opacity (0–1) at elapsed time `tMs` within one loop:
 * draw and hold at full, then fade, then stay hidden through the pause.
 * Also called from `useDerivedValue` — see `ringDrawEnd` on why this is a worklet.
 */
export function ringOpacityAt(tMs: number): number {
  'worklet';
  const fadeStart = RING_DRAW_MS + RING_HOLD_MS;
  const fadeEnd = fadeStart + RING_FADE_MS;
  if (tMs <= fadeStart) return 1;
  if (tMs >= fadeEnd) return 0;
  return 1 - (tMs - fadeStart) / RING_FADE_MS;
}

/** How long the glow blooms from its thin tracing width up to its full, resting-perimeter width, right as the sweep finishes. */
export const RING_GLOW_BLOOM_MS = 140;

/**
 * A 0–1 boost, on top of the thin tracing stroke, that blooms the whole
 * perimeter into a soft, wider glow right as the draw completes — holds
 * through the hold phase, then recedes in step with `ringOpacityAt`'s own
 * fade. 0 throughout the draw itself and through the pause. Also called from
 * `useDerivedValue` — see `ringDrawEnd` on why this is a worklet.
 */
export function ringGlowBoostAt(tMs: number): number {
  'worklet';
  if (tMs <= RING_DRAW_MS) return 0;
  const bloomEnd = RING_DRAW_MS + RING_GLOW_BLOOM_MS;
  if (tMs < bloomEnd) return (tMs - RING_DRAW_MS) / RING_GLOW_BLOOM_MS;
  const fadeStart = RING_DRAW_MS + RING_HOLD_MS;
  if (tMs <= fadeStart) return 1;
  const fadeEnd = fadeStart + RING_FADE_MS;
  if (tMs >= fadeEnd) return 0;
  return 1 - (tMs - fadeStart) / RING_FADE_MS;
}

// --- Flash + depress pulse (main CTAs) ------------------------------------
// Deliberately subtle and infrequent now — the flowing highlight below is
// the main eye-catching motion; this is just a slow, quiet "breathing" pulse
// underneath it, paired with a slight press-down to feel tactile.

/** How long the pulse takes to rise from nothing to its peak. */
export const FLASH_FADE_IN_MS = 220;
/** How long the pulse holds at its peak before easing back down. */
export const FLASH_HOLD_MS = 160;
/** How long the pulse takes to ease back out to nothing. */
export const FLASH_FADE_OUT_MS = 380;
/** Idle gap, fully at rest, before the next pulse — long and infrequent on purpose. */
export const FLASH_PAUSE_MS = 3600;
export const FLASH_TOTAL_MS = FLASH_FADE_IN_MS + FLASH_HOLD_MS + FLASH_FADE_OUT_MS + FLASH_PAUSE_MS;

/** The flash overlay never reaches solid white — capped well below full opacity so it reads as a soft brightening, not a blinding strobe. */
export const FLASH_PEAK_OPACITY = 0.32;
/** How far the button scales down at the pulse's peak — a slight, tactile "depress", not a hard squash. */
export const FLASH_PRESS_SCALE_MIN = 0.97;

/**
 * The underlying 0–1 rise/hold/fall curve at elapsed time `tMs` within one
 * loop — shared by both the flash overlay's opacity (scaled by
 * `FLASH_PEAK_OPACITY`) and the button's press-depress scale, so the glow and
 * the squish stay perfectly in sync. Called from `useAnimatedStyle` on the UI
 * thread — see `ringDrawEnd` on why this is a worklet.
 */
export function flashPulseAt(tMs: number): number {
  'worklet';
  if (tMs <= 0) return 0;
  if (tMs < FLASH_FADE_IN_MS) return tMs / FLASH_FADE_IN_MS;
  const holdEnd = FLASH_FADE_IN_MS + FLASH_HOLD_MS;
  if (tMs < holdEnd) return 1;
  const fadeOutEnd = holdEnd + FLASH_FADE_OUT_MS;
  if (tMs < fadeOutEnd) return 1 - (tMs - holdEnd) / FLASH_FADE_OUT_MS;
  return 0;
}

/** The flash overlay's visible opacity (0–`FLASH_PEAK_OPACITY`) at elapsed time `tMs`. */
export function flashOpacityAt(tMs: number): number {
  'worklet';
  return flashPulseAt(tMs) * FLASH_PEAK_OPACITY;
}

/** The button's scale (1 down to `FLASH_PRESS_SCALE_MIN`) at elapsed time `tMs` — depresses in lockstep with the flash. */
export function flashPressScaleAt(tMs: number): number {
  'worklet';
  return 1 - (1 - FLASH_PRESS_SCALE_MIN) * flashPulseAt(tMs);
}
