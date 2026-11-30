import { Platform, StyleSheet, View } from 'react-native';
import { SymbolView } from 'expo-symbols';

import { colors } from './theme';

const SIZE = 26;
const BADGE_SIZE = 14;

/**
 * The header's Settings affordance: a person silhouette (this app's primary
 * deep-navy `colors.ink` — the same navy as the "Let's Go!" button and the
 * Solari tiles) with a small gear badge (the same `colors.flow` coral/red
 * this app already uses for the duration-picker ring and "Flow: N days"
 * pulse) overlapping its bottom-right, matching the reference icon. Apple
 * ships no single-person "person + gearshape" compound SF Symbol (only the
 * two-person `person.2.badge.gearshape`), so this composes two separate
 * symbols instead of guessing at one that doesn't exist.
 *
 * SF Symbols are iOS-only; other platforms fall back to two plain colored
 * shapes approximating the same silhouette, so the header never renders
 * nothing here.
 */
export function SettingsIcon() {
  if (Platform.OS !== 'ios') {
    return (
      <View style={styles.wrap}>
        <View style={styles.fallbackHead} />
        <View style={styles.fallbackBody} />
        <View style={styles.fallbackBadge} />
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <SymbolView name="person.fill" size={SIZE} tintColor={colors.ink} />
      <SymbolView name="gearshape.fill" size={BADGE_SIZE} style={styles.badge} tintColor={colors.flow} />
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { bottom: -2, position: 'absolute', right: -3 },
  fallbackBadge: { backgroundColor: colors.flow, borderRadius: 4, bottom: -1, height: 8, position: 'absolute', right: -2, width: 8 },
  fallbackBody: { backgroundColor: colors.ink, borderRadius: 7, height: 10, marginTop: 1, width: 18 },
  fallbackHead: { backgroundColor: colors.ink, borderRadius: 6, height: 12, width: 12 },
  wrap: { alignItems: 'center', height: SIZE, justifyContent: 'flex-end', width: SIZE },
});
