import { describe, expect, it } from '@jest/globals';

import {
  BURST_DELAY_MS,
  BURST_DOT_COUNT,
  BURST_DURATION_MS,
  COLLAPSE_END_MS,
  COLLAPSE_START_MS,
  EXPAND_DURATION_MS,
  RING1_PEAK_AT,
  RING1_PEAK_OPACITY,
  RIPPLE_DELAY_MS,
  RIPPLE_DURATION_MS,
  TOTAL_SEQUENCE_MS,
  burstDotOpacity,
  burstDotPosition,
  burstDotRadius,
  burstDotSpecs,
  burstProgressAtElapsed,
  easeInOutCubic,
  easeOutCubic,
  easeOutQuad,
  maskRadiusAtElapsed,
  maxCoverRadius,
  rippleOpacityFromProgress,
  rippleProgressAtElapsed,
  rippleRadiusFromProgress,
} from './completion-reveal';

describe('easing curves', () => {
  it.each([
    ['easeOutCubic', easeOutCubic],
    ['easeInOutCubic', easeInOutCubic],
    ['easeOutQuad', easeOutQuad],
  ])('%s starts at 0, ends at 1, and clamps outside [0,1]', (_name, fn) => {
    expect(fn(0)).toBeCloseTo(0);
    expect(fn(1)).toBeCloseTo(1);
    expect(fn(-1)).toBeCloseTo(fn(0));
    expect(fn(2)).toBeCloseTo(fn(1));
  });

  it.each([
    ['easeOutCubic', easeOutCubic],
    ['easeInOutCubic', easeInOutCubic],
    ['easeOutQuad', easeOutQuad],
  ])('%s is monotonically non-decreasing', (_name, fn) => {
    let previous = fn(0);
    for (let t = 0.05; t <= 1; t += 0.05) {
      const value = fn(t);
      expect(value).toBeGreaterThanOrEqual(previous - 1e-9);
      previous = value;
    }
  });
});

describe('maxCoverRadius', () => {
  it('covers a badge centered in a square screen', () => {
    const radius = maxCoverRadius({ originX: 150, originY: 150, screenHeight: 300, screenWidth: 300 });
    expect(radius).toBeCloseTo(Math.hypot(150, 150) + 24);
  });

  it('is larger for a badge near a corner than one already centered', () => {
    const nearCorner = maxCoverRadius({ originX: 20, originY: 20, screenHeight: 800, screenWidth: 400 });
    const centered = maxCoverRadius({ originX: 200, originY: 400, screenHeight: 800, screenWidth: 400 });
    expect(nearCorner).toBeGreaterThan(centered);
  });

  it('always comfortably exceeds the exact farthest-corner distance', () => {
    const radius = maxCoverRadius({ originX: 50, originY: 50, screenHeight: 844, screenWidth: 390 });
    const cornerDistance = Math.hypot(390 - 50, 844 - 50);
    expect(radius).toBeGreaterThan(cornerDistance);
  });
});

describe('maskRadiusAtElapsed', () => {
  const badgeR = 41;
  const maxR = 900;

  it('is exactly badgeR before and at the very start', () => {
    expect(maskRadiusAtElapsed(-10, badgeR, maxR)).toBe(badgeR);
    expect(maskRadiusAtElapsed(0, badgeR, maxR)).toBe(badgeR);
  });

  it('grows monotonically during the expand phase, reaching maxR exactly at its end', () => {
    const quarter = maskRadiusAtElapsed(EXPAND_DURATION_MS * 0.25, badgeR, maxR);
    const half = maskRadiusAtElapsed(EXPAND_DURATION_MS * 0.5, badgeR, maxR);
    const end = maskRadiusAtElapsed(EXPAND_DURATION_MS, badgeR, maxR);
    expect(quarter).toBeGreaterThan(badgeR);
    expect(half).toBeGreaterThan(quarter);
    expect(end).toBeCloseTo(maxR);
  });

  it('holds at maxR for the whole hold window', () => {
    expect(maskRadiusAtElapsed(EXPAND_DURATION_MS + 1, badgeR, maxR)).toBeCloseTo(maxR);
    expect(maskRadiusAtElapsed(COLLAPSE_START_MS - 1, badgeR, maxR)).toBeCloseTo(maxR);
  });

  it('shrinks monotonically during the collapse phase, landing exactly on badgeR at its end', () => {
    const start = maskRadiusAtElapsed(COLLAPSE_START_MS, badgeR, maxR);
    const mid = maskRadiusAtElapsed((COLLAPSE_START_MS + COLLAPSE_END_MS) / 2, badgeR, maxR);
    const end = maskRadiusAtElapsed(COLLAPSE_END_MS, badgeR, maxR);
    expect(start).toBeCloseTo(maxR);
    expect(mid).toBeLessThan(start);
    expect(end).toBeCloseTo(badgeR);
  });

  it('stays at badgeR after the sequence has fully finished', () => {
    expect(maskRadiusAtElapsed(COLLAPSE_END_MS + 1000, badgeR, maxR)).toBe(badgeR);
  });
});

describe('ripple progress/radius/opacity', () => {
  it('is 0 before and exactly at its own delay', () => {
    expect(rippleProgressAtElapsed(0)).toBe(0);
    expect(rippleProgressAtElapsed(RIPPLE_DELAY_MS)).toBe(0);
  });

  it('reaches 1 once its own run has finished, and stays there', () => {
    expect(rippleProgressAtElapsed(RIPPLE_DELAY_MS + RIPPLE_DURATION_MS)).toBeCloseTo(1);
    expect(rippleProgressAtElapsed(RIPPLE_DELAY_MS + RIPPLE_DURATION_MS + 500)).toBeCloseTo(1);
  });

  it('radius grows from badgeR toward badgeR + maxExtra as progress rises', () => {
    expect(rippleRadiusFromProgress(0, 41, 110)).toBe(41);
    expect(rippleRadiusFromProgress(1, 41, 110)).toBe(151);
    expect(rippleRadiusFromProgress(0.5, 41, 110)).toBe(96);
  });

  it('opacity rises to the peak by peakAt, then fades back to 0 by progress=1', () => {
    expect(rippleOpacityFromProgress(0, RING1_PEAK_AT, RING1_PEAK_OPACITY)).toBeCloseTo(0);
    expect(rippleOpacityFromProgress(RING1_PEAK_AT, RING1_PEAK_OPACITY, RING1_PEAK_OPACITY)).toBeGreaterThan(0);
    expect(rippleOpacityFromProgress(RING1_PEAK_AT, RING1_PEAK_AT, RING1_PEAK_OPACITY)).toBeCloseTo(RING1_PEAK_OPACITY);
    expect(rippleOpacityFromProgress(1, RING1_PEAK_AT, RING1_PEAK_OPACITY)).toBeCloseTo(0);
  });
});

describe('burstDotSpecs', () => {
  it('returns the requested number of dots, evenly spaced in angle', () => {
    const specs = burstDotSpecs(BURST_DOT_COUNT);
    expect(specs).toHaveLength(BURST_DOT_COUNT);
    const angleStep = specs[1].angle - specs[0].angle;
    for (let i = 1; i < specs.length; i += 1) {
      expect(specs[i].angle - specs[i - 1].angle).toBeCloseTo(angleStep);
    }
  });

  it('alternates distance and radius between two sizes', () => {
    const specs = burstDotSpecs(4);
    expect(specs[0].distance).toBe(specs[2].distance);
    expect(specs[1].distance).toBe(specs[3].distance);
    expect(specs[0].distance).not.toBe(specs[1].distance);
  });
});

describe('burst progress/position/opacity/radius', () => {
  it('is 0 before and exactly at its own delay', () => {
    expect(burstProgressAtElapsed(0)).toBe(0);
    expect(burstProgressAtElapsed(BURST_DELAY_MS)).toBe(0);
  });

  it('reaches 1 once its own run has finished', () => {
    expect(burstProgressAtElapsed(BURST_DELAY_MS + BURST_DURATION_MS)).toBeCloseTo(1);
  });

  it('positions a dot exactly at the badge edge at progress 0, farther out as progress rises', () => {
    const spec = { angle: 0, distance: 54, radius: 3.5 };
    const atStart = burstDotPosition(spec, 41, 0);
    const atEnd = burstDotPosition(spec, 41, 1);
    expect(atStart.x).toBeCloseTo(41);
    expect(atEnd.x).toBeCloseTo(41 + 54);
  });

  it('opacity fades in quickly, holds, then fades out by the end', () => {
    expect(burstDotOpacity(0)).toBe(0);
    expect(burstDotOpacity(0.15)).toBeCloseTo(1);
    expect(burstDotOpacity(0.5)).toBe(1);
    expect(burstDotOpacity(1)).toBeCloseTo(0);
  });

  it('radius grows to its own max then shrinks back down by the end', () => {
    const maxRadius = 3.5;
    expect(burstDotRadius(0, maxRadius)).toBeCloseTo(0.5);
    expect(burstDotRadius(0.3, maxRadius)).toBeCloseTo(maxRadius);
    expect(burstDotRadius(1, maxRadius)).toBeCloseTo(0.5);
  });
});

describe('TOTAL_SEQUENCE_MS', () => {
  it('matches the burst finishing', () => {
    expect(TOTAL_SEQUENCE_MS).toBe(BURST_DELAY_MS + BURST_DURATION_MS);
  });
});
