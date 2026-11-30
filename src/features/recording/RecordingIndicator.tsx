import { useEffect, useState } from 'react';
import { Animated, StyleSheet } from 'react-native';

import { colors, radii } from '@/ui/theme';

/**
 * A small level meter next to the "RECORDING"/"PAUSED"/"Saving Drop…" text. It
 * reacts to the recorder's real metering reading when one is available, and
 * otherwise shows an honest, static baseline rather than a fake ambient pulse:
 * motion here always means "this is tracking your voice," never decoration.
 */

export type RecordingIndicatorPhase = 'recording' | 'paused' | 'completing';

/** dBFS floor/ceiling the meter maps to 0–1. Matches the recorder's own convention
 * (20·log10(rms), -160 = silence) with a practical speaking range rather than the
 * full theoretical scale, so ordinary speech visibly moves the bars. */
export const METER_FLOOR_DB = -50;
export const METER_CEILING_DB = -6;

export const METER_BAR_COUNT = 5;
/** Each bar's share of the live range, middle bars most responsive — a fixed,
 * deterministic shape (not randomized) so the same level always draws the same bars. */
const BAR_COEFFICIENTS = [0.55, 0.85, 1, 0.85, 0.55] as const;
/** Bars never fully flatten to nothing, live or settled — a resting meter still reads as a meter. */
const BAR_BASELINE_FRACTION = 0.22;

const BAR_MIN_HEIGHT = 6;
const BAR_MAX_HEIGHT = 26;
const BAR_WIDTH = 5;
const BAR_GAP = 4;

/** A bar's height eases toward each new real metering sample at roughly the recorder's
 * own poll cadence (200ms), finishing just before the next sample can arrive. */
export const RECORDING_INDICATOR_LIVE_STEP_MS = 160;
/** Leaving the live state (Stop pressed, metering drops out, Reduced Motion turns on)
 * settles to the resting baseline faster than an ordinary live step — a deliberately
 * prompt "this is no longer live" cue, not a lingering fade. */
export const RECORDING_INDICATOR_SETTLE_MS = 110;
/** Crossfade between phases (recording/paused/completing) reads as a state change. */
export const RECORDING_INDICATOR_PHASE_FADE_MS = 180;

/** A real metering reading, clamped and normalized to 0 (silence) – 1 (speaking close to full scale). */
export function normalizeMeteringLevel(db: number | null | undefined): number | null {
  if (db === null || db === undefined || Number.isNaN(db)) {
    return null;
  }
  if (!Number.isFinite(db)) {
    // -Infinity (a true digital silence reading) is still a real, honest sample: silence.
    return 0;
  }
  const clamped = Math.min(METER_CEILING_DB, Math.max(METER_FLOOR_DB, db));
  return (clamped - METER_FLOOR_DB) / (METER_CEILING_DB - METER_FLOOR_DB);
}

/** Target heights (0–1 fractions) for a given overall level. Pure and deterministic:
 * the same level always produces the same shape. */
export function meterBarHeights(level: number): number[] {
  const clamped = Math.min(1, Math.max(0, level));
  return BAR_COEFFICIENTS.map(
    (coefficient) => BAR_BASELINE_FRACTION + coefficient * clamped * (1 - BAR_BASELINE_FRACTION),
  );
}

/**
 * Whether the meter may show real, reactive motion right now. False means "show the
 * honest static baseline": paused and completing are never live (nothing should still
 * look like it is tracking your voice once you have stopped), and recording itself is
 * only live when both real metering and motion are actually available.
 */
export function isIndicatorLive(
  phase: RecordingIndicatorPhase,
  meteringDb: number | null,
  reducedMotion: boolean,
): boolean {
  return phase === 'recording' && !reducedMotion && meteringDb !== null;
}

/** Visual weight per phase — quieter once recording has stopped, quieter still while paused. */
export function indicatorOpacity(phase: RecordingIndicatorPhase): number {
  if (phase === 'paused') return 0.45;
  if (phase === 'completing') return 0.7;
  return 1;
}

type Props = {
  meteringDb: number | null;
  phase: RecordingIndicatorPhase;
  reducedMotion: boolean;
};

export function RecordingIndicator({ meteringDb, phase, reducedMotion }: Props) {
  const live = isIndicatorLive(phase, meteringDb, reducedMotion);
  const level = normalizeMeteringLevel(meteringDb);
  const targetFractions = meterBarHeights(live ? (level ?? 0) : 0);
  const [bars] = useState(() => targetFractions.map(
    (fraction) => new Animated.Value(BAR_MIN_HEIGHT + fraction * (BAR_MAX_HEIGHT - BAR_MIN_HEIGHT)),
  ));
  const [opacity] = useState(() => new Animated.Value(indicatorOpacity(phase)));

  useEffect(() => {
    Animated.timing(opacity, {
      duration: reducedMotion ? 0 : RECORDING_INDICATOR_PHASE_FADE_MS,
      toValue: indicatorOpacity(phase),
      useNativeDriver: true,
    }).start();
  }, [opacity, phase, reducedMotion]);

  useEffect(() => {
    const duration = reducedMotion ? 0 : live ? RECORDING_INDICATOR_LIVE_STEP_MS : RECORDING_INDICATOR_SETTLE_MS;
    const heights = meterBarHeights(live ? (level ?? 0) : 0)
      .map((fraction) => BAR_MIN_HEIGHT + fraction * (BAR_MAX_HEIGHT - BAR_MIN_HEIGHT));
    Animated.parallel(
      bars.map((bar, index) => Animated.timing(bar, {
        duration,
        toValue: heights[index],
        useNativeDriver: false,
      })),
    ).start();
  }, [bars, level, live, reducedMotion]);

  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.row, { opacity }]}
      testID="recording-indicator">
      {bars.map((bar, index) => (
        <Animated.View key={index} style={[styles.bar, { height: bar }]} testID={`recording-indicator-bar-${index}`} />
      ))}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: { alignItems: 'flex-end', flexDirection: 'row', gap: BAR_GAP, height: BAR_MAX_HEIGHT },
  bar: { backgroundColor: colors.coral, borderRadius: radii.sm, width: BAR_WIDTH },
});
