import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Animated as RNAnimated,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
  type LayoutRectangle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';

import { colors, radii, spacing } from '@/ui/theme';
import { SolariTickerRow } from './SolariTickerRow';
import { AmbientBackdrop, AnimatedLetter, AnimatedWord } from './welcome-hero-shared';

/**
 * The dedicated iPhone treatment for the Welcome screen (behind
 * `USE_WELCOME_V2`, phone only — see WelcomeScreen.tsx). Tuned for
 * `375pt`–`430pt` viewports: a vertical composition (hero in the upper-middle,
 * footer pinned to the bottom, the gap between them bridged by the same
 * ambient backdrop the iPad stage uses, just repositioned), a Solari housing
 * sized from the phone's own measured width, and a full-width Start pill —
 * completely independent of `WelcomeHeroTablet` (which has its own centered,
 * width-capped stage) and of the phone layout's pre-V2 `Animated`-based
 * reveal, which this component does not touch or share state with.
 */

const NARROW_WIDTH_BREAKPOINT = 380;
const HEADLINE_FONT_SIZE_NARROW = 48;
const HEADLINE_FONT_SIZE_DEFAULT = 54;
/** How far down the screen the hero sits, as a fraction of window height — the
 * phone layout's own established technique (see WelcomeScreen's own
 * `HERO_TOP_FRACTION`) for the same "upper-middle, not pinned to the very
 * top" placement the task spec asks for. */
const HERO_TOP_FRACTION = 0.28;

const BEZEL_PADDING = 8;
const TILE_GAP = 3;
const TILE_HEIGHT_RATIO = 1.48;
const TILE_FONT_RATIO = 0.72;
const TILE_MIN_WIDTH = 18;

const REDUCED_MOTION_FADE_MS = 220;

/** Entrance timeline, ms from mount — see the task spec's own iPhone choreography table. */
const T_BACKDROP = 0;
const BACKDROP_FADE_MS = 420;
const T_HEADLINE = 100;
const LETTER_STAGGER_MS = 32;
const LETTER_DURATION_MS = 320;
const HEADLINE_TEXT = 'Better';
const T_BOARD = 320;
const BOARD_DURATION_MS = 300;
const T_WORDMARK = 580;
const WORDMARK_DURATION_MS = 340;
const T_TAGLINE = 720;
const WORD_STAGGER_MS = 60;
const WORD_DURATION_MS = 240;
const T_CTA = 980;
const CTA_SHEEN_DELAY_MS = 280;
const CTA_SHEEN_DURATION_MS = 620;

const CTA_PRESS_SCALE = 0.965;
const CTA_HEIGHT = 58;

export type WelcomeHeroPhoneProps = {
  onStart: () => void;
  supportingLine: string;
  reducedMotion: boolean;
  words: readonly string[];
  errorMessage?: string | null;
  isScreenFocused?: boolean;
};

export function WelcomeHeroPhone({
  errorMessage = null,
  isScreenFocused = true,
  onStart,
  reducedMotion,
  supportingLine,
  words,
}: WelcomeHeroPhoneProps) {
  const insets = useSafeAreaInsets();
  const { height: windowHeight, width: windowWidth } = useWindowDimensions();
  const headlineFontSize = windowWidth < NARROW_WIDTH_BREAKPOINT ? HEADLINE_FONT_SIZE_NARROW : HEADLINE_FONT_SIZE_DEFAULT;

  const [stageSize, setStageSize] = useState<{ height: number; width: number } | null>(null);
  const onStageLayout = useCallback((event: LayoutChangeEvent) => {
    const { height, width }: LayoutRectangle = event.nativeEvent.layout;
    setStageSize((current) => (current && current.width === width && current.height === height ? current : { height, width }));
  }, []);

  const stageWidth = stageSize ? stageSize.width : Math.max(0, windowWidth - spacing.xxl * 2);
  const columnCount = useMemo(() => words.reduce((max, word) => Math.max(max, word.length), 1), [words]);
  const tileWidth = Math.max(TILE_MIN_WIDTH, (stageWidth - BEZEL_PADDING * 2 - TILE_GAP * (columnCount - 1)) / columnCount);
  const tileHeight = Math.round(tileWidth * TILE_HEIGHT_RATIO);
  const tileFontSize = Math.round(tileWidth * TILE_FONT_RATIO);

  // --- Entrance choreography (same clock-driven stagger mechanism as
  // WelcomeHeroTablet — see its own comment for why) -------------------------
  const taglineWords = useMemo(() => supportingLine.split(' ').filter(Boolean), [supportingLine]);
  const timelineEndMs = T_TAGLINE + (Math.max(0, taglineWords.length - 1) * WORD_STAGGER_MS) + WORD_DURATION_MS;
  const elapsedMs = useSharedValue(reducedMotion ? timelineEndMs : 0);

  const backdrop = useSharedValue(reducedMotion ? 1 : 0);
  const board = useSharedValue(reducedMotion ? 1 : 0);
  const wordmark = useSharedValue(reducedMotion ? 1 : 0);
  const cta = useSharedValue(reducedMotion ? 1 : 0);
  const ctaSheen = useSharedValue(0);
  const waveformPhase = useSharedValue(0);
  // Classic `Animated.Value` for the press-scale, not Reanimated — mutating a
  // Reanimated shared value directly inside an inline `onPressIn`/`onPressOut`
  // JSX prop trips the React Compiler's `react-hooks/immutability` rule; see
  // WelcomeHeroTablet's own identical note (and ActionButton.tsx's own
  // useEffect-scoped `pressT.value` assignment, the one escape hatch the
  // compiler already accepts elsewhere in this codebase).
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
    // scale) must not replay the whole entrance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reducedMotion]);

  const backdropStyle = useAnimatedStyle(() => ({ opacity: backdrop.value }));
  const boardStyle = useAnimatedStyle(() => ({
    opacity: board.value,
    transform: [{ scale: interpolate(board.value, [0, 1], [0.97, 1]) }],
  }));
  const wordmarkStyle = useAnimatedStyle(() => ({
    opacity: wordmark.value,
    letterSpacing: interpolate(wordmark.value, [0, 1], [2, -0.8]),
    transform: [{ translateY: interpolate(wordmark.value, [0, 1], [16, 0]) }],
  }));
  const ctaWrapStyle = useAnimatedStyle(() => ({
    opacity: cta.value,
    transform: [{ translateY: interpolate(cta.value, [0, 1], [14, 0]) }],
  }));
  const ctaSheenStyle = useAnimatedStyle(() => ({
    opacity: interpolate(ctaSheen.value, [0, 0.15, 0.85, 1], [0, 1, 1, 0], Extrapolation.CLAMP),
    transform: [{ translateX: interpolate(ctaSheen.value, [0, 1], [-220, 220]) }, { rotate: '18deg' }],
  }));

  return (
    <View onLayout={onStageLayout} style={styles.root} testID="welcome-phone-stage">
      {stageSize && (
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, backdropStyle]}>
          <AmbientBackdrop
            glowCenterYFraction={0.3}
            glowColor="rgba(231, 212, 187, 0.09)"
            height={stageSize.height}
            lineBaselineFraction={0.62}
            phase={waveformPhase}
            width={stageSize.width}
          />
        </Animated.View>
      )}

      <View style={[styles.inner, { paddingBottom: insets.bottom + 16, paddingTop: insets.top + 12 }]}>
        <View style={[styles.heroWrap, { marginTop: windowHeight * HERO_TOP_FRACTION }]}>
          <View style={styles.headlineRow} testID="welcome-hero">
            {HEADLINE_TEXT.split('').map((char, index) => (
              <AnimatedLetter
                char={char}
                durationMs={LETTER_DURATION_MS}
                elapsedMs={elapsedMs}
                key={`${char}-${index}`}
                risePx={24}
                startMs={T_HEADLINE + index * LETTER_STAGGER_MS}
                style={[styles.headlineLetter, { fontSize: headlineFontSize, lineHeight: headlineFontSize + 6 }]}
              />
            ))}
          </View>

          <Animated.View style={[styles.boardHousing, boardStyle]} testID="welcome-phone-board-housing">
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

        <View style={styles.footerWrap}>
          <Animated.Text style={[styles.wordmark, wordmarkStyle]}>DropMic</Animated.Text>
          <View style={styles.taglineRow}>
            {taglineWords.map((word, index) => (
              <AnimatedWord
                durationMs={WORD_DURATION_MS}
                elapsedMs={elapsedMs}
                isLast={index === taglineWords.length - 1}
                key={`${word}-${index}`}
                lastStyle={styles.supportingLineLast}
                risePx={10}
                startMs={T_TAGLINE + index * WORD_STAGGER_MS}
                style={styles.supportingLine}
                word={word}
              />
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
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  inner: {
    flex: 1,
    justifyContent: 'space-between',
    paddingHorizontal: spacing.xl,
  },
  heroWrap: {
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  headlineRow: {
    flexDirection: 'row',
    marginBottom: 14,
  },
  headlineLetter: {
    color: colors.stageText,
    fontFamily: 'Georgia',
    fontWeight: '700',
    letterSpacing: -1.2,
  },
  boardHousing: {
    alignSelf: 'stretch',
    backgroundColor: colors.boardChassis,
    borderColor: 'rgba(255,255,255,0.08)',
    borderRadius: 14,
    borderTopWidth: 1,
    padding: BEZEL_PADDING,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.35,
    shadowRadius: 18,
  },
  footerWrap: {
    alignItems: 'stretch',
    gap: spacing.sm,
  },
  wordmark: {
    color: colors.stageText,
    fontFamily: 'Inter',
    fontSize: 40,
    fontWeight: '800',
  },
  taglineRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
    marginBottom: 6,
    marginTop: 4,
  },
  supportingLine: {
    color: 'rgba(248,245,238,0.68)',
    fontFamily: 'Inter',
    fontSize: 16,
    fontWeight: '500',
  },
  supportingLineLast: {
    color: 'rgba(248,245,238,0.95)',
  },
  errorText: {
    color: colors.coral,
    fontFamily: 'Inter',
    fontSize: 14,
    marginBottom: spacing.xs,
  },
  ctaWrap: {
    width: '100%',
  },
  startButton: {
    alignItems: 'center',
    backgroundColor: colors.boardCell,
    borderRadius: radii.pill,
    flexDirection: 'row',
    gap: spacing.sm,
    height: CTA_HEIGHT,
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
    fontSize: 17,
    fontWeight: '600',
  },
  startButtonChevron: {
    color: colors.board,
    fontSize: 17,
    fontWeight: '600',
  },
});
