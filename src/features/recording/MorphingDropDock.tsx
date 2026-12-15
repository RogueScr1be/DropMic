import { useEffect, useState, type ReactNode } from 'react';
import { Animated, Easing, StyleSheet, View, useWindowDimensions } from 'react-native';

import { colors } from '@/ui/theme';
import { useReducedMotion } from '@/features/first-use/use-reduced-motion';

/**
 * A floating bottom dock that morphs its own width/corner-radius between a small
 * circular idle shape and a wide, full-width tray/bar used for recording, review,
 * and a screen's single primary CTA — never unmounting, so the eye never has to
 * find a new control in a new place. Ported from a Reanimated design to this
 * codebase's own classic-`Animated` convention, same as SolariTransitionOverlay.
 *
 * This component owns ONLY the morph (width/radius) animation and the anchored
 * container — it renders no buttons, handlers, or metering of its own. Each mode's
 * actual content is supplied by the caller via `idleContent`/`recordingContent`/
 * `reviewContent`/`ctaContent`, so a real integration can place its own existing,
 * already-tested controls (and keep its own recording machine, metering, and
 * handlers fully authoritative) inside the morphing shape, rather than this
 * component re-inventing a simplified version of them.
 *
 * `DockMode` is a small, standalone presentational vocabulary — it is NOT
 * `RecordingState` from `recording-machine.ts`. A real integration maps
 * `'idle'`/`'recording'` from the existing derived first-use phase directly,
 * `'review'` from the completion phase, and `'cta'` from a screen whose one
 * primary action is this dock's floating bottom button rather than an
 * in-flow one; see `dockModeForPhase` in the caller.
 */

export type DockMode = 'idle' | 'recording' | 'review' | 'cta';

const DOCK_MORPH_DURATION_MS = 280;
const DOCK_IDLE_WIDTH = 72;
const DOCK_IDLE_RADIUS = 36;
const DOCK_EXPANDED_RADIUS = 24;
const DOCK_HEIGHT = 72;
const DOCK_HORIZONTAL_MARGIN = 16;
const DOCK_BOTTOM_OFFSET = 28;
/** On a tablet the dock stays a thumb-sized bar, matching the centered main column, instead of stretching edge to edge. */
export const DOCK_MAX_WIDTH = 560;

/**
 * Total vertical space, measured up from the screen's bottom edge, the
 * floating dock can occupy — this component is rendered as an
 * absolutely-positioned sibling outside any scroll view, so any screen
 * whose own content can reach the bottom of the viewport (e.g. the
 * completion screen's ShareCard) needs to reserve at least this much
 * bottom padding itself, or the dock will visually sit on top of it.
 */
export const DOCK_FOOTPRINT_HEIGHT = DOCK_HEIGHT + DOCK_BOTTOM_OFFSET;

/** The dock's target width for a given mode and screen width — a pure function so the morph math is testable without rendering. */
export function dockWidthForMode(mode: DockMode, screenWidth: number): number {
  return mode === 'idle' ? DOCK_IDLE_WIDTH : Math.min(DOCK_MAX_WIDTH, screenWidth - DOCK_HORIZONTAL_MARGIN * 2);
}

export function dockRadiusForMode(mode: DockMode): number {
  return mode === 'idle' ? DOCK_IDLE_RADIUS : DOCK_EXPANDED_RADIUS;
}

export type MorphingDropDockProps = {
  mode: DockMode;
  idleContent?: ReactNode;
  recordingContent?: ReactNode;
  reviewContent?: ReactNode;
  ctaContent?: ReactNode;
  /** Pass the caller's own already-threaded `reducedMotion` value when it has one (every caller in this app does) — omit to self-derive. */
  reducedMotionOverride?: boolean;
  /**
   * Fades the whole dock out (and disables its touches) rather than just
   * leaving its content slot empty inside a still-visible bar — for a moment
   * like the paused-recording cluster, where the dock would otherwise sit
   * there, visibly empty, partly obstructing the real inline controls above
   * it. Defaults to true; fades back in when it becomes true again.
   */
  visible?: boolean;
};

export function MorphingDropDock({ mode, idleContent, recordingContent, reviewContent, ctaContent, reducedMotionOverride, visible = true }: MorphingDropDockProps) {
  const selfDerivedReducedMotion = useReducedMotion();
  const reducedMotion = reducedMotionOverride ?? selfDerivedReducedMotion;
  const { width: screenWidth } = useWindowDimensions();
  const [dockWidth] = useState(() => new Animated.Value(dockWidthForMode(mode, screenWidth)));
  const [dockRadius] = useState(() => new Animated.Value(dockRadiusForMode(mode)));
  const [dockOpacity] = useState(() => new Animated.Value(visible ? 1 : 0));

  useEffect(() => {
    const duration = reducedMotion ? 0 : DOCK_MORPH_DURATION_MS;
    const easing = Easing.out(Easing.cubic);
    Animated.parallel([
      Animated.timing(dockWidth, { duration, easing, toValue: dockWidthForMode(mode, screenWidth), useNativeDriver: false }),
      Animated.timing(dockRadius, { duration, easing, toValue: dockRadiusForMode(mode), useNativeDriver: false }),
    ]).start();
    // width/borderRadius can't use the native driver, so this intentionally omits
    // useNativeDriver: true — layout-affecting properties never support it.
  }, [dockWidth, dockRadius, mode, reducedMotion, screenWidth]);

  useEffect(() => {
    const duration = reducedMotion ? 0 : DOCK_MORPH_DURATION_MS;
    // Must stay JS-driven (useNativeDriver: false): this value animates on
    // the same Animated.View as dockWidth/dockRadius, which can't use the
    // native driver (layout properties never support it) — mixing drivers
    // on one node crashes with "Attempting to run JS driven animation on
    // animated node that has been moved to 'native'".
    Animated.timing(dockOpacity, { duration, easing: Easing.out(Easing.cubic), toValue: visible ? 1 : 0, useNativeDriver: false }).start();
  }, [dockOpacity, reducedMotion, visible]);

  return (
    <View pointerEvents="box-none" style={styles.anchor}>
      <Animated.View pointerEvents={visible ? 'auto' : 'none'} style={[styles.dock, { borderRadius: dockRadius, opacity: dockOpacity, width: dockWidth }]}>
        {mode === 'idle' && idleContent}
        {mode === 'recording' && recordingContent}
        {mode === 'review' && reviewContent}
        {mode === 'cta' && ctaContent}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  anchor: {
    alignItems: 'center',
    bottom: DOCK_BOTTOM_OFFSET,
    left: 0,
    position: 'absolute',
    right: 0,
  },
  dock: {
    // The app's own dark navy/board pair, reused here rather than an invented dark gray.
    backgroundColor: colors.board,
    borderColor: colors.boardRail,
    borderWidth: 1,
    height: DOCK_HEIGHT,
    justifyContent: 'center',
    overflow: 'hidden',
  },
});
