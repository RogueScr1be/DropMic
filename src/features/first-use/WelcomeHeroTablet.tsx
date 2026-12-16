import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Animated as RNAnimated,
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type LayoutRectangle,
} from 'react-native';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withDelay,
  withRepeat,
  withSpring,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { Canvas, Circle, Path, RadialGradient, Skia, vec } from '@shopify/react-native-skia';
import * as Haptics from 'expo-haptics';

import { colors, radii, spacing } from '@/ui/theme';
import { SolariTickerRow } from './SolariTickerRow';

/**
 * The dedicated iPad treatment for the Welcome screen (behind `USE_WELCOME_V2`,
 * tablet only — see WelcomeScreen.tsx). A self-contained editorial "stage":
 * a centered, width-capped column, a recessed Solari housing sized from the
 * stage's own measured width (not the ticker row's phone/compact presets), a
 * faint ambient backdrop behind it, and a choreographed entrance — all
 * independent of the phone layout's existing `Animated`-based reveal, which
 * this component does not touch or share state with.
 */

export const WELCOME_V2_STAGE_MAX_WIDTH = 720;
export const WELCOME_V2_CTA_MAX_WIDTH = 400;
export const WELCOME_V2_CTA_HEIGHT = 64;

const BEZEL_PADDING = 16;
const TILE_GAP = 6;
/** A tile reads better taller than it is wide — this is `SolariTickerRow`'s own built-in ratio (44/28), reused here for the housing's dynamically-sized tiles. */
const TILE_HEIGHT_RATIO = 44 / 28;
const TILE_MIN_WIDTH = 32;

const REDUCED_MOTION_FADE_MS = 220;

/** Entrance timeline, ms from mount — see the task spec's own choreography table. */
const T_BACKDROP = 0;
const BACKDROP_FADE_MS = 450;
const T_HEADLINE = 120;
const LETTER_STAGGER_MS = 35;
const LETTER_DURATION_MS = 340;
const HEADLINE_TEXT = 'Better';
const T_BOARD = 360;
const BOARD_DURATION_MS = 320;
const T_WORDMARK = 620;
const WORDMARK_DURATION_MS = 380;
const T_TAGLINE = 780;
const WORD_STAGGER_MS = 65;
const WORD_DURATION_MS = 260;
const T_CTA = 1050;
const CTA_SHEEN_DELAY_MS = 300;
const CTA_SHEEN_DURATION_MS = 650;

const CTA_PRESS_SCALE = 0.965;

export type WelcomeHeroTabletProps = {
  onStart: () => void;
  supportingLine: string;
  reducedMotion: boolean;
  words: readonly string[];
  errorMessage?: string | null;
  isScreenFocused?: boolean;
};

export function WelcomeHeroTablet({
  errorMessage = null,
  isScreenFocused = true,
  onStart,
  reducedMotion,
  supportingLine,
  words,
}: WelcomeHeroTabletProps) {
  const [stageSize, setStageSize] = useState<{ height: number; width: number } | null>(null);
  const onStageLayout = useCallback((event: LayoutChangeEvent) => {
    const { height, width }: LayoutRectangle = event.nativeEvent.layout;
    setStageSize((current) => (current && current.width === width && current.height === height ? current : { height, width }));
  }, []);

  const columnCount = useMemo(() => words.reduce((max, word) => Math.max(max, word.length), 1), [words]);
  const tileWidth = stageSize
    ? Math.max(TILE_MIN_WIDTH, (stageSize.width - BEZEL_PADDING * 2 - TILE_GAP * (columnCount - 1)) / columnCount)
    : TILE_MIN_WIDTH;
  const tileHeight = Math.round(tileWidth * TILE_HEIGHT_RATIO);
  const tileFontSize = Math.round(tileWidth * 0.68);

  // --- Entrance choreography -------------------------------------------------
  // One shared "clock" (0 → total timeline length, ms) drives every per-item
  // stagger (headline letters, tagline words) via `interpolate` against each
  // item's own start offset — the standard way to stagger an arbitrary-length
  // list without a hook count that varies between renders (the letters/words
  // arrays are plain children, each with its own single `useAnimatedStyle`;
  // see `AnimatedLetter`/`AnimatedWord` below). Single-item stages (backdrop,
  // board, wordmark, CTA) each get their own independent shared value instead,
  // since they don't need this staggering.
  const taglineWords = useMemo(() => supportingLine.split(' ').filter(Boolean), [supportingLine]);
  const timelineEndMs = T_TAGLINE + (Math.max(0, taglineWords.length - 1) * WORD_STAGGER_MS) + WORD_DURATION_MS;
  const elapsedMs = useSharedValue(reducedMotion ? timelineEndMs : 0);

  const backdrop = useSharedValue(reducedMotion ? 1 : 0);
  const board = useSharedValue(reducedMotion ? 1 : 0);
  const wordmark = useSharedValue(reducedMotion ? 1 : 0);
  const cta = useSharedValue(reducedMotion ? 1 : 0);
  const ctaSheen = useSharedValue(0);
  const waveformPhase = useSharedValue(0);
  // Classic `Animated.Value`, not Reanimated — matching WelcomeScreen's own
  // phone Start button exactly, and specifically because mutating a
  // Reanimated shared value directly inside an inline `onPressIn`/`onPressOut`
  // JSX prop (rather than inside a `useEffect`, Reanimated's one escape hatch
  // the React Compiler lint rule already accepts elsewhere in this codebase —
  // see ActionButton.tsx's own `pressT.value` assignment) trips the compiler's
  // `react-hooks/immutability` rule.
  const [ctaPress] = useState(() => new RNAnimated.Value(1));

  useEffect(() => {
    if (reducedMotion) {
      // Clean, flat fade — no stagger, no ambient waveform, no sheen.
      backdrop.value = withTiming(1, { duration: REDUCED_MOTION_FADE_MS });
      board.value = withTiming(1, { duration: REDUCED_MOTION_FADE_MS });
      wordmark.value = withTiming(1, { duration: REDUCED_MOTION_FADE_MS });
      cta.value = withTiming(1, { duration: REDUCED_MOTION_FADE_MS });
      return;
    }

    backdrop.value = withDelay(T_BACKDROP, withTiming(1, { duration: BACKDROP_FADE_MS, easing: Easing.out(Easing.cubic) }));
    elapsedMs.value = withTiming(timelineEndMs, { duration: timelineEndMs, easing: Easing.linear });
    board.value = withDelay(T_BOARD, withTiming(1, { duration: BOARD_DURATION_MS, easing: Easing.out(Easing.cubic) }));
    wordmark.value = withDelay(T_WORDMARK, withTiming(1, { duration: WORDMARK_DURATION_MS, easing: Easing.out(Easing.cubic) }));
    cta.value = withDelay(T_CTA, withSpring(1, { damping: 24, stiffness: 260 }));
    ctaSheen.value = withDelay(T_CTA + CTA_SHEEN_DELAY_MS, withTiming(1, { duration: CTA_SHEEN_DURATION_MS, easing: Easing.inOut(Easing.cubic) }));
    waveformPhase.value = withRepeat(withTiming(Math.PI * 2, { duration: 9000, easing: Easing.linear }), -1, false);
    // Intentionally run once per mount — a later re-measure (rotation, font
    // scale) must not replay the whole entrance, matching the phone layout's
    // own documented contract for the same situation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reducedMotion]);

  const backdropStyle = useAnimatedStyle(() => ({ opacity: backdrop.value }));
  const boardStyle = useAnimatedStyle(() => ({
    opacity: board.value,
    transform: [{ scale: interpolate(board.value, [0, 1], [0.97, 1]) }],
  }));
  const wordmarkStyle = useAnimatedStyle(() => ({
    opacity: wordmark.value,
    letterSpacing: interpolate(wordmark.value, [0, 1], [2.5, -1]),
    transform: [{ translateY: interpolate(wordmark.value, [0, 1], [20, 0]) }],
  }));
  const ctaWrapStyle = useAnimatedStyle(() => ({
    opacity: cta.value,
    transform: [{ translateY: interpolate(cta.value, [0, 1], [16, 0]) }],
  }));
  const ctaSheenStyle = useAnimatedStyle(() => ({
    opacity: interpolate(ctaSheen.value, [0, 0.15, 0.85, 1], [0, 1, 1, 0], Extrapolation.CLAMP),
    transform: [{ translateX: interpolate(ctaSheen.value, [0, 1], [-220, 220]) }, { rotate: '18deg' }],
  }));

  return (
    <View onLayout={onStageLayout} style={[styles.stage, { maxWidth: WELCOME_V2_STAGE_MAX_WIDTH }]} testID="welcome-tablet-column">
      {stageSize && (
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, backdropStyle]}>
          <AmbientBackdrop height={stageSize.height} phase={waveformPhase} width={stageSize.width} />
        </Animated.View>
      )}

      <View style={styles.heroColumn}>
        <View style={styles.headlineRow} testID="welcome-hero">
          {HEADLINE_TEXT.split('').map((char, index) => (
            <AnimatedLetter char={char} elapsedMs={elapsedMs} key={`${char}-${index}`} startMs={T_HEADLINE + index * LETTER_STAGGER_MS} />
          ))}
        </View>

        <Animated.View style={[styles.boardHousing, boardStyle]} testID="welcome-tablet-board-housing">
          <SolariTickerRow
            compact
            intervalMs={2200}
            isScreenFocused={isScreenFocused}
            reducedMotion={reducedMotion}
            tileGap={TILE_GAP}
            tileHeight={tileHeight}
            tileWidth={tileWidth}
            fontSize={tileFontSize}
            words={words}
          />
        </Animated.View>
      </View>

      <View style={styles.footerColumn}>
        <Animated.Text style={[styles.wordmark, wordmarkStyle]}>DropMic</Animated.Text>
        <View style={styles.taglineRow}>
          {taglineWords.map((word, index) => (
            <AnimatedWord elapsedMs={elapsedMs} isLast={index === taglineWords.length - 1} key={`${word}-${index}`} startMs={T_TAGLINE + index * WORD_STAGGER_MS} word={word} />
          ))}
        </View>
        {errorMessage && (
          <Text accessibilityRole="alert" style={styles.errorText}>{errorMessage}</Text>
        )}

        <Animated.View style={[styles.ctaWrap, ctaWrapStyle]}>
          <RNAnimated.View style={{ transform: [{ scale: ctaPress }] }}>
          <Pressable
            accessibilityLabel="Start"
            accessibilityRole="button"
            hitSlop={spacing.sm}
            onPress={onStart}
            onPressIn={() => {
              RNAnimated.timing(ctaPress, { duration: 80, toValue: CTA_PRESS_SCALE, useNativeDriver: true }).start();
            }}
            onPressOut={() => {
              RNAnimated.timing(ctaPress, { duration: 100, toValue: 1, useNativeDriver: true }).start();
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
            }}
            style={styles.startButton}>
            <View style={styles.ctaSheenMask}>
              <Animated.View style={[styles.ctaSheen, ctaSheenStyle]} />
            </View>
            <Text style={styles.startButtonLabel}>Start</Text>
            <Text style={styles.startButtonChevron}>→</Text>
          </Pressable>
          </RNAnimated.View>
        </Animated.View>
      </View>
    </View>
  );
}

function AnimatedLetter({ char, elapsedMs, startMs }: { char: string; elapsedMs: SharedValue<number>; startMs: number }) {
  const style = useAnimatedStyle(() => {
    const progress = interpolate(elapsedMs.value, [startMs, startMs + LETTER_DURATION_MS], [0, 1], Extrapolation.CLAMP);
    return { opacity: progress, transform: [{ translateY: interpolate(progress, [0, 1], [32, 0]) }] };
  });
  return <Animated.Text style={[styles.headlineLetter, style]}>{char === ' ' ? ' ' : char}</Animated.Text>;
}

function AnimatedWord({ elapsedMs, isLast, startMs, word }: { elapsedMs: SharedValue<number>; isLast: boolean; startMs: number; word: string }) {
  const style = useAnimatedStyle(() => {
    const progress = interpolate(elapsedMs.value, [startMs, startMs + WORD_DURATION_MS], [0, 1], Extrapolation.CLAMP);
    return { opacity: isLast ? interpolate(progress, [0, 1], [0, 0.95]) : progress, transform: [{ translateY: interpolate(progress, [0, 1], [12, 0]) }] };
  });
  return <Animated.Text style={[styles.supportingLine, isLast && styles.supportingLineLast, style]}>{word}</Animated.Text>;
}

/** The radial studio spotlight behind the Solari board and a faint, continuously
 * drifting acoustic horizon line beneath it — purely decorative, `pointerEvents="none"`
 * (set by the caller), and entirely skipped when `waveformPhase` never starts moving
 * (the reduced-motion branch above never schedules its `withRepeat`, so it just draws
 * one still frame at phase 0 — a flat, static line rather than an animated one). */
function AmbientBackdrop({ height, phase, width }: { height: number; phase: SharedValue<number>; width: number }) {
  const glowCenterX = width / 2;
  const glowCenterY = Math.min(height * 0.34, 260);
  const glowRadius = Math.max(width, 240) * 0.55;

  // Same convention as PostRecordWaveformPlayer's own waveform: a plain
  // worklet function building a fresh Skia path every frame, wrapped in
  // `useDerivedValue` so <Path> re-renders on the UI thread whenever `phase`
  // advances — never a mutated long-lived path instance.
  const linePath = useDerivedValue(() => {
    const path = Skia.Path.Make();
    const amplitude = Math.min(10, height * 0.012);
    const baseline = Math.min(height * 0.58, height - 40);
    const steps = 48;
    for (let index = 0; index <= steps; index += 1) {
      const x = (index / steps) * width;
      const y = baseline + Math.sin((index / steps) * Math.PI * 4 + phase.value) * amplitude;
      if (index === 0) {
        path.moveTo(x, y);
      } else {
        path.lineTo(x, y);
      }
    }
    return path;
  });

  return (
    <View style={StyleSheet.absoluteFill}>
      <Canvas style={StyleSheet.absoluteFill}>
        <Circle cx={glowCenterX} cy={glowCenterY} r={glowRadius}>
          <RadialGradient c={vec(glowCenterX, glowCenterY)} colors={['rgba(231, 212, 187, 0.08)', 'rgba(231, 212, 187, 0)']} r={glowRadius} />
        </Circle>
        <Path color="rgba(231, 212, 187, 0.14)" path={linePath} style="stroke" strokeWidth={1.2} />
      </Canvas>
    </View>
  );
}

const styles = StyleSheet.create({
  stage: {
    alignItems: 'center',
    alignSelf: 'center',
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: spacing.xxl,
    width: '100%',
  },
  heroColumn: {
    alignItems: 'center',
    gap: spacing.xxl,
    width: '100%',
  },
  headlineRow: {
    flexDirection: 'row',
  },
  headlineLetter: {
    color: colors.stageText,
    fontFamily: 'Georgia',
    fontSize: 88,
    fontWeight: '700',
    letterSpacing: -2,
    lineHeight: 94,
  },
  boardHousing: {
    alignSelf: 'stretch',
    backgroundColor: colors.boardChassis,
    borderColor: 'rgba(255,255,255,0.08)',
    borderRadius: 16,
    borderTopWidth: 1,
    padding: BEZEL_PADDING,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.35,
    shadowRadius: 24,
  },
  footerColumn: {
    alignItems: 'center',
    gap: spacing.xxl,
    marginTop: spacing.jumbo * 2,
    width: '100%',
  },
  wordmark: {
    color: colors.stageText,
    fontFamily: 'Inter',
    fontSize: 52,
    fontWeight: '800',
  },
  taglineRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    justifyContent: 'center',
    marginTop: -spacing.lg,
  },
  supportingLine: {
    color: 'rgba(248,245,238,0.68)',
    fontFamily: 'Inter',
    fontSize: 20,
    fontWeight: '500',
  },
  supportingLineLast: {
    color: 'rgba(248,245,238,0.95)',
  },
  errorText: {
    color: colors.coral,
    fontFamily: 'Inter',
    fontSize: 15,
    textAlign: 'center',
  },
  ctaWrap: {
    maxWidth: WELCOME_V2_CTA_MAX_WIDTH,
    width: '100%',
  },
  startButton: {
    alignItems: 'center',
    backgroundColor: colors.boardCell,
    borderRadius: radii.pill,
    flexDirection: 'row',
    gap: spacing.sm,
    height: WELCOME_V2_CTA_HEIGHT,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  ctaSheenMask: {
    borderRadius: radii.pill,
    bottom: 0,
    left: 0,
    overflow: 'hidden',
    position: 'absolute',
    right: 0,
    top: 0,
  },
  ctaSheen: {
    backgroundColor: 'rgba(255,255,255,0.45)',
    height: '220%',
    position: 'absolute',
    top: '-60%',
    width: 60,
  },
  startButtonLabel: {
    color: colors.board,
    fontFamily: 'Inter',
    fontSize: 18,
    fontWeight: '600',
  },
  startButtonChevron: {
    color: colors.board,
    fontSize: 18,
    fontWeight: '600',
  },
});
