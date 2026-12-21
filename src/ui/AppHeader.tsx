import { forwardRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { SettingsIcon } from './SettingsIcon';
import { colors, minimumTouchTarget, spacing, typography } from './theme';

export const AppHeader = forwardRef<View, {
  onBack?: () => void;
  onSettings?: () => void;
  settingsHidden?: boolean;
}>(function AppHeader({
  onBack,
  onSettings,
  settingsHidden = false,
}, settingsButtonRef) {
  return (
    <View accessibilityRole="header" style={styles.header}>
      {onBack ? (
        <Pressable
          accessibilityHint="Returns to the same prompt"
          accessibilityLabel="Back to prompt"
          accessibilityRole="button"
          onPress={onBack}
          style={({ pressed }) => [styles.back, pressed && styles.pressed]}>
          <Text maxFontSizeMultiplier={1.5} style={styles.backArrow}>‹</Text>
          <Text maxFontSizeMultiplier={1.5} style={styles.backText}>Back</Text>
        </Pressable>
      ) : (
        <Text accessibilityRole="header" maxFontSizeMultiplier={1.5} style={styles.brand}>DropMic</Text>
      )}
      {onBack && <Text accessibilityRole="header" maxFontSizeMultiplier={1.5} style={styles.centerBrand}>DropMic</Text>}
      {onSettings && !settingsHidden ? (
        <Pressable
          accessibilityHint="Opens account and app settings"
          accessibilityLabel="Settings"
          accessibilityRole="button"
          onPress={onSettings}
          ref={settingsButtonRef}
          style={({ pressed }) => [styles.settings, pressed && styles.pressed]}>
          <SettingsIcon />
        </Pressable>
      ) : (
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.futureActionSlot} />
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  header: { alignItems: 'center', flexDirection: 'row', minHeight: minimumTouchTarget, position: 'relative' },
  brand: { color: colors.textPrimary, fontFamily: typography.displayFamily, fontSize: 24, fontWeight: '700', letterSpacing: -0.6 },
  centerBrand: { color: colors.textPrimary, fontFamily: typography.displayFamily, fontSize: 21, fontWeight: '700', left: minimumTouchTarget + spacing.sm, position: 'absolute', right: minimumTouchTarget + spacing.sm, textAlign: 'center' },
  back: { alignItems: 'center', flexDirection: 'row', gap: spacing.xs, minHeight: minimumTouchTarget, minWidth: 76, zIndex: 1 },
  backArrow: { color: colors.textPrimary, fontSize: 32, lineHeight: 34 },
  backText: { color: colors.textPrimary, ...typography.label },
  futureActionSlot: { marginLeft: 'auto', minHeight: minimumTouchTarget, width: minimumTouchTarget },
  settings: { alignItems: 'center', justifyContent: 'center', marginLeft: 'auto', minHeight: minimumTouchTarget, minWidth: minimumTouchTarget },
  pressed: { opacity: 0.62 },
});
