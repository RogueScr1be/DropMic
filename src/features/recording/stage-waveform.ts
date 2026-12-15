export const STAGE_WAVEFORM_BAR_COUNT = 32;
export const STAGE_WAVEFORM_FLOOR_HEIGHT = 6;
export const STAGE_WAVEFORM_MAX_HEIGHT = 76;
export const STAGE_WAVEFORM_PEAK_LEVEL = 0.75;

// Worklets run on the UI thread, where Reanimated does not reliably capture
// module-level constants used as default parameter values (it threw "Property
// 'STAGE_WAVEFORM_FLOOR_HEIGHT' doesn't exist" on device). Resolve every
// default inside the function body, from literals, instead.
export function emptyWaveformLevels(count?: number): number[] {
  'worklet';
  return Array.from({ length: count ?? 32 }, () => 0);
}

/** Drops the oldest level and appends the newest, keeping the buffer length fixed. Returns a new array. */
export function pushWaveformLevel(levels: number[], level: number): number[] {
  'worklet';
  const clamped = Math.min(1, Math.max(0, Number.isFinite(level) ? level : 0));
  return [...levels.slice(1), clamped];
}

/** Bar height for a normalized 0–1 level: a quiet floor for silence, scaling up to the max for full-scale speech. */
export function waveformBarHeight(level: number, floor?: number, max?: number): number {
  'worklet';
  const low = floor ?? 6;
  const high = max ?? 76;
  const clamped = Math.min(1, Math.max(0, level));
  return low + clamped * (high - low);
}

export function isPeakLevel(level: number): boolean {
  'worklet';
  return level > 0.75;
}
