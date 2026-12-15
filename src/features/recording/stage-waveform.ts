export const STAGE_WAVEFORM_BAR_COUNT = 32;
export const STAGE_WAVEFORM_FLOOR_HEIGHT = 6;
export const STAGE_WAVEFORM_MAX_HEIGHT = 76;
export const STAGE_WAVEFORM_PEAK_LEVEL = 0.75;

// Default PARAMETER VALUES that reference a module-level constant (e.g.
// `count: number = STAGE_WAVEFORM_BAR_COUNT`) are not reliably captured by
// Reanimated's worklet closure when the function runs on the UI thread —
// confirmed live: "Property 'STAGE_WAVEFORM_FLOOR_HEIGHT' doesn't exist"
// the moment waveformBarHeight below was called (with its default args) from
// inside an actual UI-thread worklet, reliably crashing Stage Mode the
// instant a recording starts. A plain body-level reference to the same
// constant (see isPeakLevel) works fine — it's specifically the
// default-parameter-value expression that breaks. Every default here is
// resolved inside the body instead, via `??`, never in the signature.
export function emptyWaveformLevels(count?: number): number[] {
  'worklet';
  const resolvedCount = count ?? STAGE_WAVEFORM_BAR_COUNT;
  return Array.from({ length: resolvedCount }, () => 0);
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
  const resolvedFloor = floor ?? STAGE_WAVEFORM_FLOOR_HEIGHT;
  const resolvedMax = max ?? STAGE_WAVEFORM_MAX_HEIGHT;
  const clamped = Math.min(1, Math.max(0, level));
  return resolvedFloor + clamped * (resolvedMax - resolvedFloor);
}

export function isPeakLevel(level: number): boolean {
  'worklet';
  return level > STAGE_WAVEFORM_PEAK_LEVEL;
}
