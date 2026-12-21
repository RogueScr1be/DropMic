import { StyleSheet, Text, View } from 'react-native';

import { colors, radii, shadows, spacing, typography } from './theme';

export function PromptCard({ large = false, prompt }: { large?: boolean; prompt: string }) {
  return (
    <View accessibilityLabel={`Speaking prompt: ${prompt}`} style={[styles.card, large && styles.cardLarge]} testID="speaking-prompt">
      <Text accessibilityElementsHidden maxFontSizeMultiplier={1} style={[styles.quote, large && styles.quoteLarge]}>“</Text>
      <Text maxFontSizeMultiplier={1.5} style={[styles.prompt, large && styles.promptLarge]}>{prompt}</Text>
      <Text accessibilityElementsHidden maxFontSizeMultiplier={1} style={[styles.quote, large && styles.quoteLarge, styles.quoteClose]}>”</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.lg, borderWidth: 1, gap: spacing.xs, padding: spacing.xxl, paddingBottom: spacing.xxxl, paddingRight: spacing.xxxl, ...shadows.card },
  cardLarge: { padding: spacing.xxxl, paddingBottom: spacing.jumbo, paddingRight: spacing.jumbo },
  quote: { color: colors.coral, fontFamily: typography.displayFamily, fontSize: 42, height: 27, lineHeight: 42 },
  quoteLarge: { fontSize: 54, height: 34, lineHeight: 54 },
  quoteClose: { alignSelf: 'flex-end' },
  prompt: { color: colors.textPrimary, fontFamily: typography.displayFamily, ...typography.title },
  promptLarge: { fontSize: 30, lineHeight: 38 },
});
