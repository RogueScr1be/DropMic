/**
 * Pure geometry/timing for ElectricBorder's jittery multi-strand glow — an
 * RN-native reinterpretation of a web "electric border" effect (true SVG
 * turbulence/displacement filters aren't available in this app's Skia
 * renderer). Kept Skia- and Reanimated-free so the actual math is directly
 * unit-testable, the same split action-button-accents.ts uses for
 * ActionButton's own accents: the component file just wires these into
 * `useDerivedValue` callbacks.
 */

/** This app renders at most this many overlapping strands — ElectricBorder's own `strands` prop is clamped to it so a fixed number of Reanimated hooks can be called unconditionally (never inside a loop). */
export const ELECTRIC_BORDER_MAX_STRANDS = 4;

/** One full loop of the dash-travel animation, before `speed` scales it. */
export const ELECTRIC_BORDER_BASE_LOOP_MS = 900;
export const ELECTRIC_BORDER_DASH_LENGTH = 16;
export const ELECTRIC_BORDER_DASH_GAP = 12;
export const ELECTRIC_BORDER_DASH_PERIOD = ELECTRIC_BORDER_DASH_LENGTH + ELECTRIC_BORDER_DASH_GAP;

/**
 * A cheap, deterministic stand-in for turbulence: a sum of a few sines at
 * non-integer-ratio frequencies so it never repeats on an obviously short
 * cycle — the same idea as SolariBoard's own `tileJitter`. Bounded to
 * roughly [-1, 1]. `seed` offsets each strand onto its own phase so
 * overlapping strands don't flicker in lockstep.
 */
export function electricBorderNoise(tMs: number, seed: number): number {
  'worklet';
  const a = Math.sin((tMs / 280) + seed * 1.7);
  const b = Math.sin((tMs / 170) + seed * 3.1) * 0.6;
  const c = Math.sin((tMs / 95) + seed * 5.3) * 0.35;
  return (a + b + c) / 1.95;
}

/** How far a dash pattern has travelled along the border's perimeter at elapsed time `tMs`, for strand `strandIndex` — each strand offset by its own fraction of the loop so they visibly travel independently rather than as one thick dash. */
export function electricBorderDashPhase(tMs: number, strandIndex: number, speed: number): number {
  'worklet';
  const period = ELECTRIC_BORDER_BASE_LOOP_MS / Math.max(0.1, speed);
  const strandOffset = (strandIndex * period) / ELECTRIC_BORDER_MAX_STRANDS;
  const elapsed = (tMs + strandOffset) % period;
  return (elapsed / period) * ELECTRIC_BORDER_DASH_PERIOD;
}

/** A strand's stroke width: thinner for each strand further from the first, widened by `spread`, and flickering by up to 25% at full `chaos`. */
export function electricBorderStrandWidth(thickness: number, spread: number, strandIndex: number, chaos: number, tMs: number): number {
  'worklet';
  const base = Math.max(0.5, thickness) * (1 - strandIndex * 0.18);
  const clampedChaos = Math.max(0, Math.min(1, chaos));
  const flicker = 1 + electricBorderNoise(tMs, strandIndex + 1) * 0.25 * clampedChaos;
  return Math.max(0.5, base * flicker * (1 + Math.max(0, spread) * 0.15));
}

/** A strand's glow blur radius: scales with `spread`, flickering by up to 30% at full `chaos`. */
export function electricBorderGlowBlur(spread: number, chaos: number, tMs: number, strandIndex: number): number {
  'worklet';
  const clampedChaos = Math.max(0, Math.min(1, chaos));
  const flicker = 1 + electricBorderNoise(tMs, strandIndex + 11) * 0.3 * clampedChaos;
  return Math.max(0.5, Math.max(0.1, spread) * 6 * flicker);
}

/** A strand's opacity: mostly steady, dimming slightly on the same noise at full `chaos`. */
export function electricBorderStrandOpacity(chaos: number, tMs: number, strandIndex: number): number {
  'worklet';
  const clampedChaos = Math.max(0, Math.min(1, chaos));
  const flicker = electricBorderNoise(tMs, strandIndex + 21);
  return Math.max(0.35, Math.min(1, 0.75 + flicker * 0.25 * clampedChaos));
}
