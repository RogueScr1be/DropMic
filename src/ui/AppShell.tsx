import type { ReactNode } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, spacing } from './theme';
import { responsiveLayout, type ResponsiveLayout } from './responsive';

export function AppShell({
  children,
  header,
  variant = 'light',
}: {
  children: (layout: ResponsiveLayout) => ReactNode;
  header: ReactNode;
  /** 'dark' paints the whole screen in Stage Mode's navy (`colors.stage`) instead of the app's usual cream — used only for the full-bleed countdown/recording screens. */
  variant?: 'light' | 'dark';
}) {
  const { fontScale, height, width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const layout = responsiveLayout({ fontScale, height, insets, width });

  return (
    <SafeAreaView style={[styles.safeArea, variant === 'dark' && styles.safeAreaDark]}>
      <ScrollView
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={[
          styles.scrollContent,
          {
            minHeight: layout.usableHeight,
            paddingHorizontal: layout.horizontalPadding,
          },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        testID="app-shell-scroll">
        <View style={[styles.frame, { maxWidth: layout.contentMaxWidth }]}>
          {header}
          <View style={styles.content} testID="app-shell-content">
            {children(layout)}
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { backgroundColor: colors.background, flex: 1 },
  safeAreaDark: { backgroundColor: colors.stage },
  scrollContent: { flexGrow: 1, paddingBottom: spacing.xxxl, paddingTop: spacing.sm },
  frame: { alignSelf: 'center', flex: 1, width: '100%' },
  content: { flex: 1, paddingTop: spacing.lg },
});
