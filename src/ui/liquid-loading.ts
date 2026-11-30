/**
 * Pure timing/geometry for the Quick Read full-bleed liquid loader
 * (`DropMicLiquidLoader`) — kept separate from the Skia-driving component so
 * the actual curves are unit-testable without mounting a Canvas. Two
 * phases, matching this app's "never invented progress" rule:
 *
 * - Pending: rises on a decelerating curve toward `PENDING_RISE_TARGET`
 *   (never fully covers the screen) and then holds there — the wave's own
 *   continuous motion (`waveSurfaceOffset`) keeps it visually alive without
 *   the fill level itself ever claiming the read is further along than it
 *   actually is.
 * - Ready: once the real result has arrived, surges cleanly from wherever
 *   the pending rise had reached up to `READY_SURGE_TARGET` (a slight
 *   overshoot past full, so the crest visibly clears the top edge) over
 *   `READY_SURGE_DURATION_MS`, then hands off to the caller.
 * - Failed: if the request comes back a failure instead, drains cleanly
 *   from wherever the pending rise had reached back down to empty over
 *   `DRAIN_DURATION_MS`, then hands off — the saved Drop and recording are
 *   untouched by any of this; it is purely how the loader itself resolves.
 */

export const PENDING_FILL_START = 0.08;
export const PENDING_RISE_TARGET = 0.82;
export const PENDING_RISE_DURATION_MS = 6500;
export const READY_SURGE_TARGET = 1.08;
export const READY_SURGE_DURATION_MS = 320;
export const DRAIN_DURATION_MS = 600;

function easeOutCubic(t: number): number {
  'worklet';
  const inv = 1 - t;
  return 1 - inv * inv * inv;
}

function easeInOutCubic(t: number): number {
  'worklet';
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}

/** Fill fraction while genuinely waiting — approaches but never reaches `PENDING_RISE_TARGET` before a real result exists. */
export function pendingFillAtElapsed(elapsedMs: number): number {
  'worklet';
  const t = Math.min(1, Math.max(0, elapsedMs / PENDING_RISE_DURATION_MS));
  return PENDING_FILL_START + (PENDING_RISE_TARGET - PENDING_FILL_START) * easeOutCubic(t);
}

/** Fill fraction during the ready surge, starting from wherever the pending rise had actually reached. */
export function readySurgeFillAtElapsed(elapsedMs: number, fromFill: number): number {
  'worklet';
  const t = Math.min(1, Math.max(0, elapsedMs / READY_SURGE_DURATION_MS));
  return fromFill + (READY_SURGE_TARGET - fromFill) * easeInOutCubic(t);
}

/** Fill fraction while draining after a failure, starting from wherever the pending rise had actually reached, down to empty. */
export function drainFillAtElapsed(elapsedMs: number, fromFill: number): number {
  'worklet';
  const t = Math.min(1, Math.max(0, elapsedMs / DRAIN_DURATION_MS));
  return fromFill * (1 - easeInOutCubic(t));
}

const WAVE_AMPLITUDE_1 = 16;
const WAVE_AMPLITUDE_2 = 8;
/** The largest vertical distance `waveSurfaceOffset` can return, either direction. */
export const WAVE_MAX_AMPLITUDE = WAVE_AMPLITUDE_1 + WAVE_AMPLITUDE_2;

/**
 * Vertical offset (px) of the liquid's surface at a horizontal fraction
 * (0–1 across the canvas) and elapsed seconds — two summed sine waves at
 * different speeds/phases so the crest reads as organic rather than a
 * single mechanically uniform ripple.
 */
export function waveSurfaceOffset(xFraction: number, elapsedSeconds: number): number {
  'worklet';
  return (
    Math.sin(xFraction * Math.PI * 2.2 + elapsedSeconds * 2.6) * WAVE_AMPLITUDE_1 +
    Math.cos(xFraction * Math.PI * 3.8 - elapsedSeconds * 1.9) * WAVE_AMPLITUDE_2
  );
}

export type TeardropSpec = {
  phaseFraction: number;
  sizePt: number;
  speedPxPerSec: number;
  /** Horizontal position as a fraction (0–1) of the canvas width. */
  xFraction: number;
};

export const TEARDROP_COUNT = 10;

/** Deterministic, evenly-spread teardrop specs — staggered position/speed/size/phase so they never clump into a rigid line. */
export function teardropSpecs(count: number = TEARDROP_COUNT): TeardropSpec[] {
  return Array.from({ length: count }, (_, i) => ({
    phaseFraction: (i * 0.37) % 1,
    sizePt: 14 + (i % 3) * 5,
    speedPxPerSec: 190 + (i % 4) * 55,
    xFraction: (i + 0.5) / count + ((i % 3) - 1) * 0.015,
  }));
}

/** Looping vertical position (px from the top of a `travelHeight`-tall fall zone) for one teardrop at a given elapsed time. */
export function teardropYAtElapsed(elapsedSeconds: number, spec: TeardropSpec, travelHeight: number): number {
  'worklet';
  if (travelHeight <= 0) {
    return -9999;
  }
  const traveled = elapsedSeconds * spec.speedPxPerSec + spec.phaseFraction * travelHeight;
  return ((traveled % travelHeight) + travelHeight) % travelHeight - spec.sizePt;
}
