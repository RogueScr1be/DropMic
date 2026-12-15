import { describe, expect, it } from '@jest/globals';

import { downsampleLevels, formatPlaybackTime, neutralBars, playedBarCount, secondsForFraction } from './take-waveform';

describe('take waveform', () => {
  it('averages levels into a fixed bucket count', () => {
    const bars = downsampleLevels([0, 1, 0, 1, 0.5, 0.5, 1, 1], 4);
    expect(bars).toEqual([0.5, 0.5, 0.5, 1]);
  });

  it('returns no bars when nothing was captured', () => {
    expect(downsampleLevels([])).toEqual([]);
  });

  it('always yields the requested bucket count even for short takes', () => {
    expect(downsampleLevels([0.2, 0.8], 36)).toHaveLength(36);
  });

  it('uses flat, equal neutral bars instead of inventing a shape', () => {
    const bars = neutralBars(10);
    expect(new Set(bars).size).toBe(1);
  });

  it('counts played bars from position over duration without overshooting', () => {
    expect(playedBarCount(0, 30, 36)).toBe(0);
    expect(playedBarCount(15, 30, 36)).toBe(18);
    expect(playedBarCount(31, 30, 36)).toBe(36);
    expect(playedBarCount(5, 0, 36)).toBe(0);
  });

  it('resolves a drag fraction to clamped seconds', () => {
    expect(secondsForFraction(0, 30)).toBe(0);
    expect(secondsForFraction(0.5, 30)).toBe(15);
    expect(secondsForFraction(1, 30)).toBe(30);
    expect(secondsForFraction(-0.2, 30)).toBe(0);
    expect(secondsForFraction(1.2, 30)).toBe(30);
    expect(secondsForFraction(0.5, 0)).toBe(0);
    expect(secondsForFraction(Number.NaN, 30)).toBe(0);
  });

  it('formats m:ss safely', () => {
    expect(formatPlaybackTime(12.9)).toBe('0:12');
    expect(formatPlaybackTime(75)).toBe('1:15');
    expect(formatPlaybackTime(Number.NaN)).toBe('0:00');
    expect(formatPlaybackTime(-3)).toBe('0:00');
  });
});
