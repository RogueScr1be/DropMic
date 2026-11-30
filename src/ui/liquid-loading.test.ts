import { describe, expect, it } from '@jest/globals';

import {
  DRAIN_DURATION_MS,
  PENDING_FILL_START,
  PENDING_RISE_DURATION_MS,
  PENDING_RISE_TARGET,
  READY_SURGE_DURATION_MS,
  READY_SURGE_TARGET,
  WAVE_MAX_AMPLITUDE,
  drainFillAtElapsed,
  pendingFillAtElapsed,
  readySurgeFillAtElapsed,
  teardropSpecs,
  teardropYAtElapsed,
  waveSurfaceOffset,
} from './liquid-loading';

describe('pendingFillAtElapsed', () => {
  it('starts at PENDING_FILL_START and rises monotonically toward PENDING_RISE_TARGET', () => {
    expect(pendingFillAtElapsed(0)).toBeCloseTo(PENDING_FILL_START);
    let previous = PENDING_FILL_START;
    for (let t = 200; t <= PENDING_RISE_DURATION_MS; t += 200) {
      const fill = pendingFillAtElapsed(t);
      expect(fill).toBeGreaterThanOrEqual(previous);
      previous = fill;
    }
  });

  it('never reaches or exceeds PENDING_RISE_TARGET before the duration elapses — always a lie short of "done"', () => {
    expect(pendingFillAtElapsed(PENDING_RISE_DURATION_MS - 1)).toBeLessThan(PENDING_RISE_TARGET);
  });

  it('holds exactly at PENDING_RISE_TARGET once the duration has fully elapsed, however long after', () => {
    expect(pendingFillAtElapsed(PENDING_RISE_DURATION_MS)).toBeCloseTo(PENDING_RISE_TARGET);
    expect(pendingFillAtElapsed(PENDING_RISE_DURATION_MS * 10)).toBeCloseTo(PENDING_RISE_TARGET);
  });

  it('never returns a value above 1, for any elapsed time', () => {
    for (const t of [0, 1, PENDING_RISE_DURATION_MS, PENDING_RISE_DURATION_MS * 100]) {
      expect(pendingFillAtElapsed(t)).toBeLessThanOrEqual(1);
    }
  });
});

describe('readySurgeFillAtElapsed', () => {
  const fromFill = 0.6;

  it('starts exactly at fromFill and ends at READY_SURGE_TARGET', () => {
    expect(readySurgeFillAtElapsed(0, fromFill)).toBeCloseTo(fromFill);
    expect(readySurgeFillAtElapsed(READY_SURGE_DURATION_MS, fromFill)).toBeCloseTo(READY_SURGE_TARGET);
  });

  it('rises monotonically across the surge window', () => {
    let previous = fromFill;
    for (let t = 20; t <= READY_SURGE_DURATION_MS; t += 20) {
      const fill = readySurgeFillAtElapsed(t, fromFill);
      expect(fill).toBeGreaterThanOrEqual(previous);
      previous = fill;
    }
  });

  it('holds at READY_SURGE_TARGET after the surge window finishes, however long after', () => {
    expect(readySurgeFillAtElapsed(READY_SURGE_DURATION_MS * 5, fromFill)).toBeCloseTo(READY_SURGE_TARGET);
  });

  it('surges correctly from an already-high pending level, not just a low one', () => {
    const highFromFill = PENDING_RISE_TARGET;
    expect(readySurgeFillAtElapsed(0, highFromFill)).toBeCloseTo(highFromFill);
    expect(readySurgeFillAtElapsed(READY_SURGE_DURATION_MS, highFromFill)).toBeCloseTo(READY_SURGE_TARGET);
  });
});

describe('drainFillAtElapsed', () => {
  const fromFill = PENDING_RISE_TARGET;

  it('starts exactly at fromFill and ends at 0', () => {
    expect(drainFillAtElapsed(0, fromFill)).toBeCloseTo(fromFill);
    expect(drainFillAtElapsed(DRAIN_DURATION_MS, fromFill)).toBeCloseTo(0);
  });

  it('falls monotonically across the drain window', () => {
    let previous = fromFill;
    for (let t = 20; t <= DRAIN_DURATION_MS; t += 20) {
      const fill = drainFillAtElapsed(t, fromFill);
      expect(fill).toBeLessThanOrEqual(previous);
      previous = fill;
    }
  });

  it('holds at 0 after the drain window finishes, however long after', () => {
    expect(drainFillAtElapsed(DRAIN_DURATION_MS * 5, fromFill)).toBeCloseTo(0);
  });

  it('drains correctly from a low pending level too, not just a high one', () => {
    const lowFromFill = 0.12;
    expect(drainFillAtElapsed(0, lowFromFill)).toBeCloseTo(lowFromFill);
    expect(drainFillAtElapsed(DRAIN_DURATION_MS, lowFromFill)).toBeCloseTo(0);
  });
});

describe('waveSurfaceOffset', () => {
  it('never exceeds the combined amplitude of its two sine terms, at any x/time', () => {
    for (let x = 0; x <= 1; x += 0.05) {
      for (let t = 0; t <= 10; t += 0.3) {
        expect(Math.abs(waveSurfaceOffset(x, t))).toBeLessThanOrEqual(WAVE_MAX_AMPLITUDE + 1e-9);
      }
    }
  });

  it('is continuous in time: a tiny time step never produces a large jump', () => {
    for (let t = 0; t < 5; t += 0.2) {
      const a = waveSurfaceOffset(0.5, t);
      const b = waveSurfaceOffset(0.5, t + 0.001);
      expect(Math.abs(a - b)).toBeLessThan(0.1);
    }
  });
});

describe('teardropSpecs', () => {
  it('returns the requested count, spread roughly evenly across the width', () => {
    const specs = teardropSpecs(5);
    expect(specs).toHaveLength(5);
    for (const spec of specs) {
      expect(spec.xFraction).toBeGreaterThan(0);
      expect(spec.xFraction).toBeLessThan(1);
    }
  });

  it('is deterministic — the same count always produces the same specs', () => {
    expect(teardropSpecs(7)).toEqual(teardropSpecs(7));
  });

  it('never gives every drop the same speed or size — staggered, not uniform', () => {
    const specs = teardropSpecs(8);
    const uniqueSpeeds = new Set(specs.map((s) => s.speedPxPerSec));
    const uniqueSizes = new Set(specs.map((s) => s.sizePt));
    expect(uniqueSpeeds.size).toBeGreaterThan(1);
    expect(uniqueSizes.size).toBeGreaterThan(1);
  });
});

describe('teardropYAtElapsed', () => {
  const spec = teardropSpecs(1)[0];

  it('loops back to the top of its travel zone once a full cycle elapses', () => {
    const travelHeight = 400;
    const cycleSeconds = travelHeight / spec.speedPxPerSec;
    const start = teardropYAtElapsed(0, spec, travelHeight);
    const afterOneCycle = teardropYAtElapsed(cycleSeconds, spec, travelHeight);
    expect(Math.abs(start - afterOneCycle)).toBeLessThan(0.01);
  });

  it('never returns NaN or a wildly out-of-range value for a zero or negative travel height', () => {
    expect(Number.isFinite(teardropYAtElapsed(1, spec, 0))).toBe(true);
    expect(Number.isFinite(teardropYAtElapsed(1, spec, -5))).toBe(true);
  });

  it('descends within a single cycle rather than jumping backward mid-fall', () => {
    const travelHeight = 500;
    const a = teardropYAtElapsed(0.05, spec, travelHeight);
    const b = teardropYAtElapsed(0.1, spec, travelHeight);
    expect(b).toBeGreaterThan(a);
  });
});
