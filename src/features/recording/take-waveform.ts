export const TAKE_WAVEFORM_BAR_COUNT = 36;
const NEUTRAL_BAR_LEVEL = 0.18;

/** Averages a take's recorded metering levels (0–1) into a fixed number of evenly sized buckets. Empty input yields no bars. */
export function downsampleLevels(levels: readonly number[], buckets: number = TAKE_WAVEFORM_BAR_COUNT): number[] {
  if (levels.length === 0 || buckets <= 0) {
    return [];
  }
  return Array.from({ length: buckets }, (_, bucket) => {
    const start = Math.floor((bucket * levels.length) / buckets);
    const end = Math.max(start + 1, Math.floor(((bucket + 1) * levels.length) / buckets));
    const slice = levels.slice(start, Math.min(end, levels.length));
    const total = slice.reduce((sum, level) => sum + Math.min(1, Math.max(0, level)), 0);
    return total / slice.length;
  });
}

/** Flat, honest bars for a take whose levels were not captured (e.g. a saved take resumed after a relaunch) — never an invented voice shape. */
export function neutralBars(buckets: number = TAKE_WAVEFORM_BAR_COUNT): number[] {
  return Array.from({ length: buckets }, () => NEUTRAL_BAR_LEVEL);
}

/** How many bars (from the left) count as already played. */
export function playedBarCount(positionSeconds: number, durationSeconds: number, buckets: number = TAKE_WAVEFORM_BAR_COUNT): number {
  if (!(durationSeconds > 0) || !(positionSeconds > 0)) {
    return 0;
  }
  return Math.min(buckets, Math.floor((positionSeconds / durationSeconds) * buckets));
}

/** A 0–1 drag fraction across the full track, resolved to a clamped seconds value. */
export function secondsForFraction(fraction: number, durationSeconds: number): number {
  if (!(durationSeconds > 0)) {
    return 0;
  }
  const clampedFraction = Math.min(1, Math.max(0, Number.isFinite(fraction) ? fraction : 0));
  return clampedFraction * durationSeconds;
}

/** m:ss, tabular and never negative or NaN. */
export function formatPlaybackTime(seconds: number): string {
  const whole = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}
