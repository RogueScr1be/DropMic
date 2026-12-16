import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import * as Haptics from 'expo-haptics';

import { colors, spacing, typography } from '@/ui/theme';
import { SolariTickerRow } from './SolariTickerRow';
import { WelcomeStageBackdrop } from './WelcomeStageBackdrop';
import { useReducedMotion } from './use-reduced-motion';
import {
  WELCOME_CTA_HEIGHT,
  WELCOME_CTA_MAX_WIDTH,
  WELCOME_HOUSING_PADDING,
  WELCOME_TAGLINE_WORDS,
  WELCOME_WORD_HOLD_MS,
  welcomeStageWidth,
  welcomeTileSize,
} from './welcome-stage';
import type { WelcomeScreenProps } from './WelcomeScreen';

const HERO_LETTERS = 'Better'.split('');
const OUT = Easing.out(Easing.cubic);

/**
 * iPad Welcome: a centered 720pt stage (hero a little above optical centre), a
 * recessed Solari housing sized to fill the stage exactly, studio lighting, and a
 * staged entrance — letters rise, the board lands, the wordmark and tagline arrive,
 * then Start. Start is always mounted and tappable from the first frame (no gating),
 * matching the classic screen's contract. Reduced Motion renders the settled layout.
 */
export function WelcomeStageV2({
  onStart,
  supportingLine = 'Say It With Your Chest.',
  isScreenFocused = true,
  errorMessage = null,
  words,
}: WelcomeScreenProps & { words: readonly string[] }) {
  const reducedMotion = useReducedMotion();
  const { height: windowHeight, width: windowWidth } = useWindowDimensions();
  const stageWidth = welcomeStageWidth(windowWidth);
  const tileSize = welcomeTileSize(stageWidth);
  const housingHeight = tileSize.height + WELCOME_HOUSING_PADDING * 2;
  const to = reducedMotion ? 1 : 0;

  const [backdropReveal] = useState(() => new Animated.Value(to));
  const [letters] = useState(() => HERO_LETTERS.map(() => new Animated.Value(to)));
  const [housingReveal] = useState(() => new Animated.Value(to));
  const [wordmarkReveal] = useState(() => new Animated.Value(to));
  const [taglineWords] = useState(() => WELCOME_TAGLINE_WORDS.map(() => new Animated.Value(to)));
  const [ctaReveal] = useState(() => new Animated.Value(to));
  const [sheen] = useState(() => new Animated.Value(0));
  const [press] = useState(() => new Animated.Value(1));
  const started = useRef(false);

  useEffect(() => {
    if (reducedMotion || started.current) {
      return;
    }
    started.current = true;
    const rise = (value: Animated.Value, delay: number, duration: number) =>
      Animated.timing(value, { delay, duration, easing: OUT, toValue: 1, useNativeDriver: true });
    const animation = Animated.parallel([
      rise(backdropReveal, 0, 450),
      ...letters.map((value, index) => rise(value, 120 + index * 35, 340)),
      rise(housingReveal, 360, 320),
      rise(wordmarkReveal, 620, 380),
      ...taglineWords.map((value, index) => rise(value, 780 + index * 65, 260)),
      rise(ctaReveal, 1050, 420),
      Animated.timing(sheen, { delay: 1050 + 420 + 300, duration: 650, easing: Easing.inOut(Easing.quad), toValue: 1, useNativeDriver: true }),
    ]);
    animation.start();
    return () => animation.stop();
  }, [backdropReveal, ctaReveal, housingReveal, letters, reducedMotion, sheen, taglineWords, wordmarkReveal]);

  const riseStyle = (value: Animated.Value, distance: number) => ({
    opacity: value,
    transform: [{ translateY: value.interpolate({ inputRange: [0, 1], outputRange: [distance, 0] }) }],
  });

  const ctaWidth = Math.min(WELCOME_CTA_MAX_WIDTH, stageWidth);

  return (
    <View style={styles.root} testID="welcome-stage-v2">
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { opacity: backdropReveal }]}>
        <WelcomeStageBackdrop
          animated={!reducedMotion}
          glowY={windowHeight * 0.42}
          height={windowHeight}
          waveY={windowHeight * 0.42 + housingHeight / 2 + 48}
          width={windowWidth}
        />
      </Animated.View>

      <View style={[styles.stage, { width: stageWidth }]} testID="welcome-stage">
        <View style={styles.heroBlock}>
          <View accessible accessibilityLabel="Better" accessibilityRole="header" style={styles.headlineRow} testID="welcome-hero">
            {HERO_LETTERS.map((letter, index) => (
              <View key={`${letter}-${index}`} style={styles.letterMask}>
                <Animated.Text style={[styles.headline, riseStyle(letters[index], 32)]}>{letter}</Animated.Text>
              </View>
            ))}
          </View>
          <Animated.View
            style={[
              styles.housing,
              { opacity: housingReveal, transform: [{ scale: housingReveal.interpolate({ inputRange: [0, 1], outputRange: [0.97, 1] }) }] },
            ]}
            testID="welcome-housing">
            <SolariTickerRow
              intervalMs={WELCOME_WORD_HOLD_MS}
              isScreenFocused={isScreenFocused}
              reducedMotion={reducedMotion}
              tileSize={tileSize}
              words={words}
            />
          </Animated.View>
        </View>

        <View style={styles.footer}>
          <Animated.Text style={[styles.wordmark, riseStyle(wordmarkReveal, 20)]}>DropMic</Animated.Text>
          <View accessible accessibilityLabel={supportingLine} style={styles.taglineRow}>
            {(supportingLine === 'Say It With Your Chest.' ? [...WELCOME_TAGLINE_WORDS] : supportingLine.split(' ')).map((word, index) => (
              <Animated.Text
                key={`${word}-${index}`}
                style={[styles.tagline, riseStyle(taglineWords[Math.min(index, taglineWords.length - 1)], 12)]}>
                {word}
              </Animated.Text>
            ))}
          </View>
          {errorMessage && <Text accessibilityRole="alert" style={styles.errorText}>{errorMessage}</Text>}
          <Animated.View style={{ opacity: ctaReveal, transform: [{ translateY: ctaReveal.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }, { scale: press }] }}>
            <Pressable
              accessibilityLabel="Start"
              accessibilityRole="button"
              hitSlop={spacing.sm}
              onPress={onStart}
              onPressIn={() => Animated.spring(press, { damping: 28, mass: 0.8, stiffness: 420, toValue: 0.965, useNativeDriver: true }).start()}
              onPressOut={() => {
                void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
                Animated.spring(press, { damping: 28, mass: 0.8, stiffness: 420, toValue: 1, useNativeDriver: true }).start();
              }}
              style={[styles.cta, { width: ctaWidth }]}
              testID="welcome-start">
              <Text style={styles.ctaLabel}>Start  →</Text>
              <Animated.View
                pointerEvents="none"
                style={[styles.sheen, { transform: [{ translateX: sheen.interpolate({ inputRange: [0, 1], outputRange: [-120, ctaWidth + 120] }) }, { rotate: '18deg' }] }]}
              />
            </Pressable>
          </Animated.View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { alignItems: 'center', backgroundColor: '#0B1524', flex: 1, overflow: 'hidden' },
  stage: { flex: 1, justifyContent: 'space-between', paddingBottom: 48, paddingTop: '18%' },
  heroBlock: { gap: spacing.xl },
  headlineRow: { flexDirection: 'row' },
  letterMask: { overflow: 'hidden' },
  headline: {
    color: colors.stageText,
    fontFamily: typography.displayFamily,
    fontSize: 88,
    fontWeight: '700',
    letterSpacing: -2,
    lineHeight: 94,
  },
  housing: {
    alignSelf: 'stretch',
    backgroundColor: '#09111E',
    borderColor: 'rgba(255,255,255,0.08)',
    borderRadius: 16,
    borderWidth: 1,
    elevation: 12,
    padding: WELCOME_HOUSING_PADDING,
    shadowColor: '#000',
    shadowOffset: { height: 12, width: 0 },
    shadowOpacity: 0.35,
    shadowRadius: 24,
  },
  footer: { alignItems: 'center', gap: spacing.sm },
  wordmark: { color: colors.stageText, fontFamily: 'Inter', fontSize: 52, fontWeight: '800', letterSpacing: -1 },
  taglineRow: { columnGap: 6, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', marginBottom: spacing.lg },
  tagline: { color: 'rgba(248,245,238,0.68)', fontFamily: 'Inter', fontSize: 20, fontWeight: '500' },
  errorText: { color: colors.coral, fontFamily: 'Inter', fontSize: typography.body.fontSize, textAlign: 'center' },
  cta: {
    alignItems: 'center',
    backgroundColor: '#F7EED8',
    borderRadius: 999,
    height: WELCOME_CTA_HEIGHT,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  ctaLabel: { color: '#0B1524', fontFamily: 'Inter', fontSize: 18, fontWeight: '600' },
  sheen: { backgroundColor: 'rgba(255,255,255,0.45)', height: WELCOME_CTA_HEIGHT * 2, left: 0, position: 'absolute', top: -WELCOME_CTA_HEIGHT / 2, width: 36 },
});
