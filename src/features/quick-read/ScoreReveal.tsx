import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, AppState, Easing, Pressable, StyleSheet, Text, useWindowDimensions, View, type LayoutChangeEvent } from 'react-native';
import { useFonts } from 'expo-font';

import { colors, spacing, typography } from '@/ui/theme';

/**
 * Presents final Quick Read scores. Every value shown here comes from the
 * caller's result; motion only reveals those values and never computes them.
 *
 * Renders directly onto its parent's full-screen `colors.ink` navy backdrop
 * (`QuickReadFlow`'s `ExpandedScoreOverlay`) — it is never its own separate
 * floating card. `panel` here is only the color the dimension-line dots
 * border against (so they read as a notch cut into the track), not a
 * distinct background from whatever surface this is rendered on.
 */

export const SCORE_REVEAL_DURATION_MS = 560;

export const scoreRevealPalette = {
  panel: colors.bgSurface,
  track: colors.bgElevated,
  cream: colors.textPrimary,
  muted: colors.textSecondary,
  clarity: colors.textPrimary,
  structure: '#A98BC0',
  specificity: '#E86F61',
  concision: colors.shine,
} as const;

export type ScoreDimension = 'clarity' | 'structure' | 'specificity' | 'concision';

export const SCORE_DIMENSIONS: { key: ScoreDimension; label: string }[] = [
  { key: 'clarity', label: 'Clarity' },
  { key: 'structure', label: 'Structure' },
  { key: 'specificity', label: 'Specificity' },
  { key: 'concision', label: 'Concision' },
];

const revealedRunIds = new Set<string>();

/** Results already revealed in this app session render settled. Memory only. */
export function hasRevealedScore(runId: string | null) {
  return Boolean(runId && revealedRunIds.has(runId));
}

export function resetRevealedScoresForTests() {
  revealedRunIds.clear();
}

/** A dimension value is valid only as a finite 0–1 fraction. */
export function dimensionFraction(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1 ? value : null;
}

/** Whole-number display of a 0–1 dimension (62.5 shows as 63). */
export function displayPercent(fraction: number) {
  return Math.round(fraction * 100);
}

const RING_GAP_DEGREES = 10;
const SEGMENT_SPAN = 90 - RING_GAP_DEGREES;
const RING_STROKE = 6;
const LINE_HEIGHT = 4;
const DOT_SIZE = 12;
/** Clears `QuickReadFlow`'s floating ✕ (insetsTop + spacing.sm top, 44pt tall) plus a comfortable gap. */
const TOP_CLEARANCE_BELOW_INSETS = 68;

/**
 * Choreography windows, all expressed as fractions of the one shared
 * `progress` clock (0–1 over `SCORE_REVEAL_DURATION_MS`) rather than as
 * separate `Animated.Value`s/`Animated.timing` calls — this keeps the
 * existing "one native-driven sweep" contract (see score-reveal.test.ts)
 * intact while still giving the ring and each bar their own draw-in window.
 * The ring draws in once, over its own `RING_DRAW_SPAN_MS`; each dimension
 * bar draws in over the same span length, but starts `BAR_STAGGER_MS` later
 * than the one before it — a real stagger, not a simultaneous reveal, even
 * though every window rides the same master cubic ease-out curve rather than
 * each getting its own independently-eased timing.
 */
const RING_DRAW_SPAN_MS = 360;
const BAR_DRAW_SPAN_MS = 360;
const BAR_STAGGER_MS = 45;

function windowFraction(startMs: number, spanMs: number) {
  const start = Math.min(1, startMs / SCORE_REVEAL_DURATION_MS);
  const end = Math.min(1, (startMs + spanMs) / SCORE_REVEAL_DURATION_MS);
  return { end: Math.max(end, start + 0.001), start };
}

/** A short, honest coaching line derived only from the dimension's own real score — never a fabricated claim about what was actually said. */
function dimensionInsight(key: ScoreDimension, percent: number): string {
  const band = percent >= 80 ? 'high' : percent >= 60 ? 'mid' : 'low';
  const copy: Record<ScoreDimension, Record<'low' | 'mid' | 'high', string>> = {
    clarity: {
      high: 'Your main point was clear from the first few seconds.',
      low: 'Your main point was hard to find — lead with it next time.',
      mid: 'Your point came through, but took a moment to land.',
    },
    structure: {
      high: 'Ideas flowed in a clear, easy-to-follow order.',
      low: 'The order of ideas felt scattered — try a clear beginning, middle, end.',
      mid: 'Mostly well-ordered, with a few ideas out of sequence.',
    },
    specificity: {
      high: 'Specific, concrete details backed up your points well.',
      low: 'Stayed general — concrete examples would make this land harder.',
      mid: 'Some specifics landed; a few more would help.',
    },
    concision: {
      high: 'Said it efficiently — no wasted words.',
      low: 'Some repetition or filler stretched this out — trim it down.',
      mid: 'Mostly tight, with a little room to cut.',
    },
  };
  return copy[key][band];
}

/** The lowest-scoring valid dimension, auto-highlighted so the breakdown opens with its most useful coaching moment already visible. `null` when every dimension is unavailable. */
function lowestDimension(dimensions: Record<ScoreDimension, number>): ScoreDimension | null {
  let lowestKey: ScoreDimension | null = null;
  let lowestValue = Infinity;
  for (const { key } of SCORE_DIMENSIONS) {
    const value = dimensionFraction(dimensions[key]);
    if (value !== null && value < lowestValue) {
      lowestValue = value;
      lowestKey = key;
    }
  }
  return lowestKey;
}

type Props = {
  category: string | null;
  dimensions: Record<ScoreDimension, number>;
  /** Shared Drop Score value from the result; null when the task was not met. */
  dropScore: number | null;
  /** Top safe-area inset, so content clears the full-screen overlay's own floating close button. Defaults to 0 for callers with no inset to report. */
  insetsTop?: number;
  /** Bottom safe-area inset, so the disclaimer never sits flush against the home indicator. Defaults to 0 for callers with no inset to report. */
  insetsBottom?: number;
  reducedMotion: boolean;
  runId: string | null;
};

export function ScoreReveal({ category, dimensions, dropScore, insetsBottom = 0, insetsTop = 0, reducedMotion, runId }: Props) {
  const [fontsLoaded] = useFonts({
    Inter_500Medium: require('../../../assets/fonts/Inter_500Medium.ttf'),
    Inter_600SemiBold: require('../../../assets/fonts/Inter_600SemiBold.ttf'),
  });
  const { fontScale, width } = useWindowDimensions();
  const settledOnMount = reducedMotion || hasRevealedScore(runId);
  const [progress] = useState(() => new Animated.Value(settledOnMount ? 1 : 0));
  const animationRef = useRef<Animated.CompositeAnimation | null>(null);
  const [selectedDimension, setSelectedDimension] = useState<ScoreDimension | null>(() => lowestDimension(dimensions));
  const ringWindow = useMemo(() => windowFraction(0, RING_DRAW_SPAN_MS), []);
  const ringProgress = useMemo(
    () => progress.interpolate({ extrapolate: 'clamp', inputRange: [ringWindow.start, ringWindow.end], outputRange: [0, 1] }),
    [progress, ringWindow],
  );

  useEffect(() => {
    const settle = () => {
      animationRef.current?.stop();
      animationRef.current = null;
      progress.setValue(1);
    };
    if (runId) revealedRunIds.add(runId);
    if (settledOnMount) {
      settle();
      return;
    }
    progress.setValue(0);
    const animation = Animated.timing(progress, {
      duration: SCORE_REVEAL_DURATION_MS,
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
    // A new run is the only reason to restart the reveal.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runId]);

  useEffect(() => {
    if (reducedMotion) {
      animationRef.current?.stop();
      animationRef.current = null;
      progress.setValue(1);
    }
  }, [progress, reducedMotion]);

  const largeText = fontScale >= 1.35;
  const sideBySide = !largeText && width >= 600;
  const ringSize = width < 360 ? 160 : 184;
  const fonts = fontsLoaded
    ? { medium: 'Inter_500Medium', semibold: 'Inter_600SemiBold' }
    : { medium: typography.bodyFamily, semibold: typography.bodyFamily };
  const centerLabel = category?.trim() || 'Your Drop';

  return (
    <View
      accessibilityLabel="Quick Read scores"
      style={[
        styles.panel,
        { paddingBottom: insetsBottom + spacing.xl, paddingTop: insetsTop + TOP_CLEARANCE_BELOW_INSETS },
      ]}
      testID="score-reveal">
      <View style={[styles.layout, sideBySide && styles.layoutSideBySide]}>
        <View style={styles.ringColumn}>
          <View style={{ height: ringSize, width: ringSize }}>
            <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
              {SCORE_DIMENSIONS.map(({ key }, index) => (
                <RingSegment
                  color={scoreRevealPalette[key]}
                  index={index}
                  key={key}
                  progress={ringProgress}
                  size={ringSize}
                  value={dimensionFraction(dimensions[key])}
                />
              ))}
            </View>
            <View style={styles.ringCenter}>
              <Text
                accessibilityRole="header"
                maxFontSizeMultiplier={1.3}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.5}
                style={[styles.category, { maxWidth: ringSize - 40 }]}>
                {centerLabel}
              </Text>
              <View
                accessible
                accessibilityLabel={dropScore === null ? 'Drop Score: unavailable because the task was not met' : `Drop Score: ${dropScore} percent`}
                style={styles.dropScoreRow}>
                {dropScore === null ? (
                  <Text maxFontSizeMultiplier={1.3} style={[styles.dropScoreLabel, { fontFamily: fonts.medium }]}>Task not met</Text>
                ) : (
                  <>
                    <Text maxFontSizeMultiplier={1.3} style={[styles.dropScoreLabel, { fontFamily: fonts.medium }]}>Drop Score </Text>
                    <Text maxFontSizeMultiplier={1.3} style={[styles.dropScoreValue, { fontFamily: fonts.semibold }]}>{dropScore}</Text>
                  </>
                )}
              </View>
            </View>
          </View>
        </View>
        <View style={[styles.rows, sideBySide && styles.rowsSideBySide]}>
          {SCORE_DIMENSIONS.map(({ key, label }, index) => (
            <DimensionLine
              color={scoreRevealPalette[key]}
              fonts={fonts}
              index={index}
              key={key}
              label={label}
              onPress={() => setSelectedDimension((current) => (current === key ? null : key))}
              progress={progress}
              selected={selectedDimension === key}
              value={dimensionFraction(dimensions[key])}
              valueKey={key}
            />
          ))}
        </View>
      </View>
      <Text style={[styles.definition, { fontFamily: fonts.medium }]}>
        Drop Score reflects how this take communicated its message for the prompt and time. It does not rate your voice or personality.
      </Text>
    </View>
  );
}

function DimensionLine({
  color,
  fonts,
  index,
  label,
  onPress,
  progress,
  selected,
  value,
  valueKey,
}: {
  color: string;
  fonts: { medium: string | undefined; semibold: string | undefined };
  /** This row's position among the four dimensions — drives its draw-in stagger, not its visual order. */
  index: number;
  label: string;
  onPress: () => void;
  progress: Animated.Value;
  /** Tapped (or auto-highlighted as the lowest score): shows `dimensionInsight` beneath the track. */
  selected: boolean;
  value: number | null;
  valueKey: ScoreDimension;
}) {
  const [trackWidth, setTrackWidth] = useState(0);
  const onLayout = (event: LayoutChangeEvent) => setTrackWidth(event.nativeEvent.layout.width);
  const barWindow = useMemo(() => windowFraction(index * BAR_STAGGER_MS, BAR_DRAW_SPAN_MS), [index]);
  const barProgress = useMemo(
    () => progress.interpolate({ extrapolate: 'clamp', inputRange: [barWindow.start, barWindow.end], outputRange: [0, 1] }),
    [barWindow, progress],
  );
  // Fill to the displayed whole-number value so the line and its label always agree.
  const reach = value === null ? 0 : (displayPercent(value) / 100) * trackWidth;
  const fillTranslate = barProgress.interpolate({ inputRange: [0, 1], outputRange: [-trackWidth, -trackWidth + reach] });
  const dotTranslate = barProgress.interpolate({ inputRange: [0, 1], outputRange: [0, reach] });

  return (
    <Pressable
      accessibilityHint={value === null ? undefined : 'Shows a one-line reason for this score'}
      accessibilityLabel={value === null ? `${label}: unavailable` : `${label}: ${displayPercent(value)} percent`}
      accessibilityRole="button"
      accessibilityState={{ expanded: selected }}
      disabled={value === null}
      onPress={onPress}
      style={styles.row}>
      <View style={styles.rowHeader}>
        <Text maxFontSizeMultiplier={2} style={[styles.rowLabel, { fontFamily: fonts.medium }]}>{label}</Text>
        <Text maxFontSizeMultiplier={2} style={[styles.rowValue, { fontFamily: fonts.semibold }]}>
          {value === null ? '—' : displayPercent(value)}
        </Text>
      </View>
      <View onLayout={onLayout} style={styles.lineTrackArea}>
        <View style={styles.lineTrack}>
          {value !== null && trackWidth > 0 && (
            <Animated.View style={[styles.lineFill, { backgroundColor: color, transform: [{ translateX: fillTranslate }] }]} />
          )}
        </View>
        {value !== null && trackWidth > 0 && (
          <Animated.View style={[styles.lineDot, { backgroundColor: color, transform: [{ translateX: dotTranslate }] }]} />
        )}
      </View>
      {selected && value !== null && (
        <Text style={[styles.rowInsight, { fontFamily: fonts.medium }]}>{dimensionInsight(valueKey, displayPercent(value))}</Text>
      )}
    </Pressable>
  );
}

type Piece = { x: number; y: number; angle: number; threshold: number };

/** Arc pieces (short rounded capsules) positioned along one ring segment. */
export function ringSegmentPieces(input: { index: number; size: number; fraction: number; step?: number }): Piece[] {
  const radius = input.size / 2 - RING_STROKE;
  const center = input.size / 2;
  const startDegrees = input.index * 90 + RING_GAP_DEGREES / 2;
  const sweep = SEGMENT_SPAN * Math.max(0, Math.min(1, input.fraction));
  const degreesPerPiece = ((input.step ?? 3) / radius) * (180 / Math.PI);
  const relative: number[] = [];
  for (let degrees = 0; degrees < sweep; degrees += degreesPerPiece) relative.push(degrees);
  if (sweep > 0) relative.push(sweep);
  return relative.map((degrees) => {
    const angle = startDegrees + degrees;
    const radians = (angle * Math.PI) / 180;
    return {
      x: center + radius * Math.sin(radians),
      y: center - radius * Math.cos(radians),
      angle,
      threshold: sweep === 0 ? 1 : degrees / sweep,
    };
  });
}

function RingSegment({ color, index, progress, size, value }: {
  color: string;
  index: number;
  progress: Animated.Value | Animated.AnimatedInterpolation<number>;
  size: number;
  value: number | null;
}) {
  const track = useMemo(() => ringSegmentPieces({ index, size, fraction: 1, step: 6 }), [index, size]);
  const fill = useMemo(() => ringSegmentPieces({ index, size, fraction: value === null ? 0 : displayPercent(value) / 100, step: 5 }), [index, size, value]);
  const blend = fill.length > 1 ? 1 / fill.length : 0.01;
  return (
    <>
      {track.map((piece, pieceIndex) => (
        <View key={`t${pieceIndex}`} style={[styles.ringPiece, pieceStyle(piece), { backgroundColor: scoreRevealPalette.track }]} />
      ))}
      {fill.map((piece, pieceIndex) => (
        <Animated.View
          key={`f${pieceIndex}`}
          style={[
            styles.ringPiece,
            pieceStyle(piece),
            {
              backgroundColor: color,
              opacity: progress.interpolate({
                extrapolate: 'clamp',
                inputRange: [piece.threshold - blend, piece.threshold],
                outputRange: [0, 1],
              }),
            },
          ]}
        />
      ))}
    </>
  );
}

const PIECE_LENGTH = 8;

function pieceStyle(piece: Piece) {
  return {
    left: piece.x - PIECE_LENGTH / 2,
    top: piece.y - RING_STROKE / 2,
    transform: [{ rotate: `${piece.angle}deg` }],
  };
}

const styles = StyleSheet.create({
  // No borderRadius/boxed background of its own: this sits directly on the
  // full-screen navy overlay it's rendered inside (see the header comment),
  // filling it (flex: 1) and spreading its content across the whole height
  // (justifyContent: 'space-between') rather than floating as a smaller card.
  panel: { backgroundColor: scoreRevealPalette.panel, flex: 1, gap: 18, justifyContent: 'space-between', paddingHorizontal: 20 },
  layout: { gap: 22 },
  layoutSideBySide: { alignItems: 'center', flexDirection: 'row', gap: 28 },
  ringColumn: { alignItems: 'center' },
  ringCenter: { ...StyleSheet.absoluteFill, alignItems: 'center', gap: 4, justifyContent: 'center' },
  ringPiece: { borderRadius: RING_STROKE / 2, height: RING_STROKE, position: 'absolute', width: PIECE_LENGTH },
  category: { color: scoreRevealPalette.cream, fontFamily: typography.displayFamily, fontSize: 30, fontWeight: '700', lineHeight: 36, textAlign: 'center' },
  dropScoreRow: { alignItems: 'baseline', flexDirection: 'row' },
  dropScoreLabel: { color: scoreRevealPalette.muted, fontSize: 13 },
  dropScoreValue: { color: scoreRevealPalette.cream, fontSize: 16, fontVariant: ['tabular-nums'] },
  rows: { gap: 16 },
  rowsSideBySide: { flex: 1 },
  row: { gap: 9 },
  rowHeader: { alignItems: 'baseline', flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  rowInsight: { color: scoreRevealPalette.muted, fontSize: 13, lineHeight: 18, marginTop: 2 },
  rowLabel: { color: scoreRevealPalette.cream, fontSize: 15 },
  rowValue: { color: scoreRevealPalette.cream, fontSize: 15, fontVariant: ['tabular-nums'] },
  lineTrackArea: { height: DOT_SIZE, justifyContent: 'center' },
  lineTrack: { backgroundColor: scoreRevealPalette.track, borderRadius: LINE_HEIGHT / 2, height: LINE_HEIGHT, overflow: 'hidden' },
  lineFill: { borderRadius: LINE_HEIGHT / 2, height: LINE_HEIGHT, width: '100%' },
  lineDot: {
    borderColor: scoreRevealPalette.panel,
    borderRadius: (DOT_SIZE + 6) / 2,
    borderWidth: 3,
    height: DOT_SIZE + 6,
    left: -(DOT_SIZE + 6) / 2,
    position: 'absolute',
    width: DOT_SIZE + 6,
  },
  definition: { color: scoreRevealPalette.muted, fontSize: 12, lineHeight: 18 },
});
