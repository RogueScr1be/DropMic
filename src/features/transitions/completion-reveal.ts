/**
 * Pure geometry/timing for the "Drop Saved" reveal — the celebration that
 * bridges the end of recording into the completion screen: a navy field
 * blooms outward from the badge to cover the screen, two soft concentric
 * rings pulse behind it during a brief hold, then the field collapses back
 * into the badge and fires a restrained radial dot burst as it locks into
 * place.
 *
 * Driven by a single linear "elapsed ms since the reveal started" clock
 * (see CompletionBloomTransition) rather than several chained Reanimated
 * animations — every visual value below is a pure function of that one
 * elapsed value, which is what makes the whole choreography directly
 * unit-testable without touching Reanimated at all. The curves here mirror
 * exactly what the equivalent chained `withTiming`/`withDelay` calls would
 * produce: a value this module calls a "progress" has already had its own
 * easing curve applied (matching a `withTiming(1, { easing })` output);
 * everything derived FROM a progress is a plain (or piecewise) linear
 * interpolation of it, matching a Reanimated `interpolate(...)` call.
 */

export const EXPAND_DURATION_MS = 240;
export const HOLD_DURATION_MS = 160;
export const COLLAPSE_DURATION_MS = 260;
export const COLLAPSE_START_MS = EXPAND_DURATION_MS + HOLD_DURATION_MS;
export const COLLAPSE_END_MS = COLLAPSE_START_MS + COLLAPSE_DURATION_MS;

export const RIPPLE_DELAY_MS = 100;
export const RIPPLE_DURATION_MS = 420;
export const RING1_MAX_EXTRA = 110;
export const RING1_PEAK_AT = 0.25;
export const RING1_PEAK_OPACITY = 0.14;
export const RING2_MAX_EXTRA = 190;
export const RING2_PEAK_AT = 0.35;
export const RING2_PEAK_OPACITY = 0.08;

export const BURST_DELAY_MS = 620;
export const BURST_DURATION_MS = 320;
export const BURST_DOT_COUNT = 10;

/** The whole sequence's real-world length — the elapsed-clock duration and the moment the overlay fully unmounts. */
export const TOTAL_SEQUENCE_MS = BURST_DELAY_MS + BURST_DURATION_MS;

// Every function below this point (other than `maxCoverRadius` and
// `burstDotSpecs`, which only ever run on the JS thread at render time) is
// called from inside a `useDerivedValue` callback, i.e. as a worklet on the
// UI thread — each needs its own `'worklet'` directive, or Reanimated
// throws "Tried to synchronously call a Remote Function" at runtime (a
// Jest-only false negative: the test mocks never exercise the real
// worklet/UI-thread boundary, so this only surfaces live on device).

export function easeOutCubic(t: number): number {
  'worklet';
  const clamped = Math.min(1, Math.max(0, t));
  return 1 - (1 - clamped) ** 3;
}

export function easeInOutCubic(t: number): number {
  'worklet';
  const clamped = Math.min(1, Math.max(0, t));
  return clamped < 0.5 ? 4 * clamped ** 3 : 1 - (-2 * clamped + 2) ** 3 / 2;
}

export function easeOutQuad(t: number): number {
  'worklet';
  const clamped = Math.min(1, Math.max(0, t));
  return 1 - (1 - clamped) ** 2;
}

/**
 * The radius a circle centered at (originX, originY) needs to comfortably
 * cover every corner of a screenWidth x screenHeight field, with a small
 * margin so the edge is never visible mid-animation.
 */
export function maxCoverRadius({
  margin = 24,
  originX,
  originY,
  screenHeight,
  screenWidth,
}: {
  margin?: number;
  originX: number;
  originY: number;
  screenHeight: number;
  screenWidth: number;
}): number {
  const maxDistance = Math.max(
    Math.hypot(originX, originY),
    Math.hypot(screenWidth - originX, originY),
    Math.hypot(originX, screenHeight - originY),
    Math.hypot(screenWidth - originX, screenHeight - originY),
  );
  return maxDistance + margin;
}

/**
 * The navy field's radius at `elapsedMs` since the reveal started: expands
 * badgeR -> maxR (eased out), holds at maxR, then collapses back to badgeR
 * (eased in-out). Clamps to badgeR outside the active window so a stray
 * read before start or after the sequence ends is still a sane value.
 */
export function maskRadiusAtElapsed(elapsedMs: number, badgeR: number, maxR: number): number {
  'worklet';
  if (elapsedMs <= 0) {
    return badgeR;
  }
  if (elapsedMs < EXPAND_DURATION_MS) {
    return badgeR + (maxR - badgeR) * easeOutCubic(elapsedMs / EXPAND_DURATION_MS);
  }
  if (elapsedMs < COLLAPSE_START_MS) {
    return maxR;
  }
  if (elapsedMs < COLLAPSE_END_MS) {
    const t = (elapsedMs - COLLAPSE_START_MS) / COLLAPSE_DURATION_MS;
    return maxR - (maxR - badgeR) * easeInOutCubic(t);
  }
  return badgeR;
}

/** A ripple ring's own 0..1 progress at `elapsedMs`, already eased (quad-out) — 0 before its delay has elapsed, 1 once its own run has finished. */
export function rippleProgressAtElapsed(elapsedMs: number): number {
  'worklet';
  const local = elapsedMs - RIPPLE_DELAY_MS;
  if (local <= 0) {
    return 0;
  }
  return easeOutQuad(Math.min(1, local / RIPPLE_DURATION_MS));
}

/** Linear interpolation of an already-eased ripple progress into a radius. */
export function rippleRadiusFromProgress(progress: number, badgeR: number, maxExtra: number): number {
  'worklet';
  return badgeR + maxExtra * progress;
}

/** Piecewise-linear interpolation of an already-eased ripple progress into an opacity that rises to `peakOpacity` by `peakAt` then fades back to 0. */
export function rippleOpacityFromProgress(progress: number, peakAt: number, peakOpacity: number): number {
  'worklet';
  const clamped = Math.min(1, Math.max(0, progress));
  if (clamped <= peakAt) {
    return peakOpacity * (clamped / peakAt);
  }
  return peakOpacity * (1 - (clamped - peakAt) / (1 - peakAt));
}

export interface BurstDotSpec {
  angle: number;
  distance: number;
  radius: number;
}

/** Deterministic angle/distance/radius for each dot in the radial burst, alternating distance/radius so the ring doesn't read as one uniform circle. */
export function burstDotSpecs(count: number = BURST_DOT_COUNT): BurstDotSpec[] {
  return Array.from({ length: count }, (_, index) => ({
    angle: (index / count) * Math.PI * 2 - Math.PI / 6,
    distance: index % 2 === 0 ? 54 : 44,
    radius: index % 2 === 0 ? 3.5 : 2.5,
  }));
}

/** The burst's own 0..1 progress at `elapsedMs` since the WHOLE reveal started, already eased (out-cubic). */
export function burstProgressAtElapsed(elapsedMs: number): number {
  'worklet';
  const local = elapsedMs - BURST_DELAY_MS;
  if (local <= 0) {
    return 0;
  }
  return easeOutCubic(Math.min(1, local / BURST_DURATION_MS));
}

/** A dot's center offset from the badge origin at an already-eased burst progress — starts right at the badge edge, moves outward. */
export function burstDotPosition(spec: BurstDotSpec, badgeR: number, progress: number): { x: number; y: number } {
  'worklet';
  const distance = badgeR + spec.distance * progress;
  return { x: Math.cos(spec.angle) * distance, y: Math.sin(spec.angle) * distance };
}

/** Piecewise-linear fade-in-then-out, matching interpolate([0, 0.15, 0.75, 1], [0, 1, 1, 0]). */
export function burstDotOpacity(progress: number): number {
  'worklet';
  const clamped = Math.min(1, Math.max(0, progress));
  if (clamped < 0.15) {
    return clamped / 0.15;
  }
  if (clamped < 0.75) {
    return 1;
  }
  return 1 - (clamped - 0.75) / 0.25;
}

/** Piecewise-linear grow-then-shrink, matching interpolate([0, 0.3, 1], [0.5, radius, 0.5]). */
export function burstDotRadius(progress: number, maxRadius: number): number {
  'worklet';
  const clamped = Math.min(1, Math.max(0, progress));
  if (clamped < 0.3) {
    return 0.5 + (maxRadius - 0.5) * (clamped / 0.3);
  }
  return maxRadius - (maxRadius - 0.5) * ((clamped - 0.3) / 0.7);
}
