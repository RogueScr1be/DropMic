import { describe, expect, it } from '@jest/globals';

import {
  DRAWER_CONTENT_FADE_FRACTION,
  DRAWER_EXPAND_DURATION_MS,
  drawerContentHideTiming,
  drawerContentRevealTiming,
} from './drawer-expand';

describe('drawerContentRevealTiming', () => {
  it('delays by the fade fraction of the total duration', () => {
    expect(drawerContentRevealTiming(1000)).toEqual({ delayMs: 350, durationMs: 650 });
  });

  it('delay + duration always sum back to the total, for any duration', () => {
    for (const total of [0, 1, 100, 1100, 2000, 3333]) {
      const { delayMs, durationMs } = drawerContentRevealTiming(total);
      expect(delayMs + durationMs).toBe(total);
    }
  });

  it('never returns a negative duration even for a very short total', () => {
    const { durationMs } = drawerContentRevealTiming(1);
    expect(durationMs).toBeGreaterThanOrEqual(0);
  });

  it('matches this app\'s real drawer duration', () => {
    const { delayMs, durationMs } = drawerContentRevealTiming(DRAWER_EXPAND_DURATION_MS);
    expect(delayMs).toBe(Math.round(DRAWER_EXPAND_DURATION_MS * DRAWER_CONTENT_FADE_FRACTION));
    expect(delayMs + durationMs).toBe(DRAWER_EXPAND_DURATION_MS);
  });
});

describe('drawerContentHideTiming', () => {
  it('is the leading fade fraction of the total duration', () => {
    expect(drawerContentHideTiming(1000)).toEqual({ durationMs: 350 });
  });

  it('finishes well before the box itself finishes shrinking, for the real drawer duration', () => {
    const { durationMs } = drawerContentHideTiming(DRAWER_EXPAND_DURATION_MS);
    expect(durationMs).toBeLessThan(DRAWER_EXPAND_DURATION_MS);
    expect(durationMs).toBeGreaterThan(0);
  });
});
