import { describe, expect, it } from '@jest/globals';

import {
  SPARKLE_COUNT,
  SPARKLE_OPACITY_INPUT_RANGE,
  SPARKLE_OPACITY_OUTPUT_RANGE,
  sparkleAngleForIndex,
  sparkleDotOffset,
} from './completion-sparkle';

describe('sparkleAngleForIndex', () => {
  it('spaces dots evenly around the full circle', () => {
    expect(sparkleAngleForIndex(0, 6)).toBe(0);
    expect(sparkleAngleForIndex(3, 6)).toBeCloseTo(Math.PI);
    expect(sparkleAngleForIndex(6, 6)).toBeCloseTo(Math.PI * 2);
  });

  it('defaults to SPARKLE_COUNT dots', () => {
    expect(sparkleAngleForIndex(0)).toBe(sparkleAngleForIndex(0, SPARKLE_COUNT));
  });
});

describe('sparkleDotOffset', () => {
  it('travels straight right at angle 0', () => {
    const { x, y } = sparkleDotOffset(0, 10);
    expect(x).toBeCloseTo(10);
    expect(y).toBeCloseTo(0);
  });

  it('travels straight down at a quarter turn (screen y grows downward)', () => {
    const { x, y } = sparkleDotOffset(Math.PI / 2, 10);
    expect(x).toBeCloseTo(0);
    expect(y).toBeCloseTo(10);
  });

  it('scales with the given distance', () => {
    const near = sparkleDotOffset(0, 5);
    const far = sparkleDotOffset(0, 50);
    expect(far.x).toBeCloseTo(near.x * 10);
  });
});

describe('sparkle opacity keyframes', () => {
  it('starts and ends transparent, with a full-visibility hold in between', () => {
    expect(SPARKLE_OPACITY_INPUT_RANGE).toHaveLength(SPARKLE_OPACITY_OUTPUT_RANGE.length);
    expect(SPARKLE_OPACITY_OUTPUT_RANGE[0]).toBe(0);
    expect(SPARKLE_OPACITY_OUTPUT_RANGE[SPARKLE_OPACITY_OUTPUT_RANGE.length - 1]).toBe(0);
    expect(Math.max(...SPARKLE_OPACITY_OUTPUT_RANGE)).toBe(1);
  });

  it('keeps the input range monotonically increasing (a valid interpolation config)', () => {
    for (let i = 1; i < SPARKLE_OPACITY_INPUT_RANGE.length; i += 1) {
      expect(SPARKLE_OPACITY_INPUT_RANGE[i]).toBeGreaterThan(SPARKLE_OPACITY_INPUT_RANGE[i - 1]);
    }
  });
});
