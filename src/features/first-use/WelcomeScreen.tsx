import { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { USE_WELCOME_V2 } from '@/config/feature-flags';
import { responsiveLayout } from '@/ui/responsive';
import { colors, minimumTouchTarget, radii, spacing, typography } from '@/ui/theme';
import { SolariTickerRow } from './SolariTickerRow';
import { useReducedMotion } from './use-reduced-motion';
import { WelcomeHeroPhone } from './WelcomeHeroPhone';
import { WelcomeHeroTablet } from './WelcomeHeroTablet';

/**
 * The app's first-launch hero. A dark arrival screen ahead of the age gate and
 * recording flow: a large serif headline, a small Solari ticker, DropMic's own
 * title, and one Start button — built on the app's own existing dark navy/warm-cream
 * pair (`colors.board`/`colors.boardCell`, the same tokens the real Solari board's
 * tiles use), not a separate palette invented for this one screen. The Start button
 * is wired straight to `onStart` with nothing gating it — no splash-completion flag,
 * no animation-finished check — so it is tappable the instant this screen renders,
 * even mid-entrance-animation or before the ticker has settled.
 *
 * Entrance choreography (owner-specified): "Better" and the ticker appear alone,
 * vertically centered, then DropMic pops in below them, then the supporting line,
 * then the Start button — and the button's own arrival is what bumps the hero group
 * up into its final resting spot (the same static layout this screen always ends
 * on). DropMic/the supporting line/Start are always mounted (never conditionally
 * rendered) so Start stays genuinely tappable the whole time, matching the
 * no-gating contract above — only their opacity/scale animate in.
 *
 * This is the `USE_WELCOME_V2 = false` fallback only. With the flag on (the
 * default), both tablet and phone render their own dedicated stage instead —
 * `WelcomeHeroTablet`/`WelcomeHeroPhone`, each a self-contained component
 * with its own choreography that shares no state with this one.
 */

export const WELCOME_START_BUTTON_HEIGHT = 56;
export const WELCOME_TICKER_WORDS = [
  'PITCHING',
  'SMALL TALK',
  'DEBATING',
  'INTERVIEWS',
  'PRESENTING',
  'TOASTS',
  'CONVERSATION',
  'CONFIDENCE',
] as const;

/** How far down the screen the headline/ticker sit, as a fraction of window height. */
const HERO_TOP_FRACTION = 0.25;

/** Button press-scale timing — classic `Animated`, not Reanimated's hooks, to match
 * every other animation in this codebase (DropWait, SolariBoard, SolariTickerRow). */
const BUTTON_PRESS_IN_SCALE = 0.97;
const BUTTON_PRESS_IN_DURATION_MS = 80;
const BUTTON_PRESS_OUT_DURATION_MS = 100;

/** Entrance choreography timings — classic `Animated`, same convention as the press
 * scale above. The hold lets the hero sit alone before anything else appears; each
 * later stage pops in after a short stagger from the one before it. */
export const ENTRANCE_HOLD_MS = 500;
export const ENTRANCE_STAGGER_MS = 300;
export const ENTRANCE_POP_DURATION_MS = 260;
export const ENTRANCE_BUMP_DURATION_MS = 380;
const ENTRANCE_POP_FROM_SCALE = 0.85;

export type WelcomeScreenProps = {
  onStart: () => void;
  supportingLine?: string;
  /** Paused (alongside backgrounding and reduced motion) while this screen isn't focused — forwarded to the ticker. Defaults to true for standalone use outside a routed screen. */
  isScreenFocused?: boolean;
  /** Shown above Start when the caller's own persistence (e.g. saving that Welcome was seen) failed — this screen never transitions away on its own while this is set; the caller decides when to clear it (typically on the next attempt). */
  errorMessage?: string | null;
};

export function WelcomeScreen({
  onStart,
  supportingLine = 'Say It With Your Chest.',
  isScreenFocused = true,
  errorMessage = null,
}: WelcomeScreenProps) {
  const reducedMotion = useReducedMotion();
  const [buttonScale] = useState(() => new Animated.Value(1));
  const { fontScale, height: windowHeight, width: windowWidth } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  // `HERO_TOP_FRACTION * windowHeight` plus an unbounded `space-between` gap
  // (below) is tuned for phone aspect ratios — on an iPad's far-squarer
  // screen the same fraction pushes the hero a third of the way down and
  // leaves an enormous dead gap before the bottom section. Both tablet and
  // phone now get their own dedicated `USE_WELCOME_V2` stage (see
  // `WelcomeHeroTablet`/`WelcomeHeroPhone` below); everything in this
  // component below `heroGroup` is only the `USE_WELCOME_V2 = false`
  // fallback for either form factor.
  const layout = responsiveLayout({ fontScale, height: windowHeight, insets, width: windowWidth });

  // Reduced Motion renders the final, settled layout immediately — no hold, no
  // staged pops, no hero bump — matching every other animation in this codebase.
  const [heroHeight, setHeroHeight] = useState<number | null>(null);
  const [dropMicReveal] = useState(() => new Animated.Value(reducedMotion ? 1 : 0));
  const [subtitleReveal] = useState(() => new Animated.Value(reducedMotion ? 1 : 0));
  const [ctaReveal] = useState(() => new Animated.Value(reducedMotion ? 1 : 0));
  const [heroBump] = useState(() => new Animated.Value(reducedMotion ? 1 : 0));
  const entranceStarted = useRef(false);

  const handleHeroLayout = (event: LayoutChangeEvent) => {
    setHeroHeight(event.nativeEvent.layout.height);
  };

  useEffect(() => {
    // Runs once the hero's real height is known (needed to compute how far down
    // to center it) and never again — a later re-measure (rotation, font scale)
    // must not replay the whole entrance.
    if (reducedMotion || heroHeight === null || entranceStarted.current) {
      return;
    }
    entranceStarted.current = true;
    const sequence = Animated.sequence([
      Animated.delay(ENTRANCE_HOLD_MS),
      Animated.timing(dropMicReveal, { duration: ENTRANCE_POP_DURATION_MS, toValue: 1, useNativeDriver: true }),
      Animated.delay(ENTRANCE_STAGGER_MS),
      Animated.timing(subtitleReveal, { duration: ENTRANCE_POP_DURATION_MS, toValue: 1, useNativeDriver: true }),
      Animated.delay(ENTRANCE_STAGGER_MS),
      Animated.parallel([
        Animated.timing(ctaReveal, { duration: ENTRANCE_POP_DURATION_MS, toValue: 1, useNativeDriver: true }),
        Animated.timing(heroBump, { duration: ENTRANCE_BUMP_DURATION_MS, toValue: 1, useNativeDriver: true }),
      ]),
    ]);
    sequence.start();
    return () => sequence.stop();
  }, [ctaReveal, dropMicReveal, heroBump, heroHeight, reducedMotion, subtitleReveal]);

  // The hero's structural resting position is already `HERO_TOP_FRACTION` down
  // the screen (see `content` below); this is the extra downward offset needed
  // to make it APPEAR vertically centered before anything else has appeared,
  // computed from its own measured height rather than a guessed constant.
  // On tablet the whole group is already vertically centered as a flex
  // column (see `contentTablet` below), so there's no pre-settle offset to
  // bump away from.
  const heroCenterOffset =
    layout.isTablet || heroHeight === null ? 0 : Math.max(0, HERO_TOP_FRACTION * windowHeight - heroHeight / 2);
  const heroTranslateY = heroBump.interpolate({ inputRange: [0, 1], outputRange: [heroCenterOffset, 0] });
  const popScale = (reveal: Animated.Value) => reveal.interpolate({ inputRange: [0, 1], outputRange: [ENTRANCE_POP_FROM_SCALE, 1] });
  const popStyle = (reveal: Animated.Value) => ({ opacity: reveal, transform: [{ scale: popScale(reveal) }] });

  const heroGroup = (
    <>
      <Animated.View onLayout={handleHeroLayout} style={[styles.topSection, { transform: [{ translateY: heroTranslateY }] }]} testID="welcome-hero">
        <Text accessibilityRole="header" style={styles.headline}>Better</Text>
        <SolariTickerRow compact isScreenFocused={isScreenFocused} reducedMotion={reducedMotion} words={WELCOME_TICKER_WORDS} />
      </Animated.View>

      <View style={styles.bottomSection}>
        <Animated.Text style={[styles.appTitle, popStyle(dropMicReveal)]}>DropMic</Animated.Text>
        <Animated.Text style={[styles.supportingLine, popStyle(subtitleReveal)]}>{supportingLine}</Animated.Text>
        {errorMessage && (
          <Text accessibilityRole="alert" style={styles.errorText}>{errorMessage}</Text>
        )}
        <Animated.View style={{ alignSelf: 'stretch', opacity: ctaReveal, transform: [{ scale: popScale(ctaReveal) }, { scale: buttonScale }] }}>
          <Pressable
            accessibilityLabel="Start"
            accessibilityRole="button"
            hitSlop={spacing.sm}
            onPress={onStart}
            onPressIn={() => {
              Animated.timing(buttonScale, {
                toValue: BUTTON_PRESS_IN_SCALE,
                duration: BUTTON_PRESS_IN_DURATION_MS,
                useNativeDriver: true,
              }).start();
            }}
            onPressOut={() => {
              Animated.timing(buttonScale, {
                toValue: 1,
                duration: BUTTON_PRESS_OUT_DURATION_MS,
                useNativeDriver: true,
              }).start();
            }}
            style={styles.startButton}>
            <Text style={styles.startButtonLabel}>Start</Text>
          </Pressable>
        </Animated.View>
      </View>
    </>
  );

  if (layout.isTablet) {
    if (USE_WELCOME_V2) {
      return (
        <View style={styles.root}>
          <WelcomeHeroTablet
            errorMessage={errorMessage}
            isScreenFocused={isScreenFocused}
            onStart={onStart}
            reducedMotion={reducedMotion}
            supportingLine={supportingLine}
            words={WELCOME_TICKER_WORDS}
          />
        </View>
      );
    }
    return (
      <View style={styles.root}>
        <View style={styles.contentTablet}>
          <View style={[styles.tabletColumn, { maxWidth: layout.contentMaxWidth }]} testID="welcome-tablet-column">{heroGroup}</View>
        </View>
      </View>
    );
  }

  if (USE_WELCOME_V2) {
    return (
      <View style={styles.root}>
        <WelcomeHeroPhone
          errorMessage={errorMessage}
          isScreenFocused={isScreenFocused}
          onStart={onStart}
          reducedMotion={reducedMotion}
          supportingLine={supportingLine}
          words={WELCOME_TICKER_WORDS}
        />
      </View>
    );
  }

  return (
    <View style={styles.root}>
      <View style={[styles.content, { paddingTop: windowHeight * HERO_TOP_FRACTION }]}>{heroGroup}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    // The app's own dark navy board color, not an invented palette.
    backgroundColor: colors.board,
    flex: 1,
    overflow: 'hidden',
  },
  content: {
    flex: 1,
    justifyContent: 'space-between',
    paddingBottom: spacing.xxxl,
    paddingHorizontal: spacing.xxl,
  },
  // Tablet: centered as one group, bounded gap between hero and bottom
  // section — never the phone layout's unbounded `space-between` stretch.
  contentTablet: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: spacing.xxl,
  },
  tabletColumn: {
    gap: spacing.jumbo * 2,
    width: '100%',
  },
  topSection: {
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  headline: {
    color: colors.boardCell,
    fontFamily: typography.displayFamily,
    fontSize: 48,
    fontWeight: '700',
    letterSpacing: -1,
    lineHeight: 52,
  },
  bottomSection: {
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  appTitle: {
    color: colors.boardCell,
    fontFamily: 'Inter',
    fontSize: 48,
    fontWeight: '800',
    letterSpacing: -1,
  },
  supportingLine: {
    // `bottomSection` is `alignItems: 'flex-start'`, so without an explicit stretch
    // this Text hugs its own content width and can run past the screen edge instead
    // of wrapping. `alignSelf: 'stretch'` constrains it to the row's width so a
    // longer line wraps onto a second line instead of overflowing.
    alignSelf: 'stretch',
    color: colors.boardCellBorder,
    fontFamily: 'Inter',
    fontSize: typography.body.fontSize,
    lineHeight: typography.body.lineHeight,
    marginBottom: spacing.md,
  },
  errorText: {
    alignSelf: 'stretch',
    // Coral, not the app's usual danger red — this screen's own dark navy
    // background is far darker than the light cards danger/dangerSoft are
    // tuned for, and coral is already used for emphasis elsewhere on dark
    // surfaces in this app (e.g. the recording dock's idle dot).
    color: colors.coral,
    fontFamily: 'Inter',
    fontSize: typography.body.fontSize,
    lineHeight: typography.body.lineHeight,
    marginBottom: spacing.md,
  },
  startButton: {
    alignItems: 'center',
    backgroundColor: colors.boardCell,
    borderRadius: radii.pill,
    // 56pt — above the 48pt minimumTouchTarget and the platform 44x44 minimum — and full
    // width, so Start is the single largest, hardest-to-miss touch target on the screen.
    height: WELCOME_START_BUTTON_HEIGHT,
    justifyContent: 'center',
    minHeight: minimumTouchTarget,
  },
  startButtonLabel: {
    color: colors.board,
    fontFamily: 'Inter',
    fontSize: 17,
    fontWeight: '700',
  },
});
