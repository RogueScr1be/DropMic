import { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, type LayoutChangeEvent } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

import { ActionButtonFlashAccent } from './ActionButtonFlashAccent';
import { ActionButtonRingAccent } from './ActionButtonRingAccent';
import { ElectricBorder } from './ElectricBorder';
import { flashPressScaleAt, FLASH_TOTAL_MS } from './action-button-accents';
import { colors, minimumTouchTarget, radii, spacing, typography } from './theme';

// Skia's declarative React API isn't exercised on web in this app (see
// SolariTransitionOverlay's own web fallback) — the ring accent is purely
// decorative, so skipping it there costs nothing functionally. The
// flash+depress pulse is plain Reanimated (no Skia/Canvas), so it isn't
// gated on this.
const SUPPORTS_SKIA_ACCENTS = Platform.OS !== 'web';

export function ActionButton({
  accessibilityHint,
  compact = false,
  disabled = false,
  electricBorderAccent = false,
  emphasizedBorder = false,
  emphasizedLabel = false,
  flashAccent = false,
  label,
  large = false,
  neonRingAccent = false,
  onDarkSurface = false,
  onPress,
  reducedMotion = false,
  secondary = false,
  testID,
}: {
  accessibilityHint?: string;
  compact?: boolean;
  disabled?: boolean;
  /** Traces a thin, jittery, multi-strand orange (`colors.flow`) halo outside the whole button — a stronger, more electric-feeling accent than `neonRingAccent`'s single sweeping trace, for a screen's one primary action. */
  electricBorderAccent?: boolean;
  emphasizedBorder?: boolean;
  /**
   * Bumps just the label's font size toward (but not all the way to) the
   * `large` variant's — for a secondary action a screen wants read as
   * clearly as its primary CTA's text, without taking on `large`'s own
   * taller/bolder button shape, which would flatten the two into the same
   * visual weight and lose the secondary/primary hierarchy.
   */
  emphasizedLabel?: boolean;
  /** A quick, periodic white flash across the whole button — draws the eye to the primary action. */
  flashAccent?: boolean;
  label: string;
  /** A taller button with bigger label text — for a screen that wants this as its clear visual anchor. */
  large?: boolean;
  /** Traces a thin neon ring from the top of the button around both sides, meeting at the bottom — draws the eye to this button. */
  neonRingAccent?: boolean;
  /**
   * `secondary`'s label defaults to `colors.ink` — correct everywhere else
   * this is used, where a secondary button sits on this app's light cream
   * surface, but unreadably dark-on-dark on a translucent glass panel (see
   * SettingsSheet). Swaps just the label/border to legible light tones;
   * never changes `secondary`'s transparent fill.
   */
  onDarkSurface?: boolean;
  onPress: () => void;
  reducedMotion?: boolean;
  secondary?: boolean;
  testID?: string;
}) {
  const [size, setSize] = useState<{ height: number; width: number } | null>(null);
  const showRingAccent = SUPPORTS_SKIA_ACCENTS && !reducedMotion && !disabled && neonRingAccent && size !== null;
  const showElectricBorderAccent = SUPPORTS_SKIA_ACCENTS && !reducedMotion && !disabled && electricBorderAccent && size !== null;
  const showFlashAccent = !reducedMotion && !disabled && flashAccent;
  const radius = large ? radii.lg : radii.md;

  // Its own timeline (not shared with ActionButtonFlashAccent's) — both run
  // the exact same `withRepeat(withTiming(FLASH_TOTAL_MS, ...))` starting in
  // the same commit, so the depress and the glow stay in step without
  // threading a shared value as a prop between two independent components.
  const pressT = useSharedValue(0);
  useEffect(() => {
    if (showFlashAccent) {
      pressT.value = withRepeat(withTiming(FLASH_TOTAL_MS, { duration: FLASH_TOTAL_MS, easing: Easing.linear }), -1, false);
    } else {
      pressT.value = 0;
    }
  }, [pressT, showFlashAccent]);
  const pressScaleStyle = useAnimatedStyle(() => ({ transform: [{ scale: showFlashAccent ? flashPressScaleAt(pressT.value) : 1 }] }));

  function onLayout(event: LayoutChangeEvent) {
    const { height, width } = event.nativeEvent.layout;
    setSize((previous) => (previous && previous.height === height && previous.width === width ? previous : { height, width }));
  }

  return (
    <Animated.View style={[compact ? styles.compactWrapper : styles.wrapper, pressScaleStyle]}>
      <Pressable
        accessibilityHint={accessibilityHint}
        accessibilityLabel={label}
        accessibilityRole="button"
        accessibilityState={{ disabled }}
        disabled={disabled}
        onLayout={onLayout}
        onPress={onPress}
        testID={testID}
        style={({ pressed }) => [
          styles.button,
          compact && styles.compact,
          large && styles.large,
          secondary && styles.secondary,
          secondary && onDarkSurface && styles.secondaryOnDark,
          !secondary && onDarkSurface && styles.primaryOnDark,
          emphasizedBorder && styles.emphasizedBorder,
          pressed && styles.pressed,
          disabled && styles.disabled,
        ]}>
        <Text maxFontSizeMultiplier={1.5} style={[styles.label, emphasizedLabel && styles.labelEmphasized, large && styles.labelLarge, secondary && styles.secondaryLabel, secondary && onDarkSurface && styles.secondaryLabelOnDark, !secondary && onDarkSurface && styles.primaryLabelOnDark]}>{label}</Text>
        {showRingAccent && size && <ActionButtonRingAccent height={size.height} radius={radius} width={size.width} />}
        {showElectricBorderAccent && size && (
          <ElectricBorder borderRadius={radius} chaos={0.5} color={colors.flow} height={size.height} outset={6} spread={0.6} strands={3} thickness={2.4} width={size.width} />
        )}
        {showFlashAccent && <ActionButtonFlashAccent radius={radius} />}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrapper: { width: '100%' },
  compactWrapper: { flex: 1 },
  button: { alignItems: 'center', backgroundColor: colors.ink, borderColor: colors.ink, borderRadius: radii.md, borderWidth: 1, justifyContent: 'center', minHeight: 60, paddingHorizontal: spacing.xl, width: '100%' },
  compact: { flex: 1, minHeight: minimumTouchTarget, width: undefined },
  large: { borderRadius: radii.lg, minHeight: 80, paddingHorizontal: spacing.xxl },
  secondary: { backgroundColor: 'transparent', borderColor: colors.border },
  emphasizedBorder: { borderColor: colors.inkStrong },
  label: { color: colors.white, textAlign: 'center', ...typography.label },
  // Just under `labelLarge`'s 22px/900 — deliberately not equal, so a
  // secondary action emphasized this way still reads as secondary next to
  // the real primary CTA, only closer to it than the default 14px label.
  labelEmphasized: { fontSize: 19, fontWeight: '800', letterSpacing: 0.2 },
  labelLarge: { fontSize: 22, fontWeight: '900', letterSpacing: 0.4 },
  secondaryLabel: { color: colors.ink },
  secondaryOnDark: { borderColor: 'rgba(255, 255, 255, 0.5)' },
  secondaryLabelOnDark: { color: colors.white },
  // The primary button's fill is `colors.ink`, close enough in lightness to
  // Stage Mode's `colors.stage` backdrop that it barely reads as a distinct
  // shape there — invert to a bright fill instead, like a stage spotlight.
  primaryOnDark: { backgroundColor: colors.stageText, borderColor: colors.stageText },
  primaryLabelOnDark: { color: colors.stage },
  pressed: { opacity: 0.72 },
  disabled: { opacity: 0.45 },
});
