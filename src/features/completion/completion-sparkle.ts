/**
 * Pure geometry/timing for CompletionMark's periodic celebratory sparkle
 * pulse — a small burst of colored dots radiating outward from the
 * checkmark, settling, then repeating on a loop (matching a reference
 * video's "order confirmed" checkmark, re-themed into this app's own
 * palette rather than its original colors). Kept classic-Animated-free so
 * the actual geometry is directly unit-testable, the same split this
 * app's other animated components use for their own math.
 */

/** How many dots radiate out per burst. */
export const SPARKLE_COUNT = 6;
/** One burst's own travel-and-fade duration. */
export const SPARKLE_BURST_MS = 520;
/** Quiet gap between bursts — infrequent and calm, not a constant distraction. */
export const SPARKLE_PAUSE_MS = 2300;
/** Total time from one burst's start to the next. */
export const SPARKLE_CYCLE_MS = SPARKLE_BURST_MS + SPARKLE_PAUSE_MS;
/** How far outward (px) each dot travels at the peak of its burst. */
export const SPARKLE_TRAVEL_DISTANCE = 34;

/** The angle (radians) dot `index` of `count` travels outward along — evenly spaced around the full circle. */
export function sparkleAngleForIndex(index: number, count: number = SPARKLE_COUNT): number {
  return (index / count) * Math.PI * 2;
}

/** The (x, y) offset a dot travelling along `angleRad` reaches at the peak of its burst. */
export function sparkleDotOffset(angleRad: number, distance: number = SPARKLE_TRAVEL_DISTANCE): { x: number; y: number } {
  return { x: Math.cos(angleRad) * distance, y: Math.sin(angleRad) * distance };
}

/**
 * Declarative opacity keyframes for one burst, for use directly as an
 * `Animated.Value.interpolate` config: a quick fade in, a brief hold at
 * full visibility, then a fade back out — never reaching a hard cut at
 * either end.
 */
export const SPARKLE_OPACITY_INPUT_RANGE: number[] = [0, 0.15, 0.6, 1];
export const SPARKLE_OPACITY_OUTPUT_RANGE: number[] = [0, 1, 1, 0];
