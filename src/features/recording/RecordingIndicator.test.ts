import React from 'react';
import { Animated } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, describe, expect, it, jest } from '@jest/globals';

import {
  indicatorOpacity,
  isIndicatorLive,
  meterBarHeights,
  METER_BAR_COUNT,
  METER_CEILING_DB,
  METER_FLOOR_DB,
  normalizeMeteringLevel,
  RECORDING_INDICATOR_LIVE_STEP_MS,
  RECORDING_INDICATOR_PHASE_FADE_MS,
  RECORDING_INDICATOR_SETTLE_MS,
  RecordingIndicator,
} from './RecordingIndicator';

function stubTiming() {
  const animation = { start: jest.fn(), stop: jest.fn() } as unknown as ReturnType<typeof Animated.timing>;
  const timing = jest.spyOn(Animated, 'timing').mockReturnValue(animation);
  return timing;
}

function render(props: Partial<React.ComponentProps<typeof RecordingIndicator>> = {}) {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(React.createElement(RecordingIndicator, {
      meteringDb: null,
      phase: 'recording',
      reducedMotion: false,
      ...props,
    }));
  });
  return tree;
}

function durations(timing: ReturnType<typeof stubTiming>) {
  return timing.mock.calls.map(([, config]) => config.duration);
}

describe('RecordingIndicator pure functions', () => {
  it('normalizes a real metering reading to 0–1, treating -Infinity as true silence', () => {
    expect(normalizeMeteringLevel(null)).toBeNull();
    expect(normalizeMeteringLevel(undefined)).toBeNull();
    expect(normalizeMeteringLevel(Number.NaN)).toBeNull();
    expect(normalizeMeteringLevel(-Infinity)).toBe(0);
    expect(normalizeMeteringLevel(METER_FLOOR_DB - 20)).toBe(0);
    expect(normalizeMeteringLevel(METER_CEILING_DB + 20)).toBe(1);
    expect(normalizeMeteringLevel((METER_FLOOR_DB + METER_CEILING_DB) / 2)).toBeCloseTo(0.5);
  });

  it('draws a deterministic, never-fully-flat bar shape for any level', () => {
    const silent = meterBarHeights(0);
    const loud = meterBarHeights(1);
    const clampedHigh = meterBarHeights(5);
    const clampedLow = meterBarHeights(-5);
    expect(silent).toHaveLength(METER_BAR_COUNT);
    expect(new Set(silent).size).toBe(1); // flat baseline, honest about having nothing to show
    silent.forEach((height) => expect(height).toBeGreaterThan(0));
    expect(loud[2]).toBeGreaterThan(loud[0]); // middle bar most responsive
    expect(loud.every((height) => height <= 1)).toBe(true);
    expect(clampedHigh).toEqual(loud);
    expect(clampedLow).toEqual(silent);
  });

  it('is only ever live while recording, with real metering, and with motion allowed', () => {
    expect(isIndicatorLive('recording', -20, false)).toBe(true);
    expect(isIndicatorLive('recording', -20, true)).toBe(false); // Reduced Motion
    expect(isIndicatorLive('recording', null, false)).toBe(false); // metering unavailable
    expect(isIndicatorLive('paused', -20, false)).toBe(false); // nothing is live while paused
    expect(isIndicatorLive('completing', -20, false)).toBe(false); // stopped: never still "listening"
  });

  it('gives each phase a distinct, quieter-once-stopped weight', () => {
    expect(indicatorOpacity('recording')).toBe(1);
    expect(indicatorOpacity('completing')).toBeLessThan(1);
    expect(indicatorOpacity('paused')).toBeLessThan(indicatorOpacity('completing'));
  });

  it('settles faster than it tracks a live sample, so Stop reads as prompt, not laggy', () => {
    expect(RECORDING_INDICATOR_SETTLE_MS).toBeLessThan(RECORDING_INDICATOR_LIVE_STEP_MS);
  });
});

describe('RecordingIndicator', () => {
  afterEach(() => { jest.restoreAllMocks(); });

  it('tracks a real metering reading at the live-step cadence', () => {
    const timing = stubTiming();
    const tree = render({ meteringDb: -20, phase: 'recording' });
    const bars = durations(timing).filter((duration) => duration === RECORDING_INDICATOR_LIVE_STEP_MS);
    expect(bars).toHaveLength(METER_BAR_COUNT);
    expect(durations(timing)).toContain(RECORDING_INDICATOR_PHASE_FADE_MS);
    act(() => tree.unmount());
  });

  it('settles every bar promptly the moment Stop is pressed, even mid-level', () => {
    const timing = stubTiming();
    const tree = render({ meteringDb: -20, phase: 'recording' });
    timing.mockClear();
    act(() => {
      tree.update(React.createElement(RecordingIndicator, { meteringDb: -20, phase: 'completing', reducedMotion: false }));
    });
    const settled = durations(timing).filter((duration) => duration === RECORDING_INDICATOR_SETTLE_MS);
    expect(settled).toHaveLength(METER_BAR_COUNT);
    const heightCalls = timing.mock.calls.filter(([, config]) => config.duration === RECORDING_INDICATOR_SETTLE_MS);
    const baselineHeight = heightCalls[0][1].toValue;
    expect(heightCalls.every(([, config]) => config.toValue === baselineHeight)).toBe(true); // flat, honest "not listening" shape
    act(() => tree.unmount());
  });

  it('shows the honest static baseline, not a fake pulse, when metering is unavailable', () => {
    const timing = stubTiming();
    const tree = render({ meteringDb: null, phase: 'recording' });
    const bars = durations(timing).filter((duration) => duration === RECORDING_INDICATOR_SETTLE_MS);
    expect(bars).toHaveLength(METER_BAR_COUNT);
    const toValues = timing.mock.calls
      .filter(([, config]) => config.duration === RECORDING_INDICATOR_SETTLE_MS)
      .map(([, config]) => config.toValue);
    expect(new Set(toValues).size).toBe(1);
    act(() => tree.unmount());
  });

  it('is fully static under Reduced Motion even with a real, moving metering reading', () => {
    const timing = stubTiming();
    const tree = render({ meteringDb: -10, phase: 'recording', reducedMotion: true });
    expect(durations(timing).every((duration) => duration === 0)).toBe(true);
    expect(timing.mock.calls).toHaveLength(METER_BAR_COUNT + 1);
    act(() => tree.unmount());
  });

  it('hides from the screen reader, since the phase text already announces recording state', () => {
    stubTiming();
    const tree = render();
    const row = tree.root.findByProps({ testID: 'recording-indicator' });
    expect(row.props.accessibilityElementsHidden).toBe(true);
    expect(row.props.importantForAccessibility).toBe('no-hide-descendants');
    act(() => tree.unmount());
  });
});
