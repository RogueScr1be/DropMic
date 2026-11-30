import { describe, expect, it } from '@jest/globals';

import {
  FLASH_FADE_IN_MS,
  FLASH_FADE_OUT_MS,
  FLASH_HOLD_MS,
  FLASH_PEAK_OPACITY,
  FLASH_PRESS_SCALE_MIN,
  FLASH_TOTAL_MS,
  flashOpacityAt,
  flashPressScaleAt,
  flashPulseAt,
  RING_DRAW_MS,
  RING_FADE_MS,
  RING_GLOW_BLOOM_MS,
  RING_HOLD_MS,
  RING_TOTAL_MS,
  ringDrawEnd,
  ringGlowBoostAt,
  ringHalfPaths,
  ringOpacityAt,
} from './action-button-accents';

describe('ringHalfPaths', () => {
  it('both halves start at top-center and end at bottom-center', () => {
    const { leftPath, rightPath } = ringHalfPaths(200, 60, 14);
    expect(leftPath.startsWith('M 100 0')).toBe(true);
    expect(rightPath.startsWith('M 100 0')).toBe(true);
    expect(leftPath.endsWith('L 100 60')).toBe(true);
    expect(rightPath.endsWith('L 100 60')).toBe(true);
  });

  it('the right half sweeps clockwise (sweep-flag 1) and the left half counter-clockwise (sweep-flag 0)', () => {
    const { leftPath, rightPath } = ringHalfPaths(200, 60, 14);
    // Both arcs in each path share the same sweep-flag by construction (two 90° corners per half).
    expect(rightPath.match(/A 14 14 0 0 1/g)).toHaveLength(2);
    expect(leftPath.match(/A 14 14 0 0 0/g)).toHaveLength(2);
  });

  it('clamps the radius so it never exceeds half the width or height', () => {
    const { rightPath } = ringHalfPaths(30, 20, 999);
    expect(rightPath).toContain('A 10 10'); // clamped to height/2
  });

  it('handles a zero/negative size without throwing', () => {
    expect(() => ringHalfPaths(0, 0, 14)).not.toThrow();
    expect(() => ringHalfPaths(-5, -5, 14)).not.toThrow();
  });
});

describe('ringDrawEnd', () => {
  it('is 0 before the draw starts and 1 once the draw duration has elapsed', () => {
    expect(ringDrawEnd(0)).toBe(0);
    expect(ringDrawEnd(-10)).toBe(0);
    expect(ringDrawEnd(RING_DRAW_MS)).toBe(1);
    expect(ringDrawEnd(RING_DRAW_MS + 1000)).toBe(1);
  });

  it('is linear in between', () => {
    expect(ringDrawEnd(RING_DRAW_MS / 2)).toBeCloseTo(0.5);
  });
});

describe('ringOpacityAt', () => {
  const holdEnd = RING_DRAW_MS + RING_HOLD_MS;
  const fadeEnd = holdEnd + RING_FADE_MS;

  it('is fully opaque through the draw and hold phases', () => {
    expect(ringOpacityAt(0)).toBe(1);
    expect(ringOpacityAt(RING_DRAW_MS)).toBe(1);
    expect(ringOpacityAt(holdEnd)).toBe(1);
  });

  it('fades linearly to 0 across the fade window', () => {
    expect(ringOpacityAt(holdEnd + RING_FADE_MS / 2)).toBeCloseTo(0.5);
    expect(ringOpacityAt(fadeEnd)).toBe(0);
  });

  it('stays hidden through the pause', () => {
    expect(ringOpacityAt(fadeEnd + 500)).toBe(0);
    expect(ringOpacityAt(RING_TOTAL_MS)).toBe(0);
  });
});

describe('ringGlowBoostAt', () => {
  const holdEnd = RING_DRAW_MS + RING_HOLD_MS;
  const fadeEnd = holdEnd + RING_FADE_MS;

  it('is zero throughout the draw itself — the glow only blooms once the sweep has finished', () => {
    expect(ringGlowBoostAt(0)).toBe(0);
    expect(ringGlowBoostAt(RING_DRAW_MS / 2)).toBe(0);
    expect(ringGlowBoostAt(RING_DRAW_MS)).toBe(0);
  });

  it('blooms linearly from 0 to 1 right as the draw completes', () => {
    expect(ringGlowBoostAt(RING_DRAW_MS + RING_GLOW_BLOOM_MS / 2)).toBeCloseTo(0.5);
    expect(ringGlowBoostAt(RING_DRAW_MS + RING_GLOW_BLOOM_MS)).toBe(1);
  });

  it('holds at full bloom through the rest of the hold phase', () => {
    expect(ringGlowBoostAt(holdEnd)).toBe(1);
  });

  it('recedes in step with the fade, reaching zero exactly when the ring itself fades out', () => {
    expect(ringGlowBoostAt(holdEnd + RING_FADE_MS / 2)).toBeCloseTo(0.5);
    expect(ringGlowBoostAt(fadeEnd)).toBe(0);
  });

  it('stays at zero through the pause', () => {
    expect(ringGlowBoostAt(fadeEnd + 500)).toBe(0);
  });
});

describe('flashPulseAt', () => {
  const holdEnd = FLASH_FADE_IN_MS + FLASH_HOLD_MS;
  const fadeOutEnd = holdEnd + FLASH_FADE_OUT_MS;

  it('is at rest before the loop starts', () => {
    expect(flashPulseAt(0)).toBe(0);
    expect(flashPulseAt(-10)).toBe(0);
  });

  it('rises linearly, then holds at its peak', () => {
    expect(flashPulseAt(FLASH_FADE_IN_MS / 2)).toBeCloseTo(0.5);
    expect(flashPulseAt(FLASH_FADE_IN_MS)).toBe(1);
    expect(flashPulseAt(holdEnd)).toBe(1);
  });

  it('eases back out linearly to rest', () => {
    expect(flashPulseAt(holdEnd + FLASH_FADE_OUT_MS / 2)).toBeCloseTo(0.5);
    expect(flashPulseAt(fadeOutEnd)).toBe(0);
  });

  it('stays at rest through the (long, infrequent) pause', () => {
    expect(flashPulseAt(fadeOutEnd + 500)).toBe(0);
    expect(flashPulseAt(FLASH_TOTAL_MS)).toBe(0);
  });
});

describe('flashOpacityAt', () => {
  it('never exceeds the capped peak opacity — a soft brightening, not a solid-white strobe', () => {
    const holdEnd = FLASH_FADE_IN_MS + FLASH_HOLD_MS;
    expect(flashOpacityAt(holdEnd)).toBeCloseTo(FLASH_PEAK_OPACITY);
    expect(flashOpacityAt(holdEnd)).toBeLessThan(1);
  });

  it('is transparent at rest', () => {
    expect(flashOpacityAt(0)).toBe(0);
  });
});

describe('flashPressScaleAt', () => {
  it('depresses to its minimum exactly when the pulse peaks, and rests at 1 otherwise', () => {
    const holdEnd = FLASH_FADE_IN_MS + FLASH_HOLD_MS;
    expect(flashPressScaleAt(0)).toBe(1);
    expect(flashPressScaleAt(holdEnd)).toBeCloseTo(FLASH_PRESS_SCALE_MIN);
    expect(flashPressScaleAt(holdEnd)).toBeLessThan(1);
  });
});

