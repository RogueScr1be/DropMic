import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from '@jest/globals';

import {
  STAGE_WAVEFORM_BAR_COUNT,
  STAGE_WAVEFORM_FLOOR_HEIGHT,
  STAGE_WAVEFORM_MAX_HEIGHT,
  emptyWaveformLevels,
  isPeakLevel,
  pushWaveformLevel,
  waveformBarHeight,
} from './stage-waveform';

describe('stage waveform', () => {
  it('starts as a full row of silent levels', () => {
    const levels = emptyWaveformLevels();
    expect(levels).toHaveLength(STAGE_WAVEFORM_BAR_COUNT);
    expect(levels.every((level) => level === 0)).toBe(true);
  });

  it('shifts the oldest level out and appends the newest without growing', () => {
    const next = pushWaveformLevel([0.1, 0.2, 0.3], 0.9);
    expect(next).toEqual([0.2, 0.3, 0.9]);
  });

  it('clamps and sanitizes incoming levels', () => {
    expect(pushWaveformLevel([0, 0], 4)).toEqual([0, 1]);
    expect(pushWaveformLevel([0, 0], -2)).toEqual([0, 0]);
    expect(pushWaveformLevel([0, 0], Number.NaN)).toEqual([0, 0]);
  });

  it('maps silence to the floor and full scale to the max height', () => {
    expect(waveformBarHeight(0)).toBe(STAGE_WAVEFORM_FLOOR_HEIGHT);
    expect(waveformBarHeight(1)).toBe(STAGE_WAVEFORM_MAX_HEIGHT);
    expect(waveformBarHeight(0.5)).toBeGreaterThan(STAGE_WAVEFORM_FLOOR_HEIGHT);
    expect(waveformBarHeight(0.5)).toBeLessThan(STAGE_WAVEFORM_MAX_HEIGHT);
  });

  it('flags only loud peaks for the live accent color', () => {
    expect(isPeakLevel(0.75)).toBe(false);
    expect(isPeakLevel(0.76)).toBe(true);
  });

  it('never uses default parameter values in worklet functions (module constants are not reliably captured on the UI thread)', () => {
    const source = readFileSync(join(__dirname, 'stage-waveform.ts'), 'utf8');
    const signatures = source.match(/export function \w+\(([^)]*)\)[^{]*\{\s*'worklet'/g) ?? [];
    expect(signatures.length).toBeGreaterThanOrEqual(4);
    for (const signature of signatures) {
      expect(signature).not.toMatch(/=\s*[A-Z_]{3,}/);
    }
  });
});
