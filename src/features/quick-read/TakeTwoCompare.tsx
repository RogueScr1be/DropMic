import { useEffect, useRef, useState } from 'react';
import { Animated, AppState, Easing, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';

import { dimensionFraction, displayPercent, SCORE_DIMENSIONS, scoreRevealPalette, type ScoreDimension } from './ScoreReveal';
import type { TakeTwoComparison } from '../../../supabase/functions/_shared/take-two';

/**
 * Before/after view of the persisted Take 1 and Take 2 scores. Values come
 * from the server comparison; motion only reveals the change between them.
 * Wording stays neutral: a lower score is stated as plainly as a higher one.
 */

export const COMPARE_REVEAL_DURATION_MS = 560;

const revealedComparisons = new Set<string>();

export function resetRevealedComparisonsForTests() {
  revealedComparisons.clear();
}

export type DimensionChange = {
  key: ScoreDimension;
  label: string;
  before: number | null;
  after: number | null;
  /** Difference of the two displayed whole numbers, so the arithmetic on screen always adds up. */
  change: number | null;
};

export function dimensionChanges(comparison: TakeTwoComparison): DimensionChange[] {
  return SCORE_DIMENSIONS.map(({ key, label }) => {
    const beforeFraction = dimensionFraction(comparison.baseline.scores[key]);
    const afterFraction = dimensionFraction(comparison.followUp.scores[key]);
    const before = beforeFraction === null ? null : displayPercent(beforeFraction);
    const after = afterFraction === null ? null : displayPercent(afterFraction);
    return { key, label, before, after, change: before === null || after === null ? null : after - before };
  });
}

export function changeWords(change: number | null) {
  if (change === null) return { symbol: '—', text: 'Unavailable', spoken: 'change unavailable' };
  if (change > 0) return { symbol: '↑', text: `${change} higher`, spoken: `up ${change}` };
  if (change < 0) return { symbol: '↓', text: `${Math.abs(change)} lower`, spoken: `down ${Math.abs(change)}` };
  return { symbol: '=', text: 'No change', spoken: 'no change' };
}

export function dimensionChangeLabel(row: DimensionChange) {
  if (row.before === null || row.after === null) return `${row.label}: comparison unavailable`;
  return `${row.label}: Take 1 ${row.before}, Take 2 ${row.after}, ${changeWords(row.change).spoken}`;
}

type Props = {
  comparison: TakeTwoComparison;
  prompt: string;
  reducedMotion: boolean;
};

export function TakeTwoCompare({ comparison, prompt, reducedMotion }: Props) {
  const key = `${comparison.baseline.runId}:${comparison.followUp.runId}`;
  const settledOnMount = reducedMotion || revealedComparisons.has(key);
  const [progress] = useState(() => new Animated.Value(settledOnMount ? 1 : 0));
  const animationRef = useRef<Animated.CompositeAnimation | null>(null);
  const rows = dimensionChanges(comparison);
  const metrics = [
    { label: 'Words', before: comparison.baseline.metrics.wordCount, after: comparison.followUp.metrics.wordCount },
    { label: 'Words per minute', before: comparison.baseline.metrics.wordsPerMinute, after: comparison.followUp.metrics.wordsPerMinute },
    { label: 'Filler words', before: comparison.baseline.metrics.fillerWordCount, after: comparison.followUp.metrics.fillerWordCount },
  ];

  useEffect(() => {
    const settle = () => {
      animationRef.current?.stop();
      animationRef.current = null;
      progress.setValue(1);
    };
    revealedComparisons.add(key);
    if (settledOnMount) {
      settle();
      return;
    }
    progress.setValue(0);
    const animation = Animated.timing(progress, {
      duration: COMPARE_REVEAL_DURATION_MS,
      easing: Easing.out(Easing.cubic),
      toValue: 1,
      useNativeDriver: true,
    });
    animationRef.current = animation;
    animation.start(() => { animationRef.current = null; });
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') settle();
    });
    return () => {
      subscription.remove();
      settle();
    };
    // Only a different pair restarts the reveal.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  useEffect(() => {
    if (reducedMotion) {
      animationRef.current?.stop();
      animationRef.current = null;
      progress.setValue(1);
    }
  }, [progress, reducedMotion]);

  return (
    <View accessibilityLabel="Take Two comparison" style={styles.panel} testID="take-two-comparison">
      <Text accessibilityRole="header" style={styles.title}>Take 1 → Take 2</Text>
      <Text style={styles.prompt}>{prompt}</Text>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.legend}>
        <View style={styles.legendItem}><View style={styles.legendHollow} /><Text style={styles.legendText}>Take 1</Text></View>
        <View style={styles.legendItem}><View style={styles.legendSolid} /><Text style={styles.legendText}>Take 2</Text></View>
      </View>
      <View style={styles.rows}>
        {rows.map((row) => (
          <ChangeRow color={scoreRevealPalette[row.key]} key={row.key} progress={progress} row={row} />
        ))}
      </View>
      <View accessible accessibilityLabel={metrics.map((metric) => `${metric.label}: Take 1 ${metric.before}, Take 2 ${metric.after}`).join('. ')} style={styles.details}>
        <Text style={styles.detailsTitle}>Details</Text>
        {metrics.map((metric) => (
          <View key={metric.label} style={styles.detailRow}>
            <Text style={styles.detailLabel}>{metric.label}</Text>
            <Text style={styles.detailValue}>{metric.before} → {metric.after}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function ChangeRow({ color, progress, row }: { color: string; progress: Animated.Value; row: DimensionChange }) {
  const [width, setWidth] = useState(0);
  const onLayout = (event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width);
  const available = row.before !== null && row.after !== null;
  const beforeX = available ? ((row.before as number) / 100) * width : 0;
  const afterX = available ? ((row.after as number) / 100) * width : 0;
  // Take 2 fill starts at the Take 1 value and travels to its own value.
  const fillTranslate = progress.interpolate({ inputRange: [0, 1], outputRange: [beforeX - width, afterX - width] });
  const dotTranslate = progress.interpolate({ inputRange: [0, 1], outputRange: [beforeX, afterX] });
  const words = changeWords(row.change);

  return (
    <View accessible accessibilityLabel={dimensionChangeLabel(row)} style={styles.row}>
      <View style={styles.rowHeader}>
        <Text maxFontSizeMultiplier={2} style={styles.rowLabel}>{row.label}</Text>
        <Text maxFontSizeMultiplier={2} style={styles.rowValues}>
          {available ? `${row.before} → ${row.after}` : '—'}
        </Text>
      </View>
      <View onLayout={onLayout} style={styles.trackArea}>
        <View style={styles.track}>
          {available && width > 0 && (
            <Animated.View style={[styles.fill, { backgroundColor: color, transform: [{ translateX: fillTranslate }] }]} />
          )}
        </View>
        {available && width > 0 && (
          <>
            <View style={[styles.beforeMarker, { transform: [{ translateX: beforeX }] }]} />
            <Animated.View style={[styles.afterDot, { backgroundColor: color, transform: [{ translateX: dotTranslate }] }]} />
          </>
        )}
      </View>
      <Text maxFontSizeMultiplier={2} style={styles.change}>
        {words.symbol} {words.text}
      </Text>
    </View>
  );
}

const DOT = 14;
const MARKER = 14;

const styles = StyleSheet.create({
  panel: { backgroundColor: scoreRevealPalette.panel, borderRadius: 20, gap: 16, paddingHorizontal: 20, paddingVertical: 22 },
  title: { color: scoreRevealPalette.cream, fontSize: 24, fontWeight: '700', lineHeight: 30 },
  prompt: { color: scoreRevealPalette.muted, fontSize: 14, lineHeight: 20 },
  legend: { flexDirection: 'row', gap: 18 },
  legendItem: { alignItems: 'center', flexDirection: 'row', gap: 6 },
  legendHollow: { borderColor: scoreRevealPalette.cream, borderRadius: 6, borderWidth: 2, height: 12, width: 12 },
  legendSolid: { backgroundColor: scoreRevealPalette.cream, borderRadius: 6, height: 12, width: 12 },
  legendText: { color: scoreRevealPalette.muted, fontSize: 12 },
  rows: { gap: 18 },
  row: { gap: 8 },
  rowHeader: { alignItems: 'baseline', flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  rowLabel: { color: scoreRevealPalette.cream, fontSize: 15, fontWeight: '600' },
  rowValues: { color: scoreRevealPalette.cream, fontSize: 15, fontVariant: ['tabular-nums'], fontWeight: '700' },
  trackArea: { height: DOT + 2, justifyContent: 'center' },
  track: { backgroundColor: scoreRevealPalette.track, borderRadius: 2, height: 4, overflow: 'hidden' },
  fill: { borderRadius: 2, height: 4, width: '100%' },
  beforeMarker: {
    borderColor: scoreRevealPalette.cream,
    borderRadius: MARKER / 2,
    borderWidth: 2,
    height: MARKER,
    left: -MARKER / 2,
    position: 'absolute',
    width: MARKER,
  },
  afterDot: {
    borderColor: scoreRevealPalette.panel,
    borderRadius: (DOT + 4) / 2,
    borderWidth: 2,
    height: DOT + 4,
    left: -(DOT + 4) / 2,
    position: 'absolute',
    width: DOT + 4,
  },
  change: { color: scoreRevealPalette.muted, fontSize: 13, fontVariant: ['tabular-nums'] },
  details: { borderTopColor: scoreRevealPalette.track, borderTopWidth: 1, gap: 6, paddingTop: 12 },
  detailsTitle: { color: scoreRevealPalette.muted, fontSize: 12, fontWeight: '700', letterSpacing: 1 },
  detailRow: { flexDirection: 'row', justifyContent: 'space-between' },
  detailLabel: { color: scoreRevealPalette.muted, fontSize: 13 },
  detailValue: { color: scoreRevealPalette.cream, fontSize: 13, fontVariant: ['tabular-nums'] },
});
