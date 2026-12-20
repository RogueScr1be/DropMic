import { useEffect, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import Reanimated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

import { colors } from '@/ui/theme';

import {
  DRAWER_CONTENT_RISE_DISTANCE,
  DRAWER_EXPAND_DURATION_MS,
  drawerContentHideTiming,
  drawerContentRevealTiming,
} from './drawer-expand';
import {
  FLOW_PULSE_ACCENT_COLOR,
  FLOW_PULSE_FADE_MS,
  FLOW_PULSE_FLASH_MS,
  FLOW_PULSE_PAUSE_MS,
  FLOW_PULSE_PEAK_SCALE,
  FLOW_PULSE_RESTING_COLOR,
  FLOW_PULSE_RESTING_SCALE,
} from './flow-pulse';
import type { MicFlowSnapshot } from './mic-flow-service';
import { formatFlowCount, presentationForStatus } from './mic-flow-presentation';

export function MicFlowCard({
  loading,
  reducedMotion = false,
  snapshot,
}: {
  loading: boolean;
  reducedMotion?: boolean;
  snapshot: MicFlowSnapshot | null;
}) {
  const [expanded, setExpanded] = useState(false);
  const presentation = snapshot ? presentationForStatus(snapshot.status) : null;
  const summary = loading
    ? 'Checking…'
    : !snapshot
      ? 'Flow status pending'
      : presentation?.showCurrent
        ? `Flow: ${formatFlowCount(snapshot.current_flow)}`
        : presentation?.title;

  // A quiet, occasional highlight on the current-Flow summary — modeled on
  // the reference app's "Prices include all fees" pill, which briefly
  // flashes its accent color onto resting text before settling back. Only
  // runs while there's a real current-Flow count worth drawing the eye to
  // (never while loading/unavailable, and never under reduced motion, same
  // as every other decorative loop in this app).
  const [pulse] = useState(() => new Animated.Value(0));
  const pulseEligible = !loading && Boolean(snapshot) && presentation?.showCurrent === true && !reducedMotion;
  useEffect(() => {
    if (!pulseEligible) {
      pulse.setValue(0);
      return undefined;
    }
    let cancelled = false;
    let pauseTimeout: ReturnType<typeof setTimeout> | null = null;

    function flashThenWait() {
      if (cancelled) {
        return;
      }
      Animated.sequence([
        Animated.timing(pulse, { duration: FLOW_PULSE_FLASH_MS, toValue: 1, useNativeDriver: false }),
        Animated.timing(pulse, { duration: FLOW_PULSE_FADE_MS, toValue: 0, useNativeDriver: false }),
      ]).start(({ finished }) => {
        if (cancelled || !finished) {
          return;
        }
        pauseTimeout = setTimeout(flashThenWait, FLOW_PULSE_PAUSE_MS);
      });
    }

    pauseTimeout = setTimeout(flashThenWait, FLOW_PULSE_PAUSE_MS);
    return () => {
      cancelled = true;
      if (pauseTimeout) {
        clearTimeout(pauseTimeout);
      }
    };
  }, [pulse, pulseEligible]);

  const pulseColor = pulse.interpolate({ inputRange: [0, 1], outputRange: [FLOW_PULSE_RESTING_COLOR, FLOW_PULSE_ACCENT_COLOR] });
  const pulseScale = pulse.interpolate({ inputRange: [0, 1], outputRange: [FLOW_PULSE_RESTING_SCALE, FLOW_PULSE_PEAK_SCALE] });

  // The drawer grows/shrinks to its own content's real height rather than a
  // hardcoded one. That height is measured by an invisible sibling copy of
  // the same content (see `styles.measurer` below) — NOT by the visible
  // copy inside the animated/clipped drawer. Measuring the visible copy
  // directly created a feedback loop: once its own style also carried
  // opacity/transform alongside the animated height, every frame of that
  // animation forced a fresh layout pass, and Yoga's reported height for a
  // non-flex child inside an animated-height, overflow:hidden ancestor
  // tracked the ANCESTOR's current (still mid-animation) height rather than
  // the content's true full height — so each `onLayout` nudged the target
  // height up by only a sliver, which triggered another `onLayout`, forever
  // chasing its own tail instead of reaching the real value. An off-screen
  // measurer with no animated ancestor has nothing to chase: it reports the
  // content's true height exactly once and stays silent after that.
  // `renderContent` mounts BOTH the measurer and the visible copy together
  // (so the measurer is never a lone trace of the details text left behind
  // in a collapsed card) and keeps them mounted for the full collapse
  // animation so the visible copy has something to shrink away from, then
  // unmounts both once the shrink finishes — matching the pre-existing
  // contract that the details section doesn't exist in the tree once fully
  // collapsed.
  const [renderContent, setRenderContent] = useState(expanded);
  const [contentHeight, setContentHeight] = useState(0);
  const drawerHeight = useSharedValue(0);
  // Content fades + rises into place (and reverses on close) instead of
  // just being whatever the shrinking/growing clip box happens to expose —
  // see drawer-expand.ts for why that alone looked like text getting
  // sliced mid-line. `cardLift` drives a soft shadow on the whole card
  // while content is visible/animating, so the open drawer reads as
  // genuinely raised into focus rather than merely present.
  const contentOpacity = useSharedValue(0);
  const contentRise = useSharedValue(DRAWER_CONTENT_RISE_DISTANCE);
  const cardLift = useSharedValue(0);
  // Adjusting state during render (React's own documented pattern, rather
  // than an effect) for the one transition that must happen synchronously:
  // the instant `expanded` flips true, content needs to be in the tree on
  // this same render so it can be measured and animated open — a `useEffect`
  // would set it one render later, a frame too late to avoid a visible pop.
  const [trackedExpanded, setTrackedExpanded] = useState(expanded);
  if (expanded !== trackedExpanded) {
    setTrackedExpanded(expanded);
    if (expanded) {
      setRenderContent(true);
    }
  }
  useEffect(() => {
    if (!renderContent) {
      return undefined;
    }
    if (expanded) {
      drawerHeight.value = reducedMotion
        ? contentHeight
        : withTiming(contentHeight, { duration: DRAWER_EXPAND_DURATION_MS, easing: Easing.out(Easing.cubic) });
      cardLift.value = reducedMotion ? 1 : withTiming(1, { duration: DRAWER_EXPAND_DURATION_MS, easing: Easing.out(Easing.cubic) });
      if (reducedMotion) {
        contentOpacity.value = 1;
        contentRise.value = 0;
      } else {
        const { delayMs, durationMs } = drawerContentRevealTiming(DRAWER_EXPAND_DURATION_MS);
        contentOpacity.value = withDelay(delayMs, withTiming(1, { duration: durationMs, easing: Easing.out(Easing.cubic) }));
        contentRise.value = withDelay(delayMs, withTiming(0, { duration: durationMs, easing: Easing.out(Easing.cubic) }));
      }
      return undefined;
    }
    drawerHeight.value = reducedMotion ? 0 : withTiming(0, { duration: DRAWER_EXPAND_DURATION_MS, easing: Easing.out(Easing.cubic) });
    cardLift.value = reducedMotion ? 0 : withTiming(0, { duration: DRAWER_EXPAND_DURATION_MS, easing: Easing.out(Easing.cubic) });
    if (reducedMotion) {
      contentOpacity.value = 0;
      contentRise.value = DRAWER_CONTENT_RISE_DISTANCE;
    } else {
      const { durationMs } = drawerContentHideTiming(DRAWER_EXPAND_DURATION_MS);
      contentOpacity.value = withTiming(0, { duration: durationMs, easing: Easing.in(Easing.cubic) });
      contentRise.value = withTiming(DRAWER_CONTENT_RISE_DISTANCE, { duration: durationMs, easing: Easing.in(Easing.cubic) });
    }
    const unmountTimer = setTimeout(() => setRenderContent(false), reducedMotion ? 0 : DRAWER_EXPAND_DURATION_MS);
    return () => clearTimeout(unmountTimer);
  }, [cardLift, contentHeight, contentOpacity, contentRise, drawerHeight, expanded, reducedMotion, renderContent]);
  const drawerStyle = useAnimatedStyle(() => ({
    height: drawerHeight.value,
    opacity: contentOpacity.value,
    transform: [{ translateY: contentRise.value }],
  }));
  const cardLiftStyle = useAnimatedStyle(() => ({
    elevation: cardLift.value * 6,
    shadowOpacity: cardLift.value * 0.16,
  }));

  const detailsContent = loading ? (
    <Text style={styles.unavailableTitle}>Checking your Flow…</Text>
  ) : !snapshot || !presentation ? (
    <>
      <Text style={styles.unavailableTitle}>Flow is unavailable right now.</Text>
      <Text style={styles.body}>We’ll check again when you’re connected.</Text>
    </>
  ) : (
    <>
      <Text accessibilityRole="header" style={styles.title}>{presentation.title}</Text>
      <Text style={styles.body}>{presentation.body}</Text>
      <View style={styles.details}>
        <View>
          <Text style={styles.detailLabel}>BEST</Text>
          <Text style={styles.detailValue}>{formatFlowCount(snapshot.best_flow)}</Text>
        </View>
        <View>
          <Text style={styles.detailLabel}>MIC SAVES</Text>
          <Text style={styles.detailValue}>{snapshot.saves_available}</Text>
        </View>
      </View>
    </>
  );

  return (
    <Reanimated.View style={[styles.cardShadowWrap, cardLiftStyle]}>
    <View style={styles.card} testID={loading ? 'mic-flow-card-loading' : snapshot ? 'mic-flow-card' : 'mic-flow-card-unavailable'}>
      {renderContent && (
        /* Off-screen copy used only to measure the drawer's true content
           height — see the comment above `renderContent`. Mounted/unmounted
           in lockstep with the real drawer content below (not always-on) so
           a collapsed card still has no trace of the details text in the
           tree, matching the pre-existing contract. */
        <View
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          onLayout={(event) => setContentHeight(event.nativeEvent.layout.height)}
          pointerEvents="none"
          style={[styles.expandedDetails, styles.measurer]}>
          {detailsContent}
        </View>
      )}
      <Pressable
        accessibilityHint={expanded ? 'Hides your Flow details' : 'Shows your Flow details'}
        accessibilityLabel={expanded ? 'Collapse Flow details' : 'Expand Flow details'}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        aria-expanded={expanded}
        onPress={() => setExpanded((current) => !current)}
        style={({ pressed }) => [styles.summary, pressed && styles.pressed]}
        testID="mic-flow-toggle">
        <Text style={styles.kicker}>FLOW</Text>
        <Animated.Text
          accessibilityLiveRegion={loading ? 'polite' : 'none'}
          style={[styles.summaryText, pulseEligible && { color: pulseColor, transform: [{ scale: pulseScale }] }]}>
          {summary}
        </Animated.Text>
        <Text accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.disclosureMark}>
          {expanded ? '−' : '+'}
        </Text>
      </Pressable>

      {renderContent && (
        <Reanimated.View style={[styles.drawerClip, drawerStyle]}>
          <View accessibilityLabel="Flow details" style={styles.expandedDetails} testID="mic-flow-details">
            {detailsContent}
          </View>
        </Reanimated.View>
      )}
    </View>
    </Reanimated.View>
  );
}

const styles = StyleSheet.create({
  cardShadowWrap: { borderRadius: 16, shadowColor: colors.flapSeam, shadowOffset: { height: 6, width: 0 }, shadowRadius: 14 },
  card: { backgroundColor: colors.bgSurface, borderColor: colors.borderHairline, borderRadius: 16, borderWidth: 1, overflow: 'hidden' },
  summary: { alignItems: 'center', flexDirection: 'row', gap: 12, minHeight: 52, paddingHorizontal: 16, paddingVertical: 10 },
  kicker: { color: colors.flow, fontSize: 10, fontWeight: '900', letterSpacing: 1.8 },
  summaryText: { color: colors.textPrimary, flex: 1, fontSize: 12, fontWeight: '800', textAlign: 'right' },
  disclosureMark: { color: colors.flow, fontSize: 22, fontWeight: '700', lineHeight: 24, textAlign: 'center', width: 44 },
  drawerClip: { overflow: 'hidden' },
  measurer: { left: 0, opacity: 0, position: 'absolute', right: 0, top: 0 },
  expandedDetails: { borderTopColor: colors.borderHairline, borderTopWidth: 1, gap: 9, padding: 16 },
  title: { color: colors.textPrimary, fontFamily: 'Georgia', fontSize: 22, fontWeight: '700', lineHeight: 27 },
  unavailableTitle: { color: colors.textSecondary, fontFamily: 'Georgia', fontSize: 20, fontWeight: '700', lineHeight: 25 },
  body: { color: colors.textSecondary, fontSize: 14, lineHeight: 20 },
  details: { borderTopColor: colors.borderHairline, borderTopWidth: 1, flexDirection: 'row', gap: 28, marginTop: 4, paddingTop: 11 },
  detailLabel: { color: colors.textMuted, fontSize: 10, fontWeight: '900', letterSpacing: 1.4 },
  detailValue: { color: colors.textPrimary, fontFamily: 'Georgia', fontSize: 18, fontWeight: '700', marginTop: 2 },
  pressed: { opacity: 0.72 },
});
