import { useMemo, useRef, useState } from 'react';
import { Dimensions, PanResponder, Pressable, ScrollView, StatusBar, StyleSheet, Text, View } from 'react-native';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import { calculateDropScore } from './drop-score';
import type { TakeTwoComparison } from '../../../supabase/functions/_shared/take-two';
import { ScoreRing, type ScoreRingDimension } from '@/ui/ScoreRing';
import { colors, radii, spacing, typography } from '@/ui/theme';

const SPRING_CONFIG = { damping: 26, mass: 0.9, stiffness: 280 };
const SWIPE_DISMISS_THRESHOLD = 60;

type DimensionKey = 'clarity' | 'structure' | 'specificity' | 'concision';

const DIMENSIONS: { colorKey: 'scoreClarity' | 'scoreStructure' | 'scoreSpecificity' | 'scoreConcision'; key: DimensionKey; label: string }[] = [
  { colorKey: 'scoreClarity', key: 'clarity', label: 'Clarity' },
  { colorKey: 'scoreStructure', key: 'structure', label: 'Structure' },
  { colorKey: 'scoreSpecificity', key: 'specificity', label: 'Specificity' },
  { colorKey: 'scoreConcision', key: 'concision', label: 'Concision' },
];

export function TakeTwoExpandable({
  comparison,
  error,
  prompt,
  reducedMotion,
}: {
  comparison: TakeTwoComparison | null;
  error: string | null;
  prompt: string;
  reducedMotion: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const [showTakeTwo, setShowTakeTwo] = useState(true);
  const cardRef = useRef<View>(null);
  const rect = useSharedValue({ height: 0, width: 0, x: 0, y: 0 });
  const progress = useSharedValue(0);
  const dragY = useSharedValue(0);

  const finishClose = () => {
    setExpanded(false);
    StatusBar.setBarStyle('dark-content');
  };

  const close = () => {
    dragY.value = 0;
    if (reducedMotion) {
      progress.value = 0;
      finishClose();
      return;
    }
    progress.value = withSpring(0, SPRING_CONFIG, (finished) => {
      if (finished) runOnJS(finishClose)();
    });
  };

  const open = () => {
    cardRef.current?.measureInWindow((x, y, width, height) => {
      rect.value = { height, width, x, y };
      setExpanded(true);
      setShowTakeTwo(true);
      StatusBar.setBarStyle('light-content');
      progress.value = reducedMotion ? 1 : withSpring(1, SPRING_CONFIG);
    });
  };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_evt, gesture) => gesture.dy > 4 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
        onPanResponderMove: (_evt, gesture) => {
          dragY.value = Math.max(0, gesture.dy);
        },
        onPanResponderRelease: (_evt, gesture) => {
          if (gesture.dy > SWIPE_DISMISS_THRESHOLD) {
            close();
          } else {
            dragY.value = withSpring(0, SPRING_CONFIG);
          }
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const screen = Dimensions.get('window');
  const containerStyle = useAnimatedStyle(() => {
    const r = rect.value;
    return {
      borderRadius: 24 * (1 - progress.value),
      height: r.height + (screen.height - r.height) * progress.value,
      left: r.x * (1 - progress.value),
      top: r.y * (1 - progress.value) + dragY.value,
      width: r.width + (screen.width - r.width) * progress.value,
    };
  });

  if (error || !comparison) {
    return (
      <View accessibilityLabel="Take Two comparison unavailable" style={styles.comparisonNotice}>
        <Text style={styles.noticeTitle}>Take Two comparison unavailable</Text>
        <Text accessibilityLiveRegion="polite" style={styles.noticeBody}>{error ?? 'Your completed Quick Read is saved.'}</Text>
      </View>
    );
  }

  const overallTake1 = calculateDropScore(comparison.baseline.scores);
  const overallTake2 = calculateDropScore(comparison.followUp.scores);
  const overallDelta = overallTake1 !== null && overallTake2 !== null ? overallTake2 - overallTake1 : null;

  const dimensions: ScoreRingDimension[] = DIMENSIONS.map(({ colorKey, key, label }) => ({
    color: colors[colorKey],
    key,
    label,
    take1: Math.round(comparison.baseline.scores[key] * 100),
    take2: Math.round(comparison.followUp.scores[key] * 100),
  }));

  return (
    <>
      <Pressable
        ref={cardRef}
        accessibilityHint="Opens the full Take 1 to Take 2 comparison"
        accessibilityLabel={`Take 1 to Take 2, overall score ${overallTake1 ?? '—'} to ${overallTake2 ?? '—'}`}
        accessibilityRole="button"
        onPress={open}
        style={styles.summaryCard}
        testID="take-two-comparison"
      >
        <Text style={styles.summaryTitle}>Take 1 → Take 2</Text>
        <View style={styles.summaryRow}>
          <Text style={styles.summaryScore}>{overallTake1 ?? '—'} → {overallTake2 ?? '—'}</Text>
          {overallDelta !== null && overallDelta !== 0 && (
            <View style={[styles.deltaBadge, overallDelta > 0 ? styles.deltaBadgeUp : styles.deltaBadgeDown]}>
              <Text style={styles.deltaBadgeText}>{overallDelta > 0 ? `+${overallDelta}` : overallDelta}</Text>
            </View>
          )}
        </View>
        <Text style={styles.summaryCue}>Compare breakdown ↗</Text>
      </Pressable>
      {expanded && (
        <Animated.View {...panResponder.panHandlers} style={[styles.expandedCanvas, containerStyle]}>
          <ScrollView contentContainerStyle={styles.expandedContent}>
            <Pressable accessibilityLabel="Close comparison" accessibilityRole="button" onPress={close} style={styles.closeButton}>
              <Text style={styles.closeButtonText}>✕</Text>
            </Pressable>
            <Text accessibilityRole="header" style={styles.expandedTitle}>Take 1 → Take 2</Text>
            <Text style={styles.expandedPrompt}>{prompt}</Text>
            <View accessibilityRole="tablist" style={styles.togglePill}>
              <Pressable
                accessibilityRole="tab"
                accessibilityState={{ selected: !showTakeTwo }}
                onPress={() => setShowTakeTwo(false)}
                style={[styles.toggleOption, !showTakeTwo && styles.toggleOptionActive]}
              >
                <Text style={[styles.toggleLabel, !showTakeTwo && styles.toggleLabelActive]}>Take 1</Text>
              </Pressable>
              <Pressable
                accessibilityRole="tab"
                accessibilityState={{ selected: showTakeTwo }}
                onPress={() => setShowTakeTwo(true)}
                style={[styles.toggleOption, showTakeTwo && styles.toggleOptionActive]}
              >
                <Text style={[styles.toggleLabel, showTakeTwo && styles.toggleLabelActive]}>Take 2</Text>
              </Pressable>
            </View>
            <ScoreRing
              centerCategory="Drop Score"
              dimensions={dimensions}
              overallTake1={overallTake1}
              overallTake2={overallTake2}
              reducedMotion={reducedMotion}
              showTakeTwo={showTakeTwo}
            />
            {dimensions.map((dimension) => (
              <ComparisonDimensionRow key={dimension.key} color={dimension.color} label={dimension.label} takeOne={dimension.take1} takeTwo={dimension.take2} />
            ))}
            <View style={styles.statStrip}>
              <StatCell label="Words" takeOne={comparison.baseline.metrics.wordCount} takeTwo={comparison.followUp.metrics.wordCount} />
              <StatCell label="Words/min" takeOne={comparison.baseline.metrics.wordsPerMinute} takeTwo={comparison.followUp.metrics.wordsPerMinute} />
              <StatCell label="Filler words" takeOne={comparison.baseline.metrics.fillerWordCount} takeTwo={comparison.followUp.metrics.fillerWordCount} />
            </View>
          </ScrollView>
        </Animated.View>
      )}
    </>
  );
}

function ComparisonDimensionRow({ color, label, takeOne, takeTwo }: { color: string; label: string; takeOne: number; takeTwo: number }) {
  const delta = takeTwo - takeOne;
  const deltaLabel = delta > 0 ? `↑ ${delta} higher` : delta < 0 ? `↓ ${Math.abs(delta)} lower` : '= No change';
  const deltaStyle = delta > 0 ? styles.dimensionDeltaUp : delta < 0 ? styles.dimensionDeltaDown : styles.dimensionDeltaFlat;
  const fillPct = `${Math.max(0, Math.min(100, takeTwo))}%` as `${number}%`;

  return (
    <View accessibilityLabel={`${label}: Take 1 ${takeOne}, Take 2 ${takeTwo}, ${deltaLabel}`} style={styles.dimensionRow}>
      <View style={styles.dimensionHeading}>
        <Text style={styles.dimensionLabel}>{label}</Text>
        <Text style={styles.dimensionValue}>{takeOne} → {takeTwo}</Text>
      </View>
      <View style={styles.dimensionTrack}>
        <View style={[styles.dimensionFill, { backgroundColor: color, width: fillPct }]} />
        <View style={[styles.dimensionDot, styles.dimensionDotOpen, { borderColor: color, left: `${Math.max(0, Math.min(100, takeOne))}%` as `${number}%` }]} />
        <View style={[styles.dimensionDot, styles.dimensionDotFilled, { backgroundColor: color, left: `${Math.max(0, Math.min(100, takeTwo))}%` as `${number}%` }]} />
      </View>
      <Text style={[styles.dimensionDelta, deltaStyle]}>{deltaLabel}</Text>
    </View>
  );
}

function StatCell({ label, takeOne, takeTwo }: { label: string; takeOne: number; takeTwo: number }) {
  return (
    <View accessibilityLabel={`${label}: Take 1 ${takeOne}, Take 2 ${takeTwo}`} style={styles.statCell}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>{takeOne} → {takeTwo}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  closeButton: { alignItems: 'center', alignSelf: 'flex-end', backgroundColor: 'rgba(255,255,255,0.08)', borderRadius: radii.pill, height: 36, justifyContent: 'center', width: 36 },
  closeButtonText: { color: colors.scoreLabel, fontSize: 16, fontWeight: '700' },
  comparisonNotice: { backgroundColor: colors.dangerSoft, borderRadius: radii.md, gap: spacing.sm, padding: spacing.lg },
  deltaBadge: { borderRadius: radii.pill, paddingHorizontal: spacing.sm, paddingVertical: 2 },
  deltaBadgeDown: { backgroundColor: 'rgba(201, 128, 120, 0.25)' },
  deltaBadgeText: { color: colors.scoreLabel, fontSize: 13, fontWeight: '800' },
  deltaBadgeUp: { backgroundColor: 'rgba(143, 179, 154, 0.25)' },
  dimensionDelta: { fontSize: 13, marginTop: 2 },
  dimensionDeltaDown: { color: colors.scoreDeltaDown },
  dimensionDeltaFlat: { color: colors.scoreDeltaFlat },
  dimensionDeltaUp: { color: colors.scoreDeltaUp },
  dimensionDot: { borderRadius: 7, height: 14, position: 'absolute', top: -5, width: 14 },
  dimensionDotFilled: { borderWidth: 0, marginLeft: -7 },
  dimensionDotOpen: { backgroundColor: colors.scorePanel, borderWidth: 2, marginLeft: -7 },
  dimensionFill: { borderRadius: 2, height: 4, position: 'absolute' },
  dimensionHeading: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: spacing.sm },
  dimensionLabel: { color: colors.scoreLabel, fontSize: 15, fontWeight: '700' },
  dimensionRow: { marginBottom: spacing.lg },
  dimensionTrack: { backgroundColor: colors.scoreTrack, borderRadius: 2, height: 4, marginBottom: 2 },
  dimensionValue: { color: colors.white, fontSize: 15, fontWeight: '800' },
  expandedCanvas: { backgroundColor: colors.scorePanel, elevation: 20, position: 'absolute', zIndex: 20 },
  expandedContent: { gap: spacing.md, padding: spacing.xl, paddingTop: spacing.xxxl },
  expandedPrompt: { color: colors.scoreMuted, fontSize: 15, lineHeight: 21, marginBottom: spacing.sm },
  expandedTitle: { color: colors.scoreLabel, fontFamily: typography.displayFamily, fontSize: 26, fontWeight: '700' },
  noticeBody: { color: colors.muted, fontSize: 14, lineHeight: 21 },
  noticeTitle: { color: colors.ink, ...typography.label },
  statCell: { alignItems: 'center', flex: 1, gap: 2 },
  statLabel: { color: colors.scoreMuted, fontSize: 11, textAlign: 'center' },
  statStrip: { borderTopColor: colors.scoreTrack, borderTopWidth: StyleSheet.hairlineWidth, flexDirection: 'row', marginTop: spacing.sm, paddingTop: spacing.lg },
  statValue: { color: colors.scoreLabel, fontSize: 14, fontWeight: '800' },
  summaryCard: { backgroundColor: colors.scorePanel, borderRadius: 24, gap: spacing.xs, padding: spacing.lg },
  summaryCue: { color: colors.scoreMuted, fontSize: 13 },
  summaryRow: { alignItems: 'center', flexDirection: 'row', gap: spacing.sm },
  summaryScore: { color: colors.scoreLabel, fontSize: 22, fontWeight: '800' },
  summaryTitle: { color: colors.scoreMuted, fontSize: 13, fontWeight: '700', letterSpacing: 0.5, textTransform: 'uppercase' },
  toggleLabel: { color: colors.scoreMuted, fontSize: 13, fontWeight: '700' },
  toggleLabelActive: { color: colors.scorePanel },
  toggleOption: { alignItems: 'center', borderRadius: radii.pill, flex: 1, paddingVertical: spacing.xs + 2 },
  toggleOptionActive: { backgroundColor: colors.scoreLabel },
  togglePill: { alignSelf: 'center', backgroundColor: colors.scoreTrack, borderRadius: radii.pill, flexDirection: 'row', marginBottom: spacing.md, padding: 3, width: 200 },
});
