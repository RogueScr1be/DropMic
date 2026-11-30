import { describe, expect, it } from '@jest/globals';

import {
  FLOW_PULSE_ACTIVE_MS,
  FLOW_PULSE_CYCLE_MS,
  FLOW_PULSE_FADE_MS,
  FLOW_PULSE_FLASH_MS,
  FLOW_PULSE_PAUSE_MS,
  FLOW_PULSE_PEAK_SCALE,
  FLOW_PULSE_RESTING_SCALE,
} from './flow-pulse';

describe('flow-pulse constants', () => {
  it('the flash, fade and pause add up to exactly one cycle', () => {
    expect(FLOW_PULSE_FLASH_MS + FLOW_PULSE_FADE_MS + FLOW_PULSE_PAUSE_MS).toBe(FLOW_PULSE_CYCLE_MS);
    expect(FLOW_PULSE_ACTIVE_MS).toBe(FLOW_PULSE_FLASH_MS + FLOW_PULSE_FADE_MS);
  });

  it('leaves a real pause between cycles (the pulse is occasional, not constant)', () => {
    expect(FLOW_PULSE_PAUSE_MS).toBeGreaterThan(0);
  });

  it('the peak scale is only a subtle lift above resting', () => {
    expect(FLOW_PULSE_PEAK_SCALE).toBeGreaterThan(FLOW_PULSE_RESTING_SCALE);
    expect(FLOW_PULSE_PEAK_SCALE).toBeLessThan(1.15);
  });
});
