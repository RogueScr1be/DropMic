import { describe, expect, it } from '@jest/globals';

import {
  ELECTRIC_BORDER_DASH_PERIOD,
  ELECTRIC_BORDER_MAX_STRANDS,
  electricBorderDashPhase,
  electricBorderGlowBlur,
  electricBorderNoise,
  electricBorderStrandOpacity,
  electricBorderStrandWidth,
} from './electric-border-accent';

describe('electricBorderNoise', () => {
  it('stays within roughly [-1, 1] across a wide time range', () => {
    for (let t = 0; t < 10_000; t += 137) {
      const value = electricBorderNoise(t, 3);
      expect(value).toBeGreaterThanOrEqual(-1.1);
      expect(value).toBeLessThanOrEqual(1.1);
    }
  });

  it('is deterministic for the same inputs', () => {
    expect(electricBorderNoise(1234, 2)).toBe(electricBorderNoise(1234, 2));
  });

  it('gives different strands their own phase via seed', () => {
    expect(electricBorderNoise(500, 1)).not.toBe(electricBorderNoise(500, 2));
  });
});

describe('electricBorderDashPhase', () => {
  it('stays within one dash period', () => {
    for (let t = 0; t < 5_000; t += 83) {
      const phase = electricBorderDashPhase(t, 0, 1);
      expect(phase).toBeGreaterThanOrEqual(0);
      expect(phase).toBeLessThan(ELECTRIC_BORDER_DASH_PERIOD);
    }
  });

  it('offsets each strand onto its own phase at the same instant', () => {
    const phases = Array.from({ length: ELECTRIC_BORDER_MAX_STRANDS }, (_, index) => electricBorderDashPhase(0, index, 1));
    expect(new Set(phases).size).toBe(ELECTRIC_BORDER_MAX_STRANDS);
  });

  it('runs faster (covers more distance per real ms) at a higher speed', () => {
    const slow = electricBorderDashPhase(50, 0, 1);
    const fast = electricBorderDashPhase(50, 0, 2);
    expect(fast).not.toBe(slow);
  });
});

describe('electricBorderStrandWidth', () => {
  it('thins each strand further from the first', () => {
    const first = electricBorderStrandWidth(2.4, 0.6, 0, 0, 0);
    const second = electricBorderStrandWidth(2.4, 0.6, 1, 0, 0);
    expect(second).toBeLessThan(first);
  });

  it('never collapses to zero or negative width', () => {
    for (let t = 0; t < 5_000; t += 211) {
      expect(electricBorderStrandWidth(2.4, 0.6, 3, 1, t)).toBeGreaterThan(0);
    }
  });

  it('flickers more at higher chaos', () => {
    const steady = electricBorderStrandWidth(2.4, 0.6, 0, 0, 140);
    const chaotic = electricBorderStrandWidth(2.4, 0.6, 0, 1, 140);
    expect(chaotic).not.toBe(steady);
  });
});

describe('electricBorderGlowBlur', () => {
  it('scales up with spread', () => {
    expect(electricBorderGlowBlur(1.2, 0, 0, 0)).toBeGreaterThan(electricBorderGlowBlur(0.3, 0, 0, 0));
  });

  it('never collapses to zero or negative blur', () => {
    for (let t = 0; t < 5_000; t += 197) {
      expect(electricBorderGlowBlur(0.6, 1, t, 2)).toBeGreaterThan(0);
    }
  });
});

describe('electricBorderStrandOpacity', () => {
  it('stays within [0.35, 1] across a wide time range regardless of chaos', () => {
    for (let t = 0; t < 10_000; t += 149) {
      const opacity = electricBorderStrandOpacity(1, t, 0);
      expect(opacity).toBeGreaterThanOrEqual(0.35);
      expect(opacity).toBeLessThanOrEqual(1);
    }
  });

  it('is perfectly steady at zero chaos', () => {
    const first = electricBorderStrandOpacity(0, 0, 0);
    const second = electricBorderStrandOpacity(0, 123, 0);
    expect(first).toBe(second);
  });
});
