import { describe, expect, it } from '@jest/globals';

import {
  MORPH_MAX_BLUR,
  MORPH_SCALE_IN_START,
  MORPH_SCALE_OUT,
  REFLECTION_BASE_BLUR,
  incomingBlurAtProgress,
  incomingOpacityAtProgress,
  incomingScaleAtProgress,
  outgoingBlurAtProgress,
  outgoingOpacityAtProgress,
  outgoingScaleAtProgress,
  reflectionBlurFor,
} from './studio-digit';

describe('outgoingOpacityAtProgress', () => {
  it('is fully opaque at the start and fully gone by 70% progress', () => {
    expect(outgoingOpacityAtProgress(0)).toBe(1);
    expect(outgoingOpacityAtProgress(0.7)).toBe(0);
    expect(outgoingOpacityAtProgress(1)).toBe(0);
  });

  it('fades linearly in between', () => {
    expect(outgoingOpacityAtProgress(0.35)).toBeCloseTo(0.5);
  });

  it('clamps out-of-range progress', () => {
    expect(outgoingOpacityAtProgress(-1)).toBe(1);
    expect(outgoingOpacityAtProgress(2)).toBe(0);
  });
});

describe('incomingOpacityAtProgress', () => {
  it('is invisible until 20% progress, fully in by 100%', () => {
    expect(incomingOpacityAtProgress(0)).toBe(0);
    expect(incomingOpacityAtProgress(0.2)).toBe(0);
    expect(incomingOpacityAtProgress(1)).toBe(1);
  });

  it('rises linearly in between', () => {
    expect(incomingOpacityAtProgress(0.6)).toBeCloseTo(0.5);
  });
});

describe('outgoingBlurAtProgress / incomingBlurAtProgress', () => {
  it('outgoing blur rises from 0 to the peak', () => {
    expect(outgoingBlurAtProgress(0)).toBe(0);
    expect(outgoingBlurAtProgress(1)).toBe(MORPH_MAX_BLUR);
    expect(outgoingBlurAtProgress(0.5)).toBeCloseTo(MORPH_MAX_BLUR / 2);
  });

  it('incoming blur falls from the peak to 0 (crisp once settled)', () => {
    expect(incomingBlurAtProgress(0)).toBe(MORPH_MAX_BLUR);
    expect(incomingBlurAtProgress(1)).toBe(0);
    expect(incomingBlurAtProgress(0.5)).toBeCloseTo(MORPH_MAX_BLUR / 2);
  });
});

describe('outgoingScaleAtProgress / incomingScaleAtProgress', () => {
  it('outgoing scale settles down to MORPH_SCALE_OUT', () => {
    expect(outgoingScaleAtProgress(0)).toBe(1);
    expect(outgoingScaleAtProgress(1)).toBeCloseTo(MORPH_SCALE_OUT);
  });

  it('incoming scale settles from MORPH_SCALE_IN_START down to 1', () => {
    expect(incomingScaleAtProgress(0)).toBeCloseTo(MORPH_SCALE_IN_START);
    expect(incomingScaleAtProgress(1)).toBe(1);
  });
});

describe('reflectionBlurFor', () => {
  it('adds the constant reflection base blur on top of the hero blur', () => {
    expect(reflectionBlurFor(0)).toBe(REFLECTION_BASE_BLUR);
    expect(reflectionBlurFor(MORPH_MAX_BLUR)).toBe(REFLECTION_BASE_BLUR + MORPH_MAX_BLUR);
  });
});

describe('settled state (progress = 1, the resting condition for an unchanged character)', () => {
  it('shows only the incoming layer, fully crisp, at rest', () => {
    expect(outgoingOpacityAtProgress(1)).toBe(0);
    expect(incomingOpacityAtProgress(1)).toBe(1);
    expect(incomingBlurAtProgress(1)).toBe(0);
    expect(incomingScaleAtProgress(1)).toBe(1);
  });
});
