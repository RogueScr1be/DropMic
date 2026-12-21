import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';

import { RECORDING_DURATIONS, type RecordingDuration } from '@/features/recording/recording-machine';
import { ActionButtonRingAccent } from './ActionButtonRingAccent';
import { ElectricBorder } from './ElectricBorder';
import { colors, minimumTouchTarget, radii, spacing, typography } from './theme';

// Same gating ActionButton's own neon ring accent uses — see its comment.
const SUPPORTS_SKIA_ACCENTS = Platform.OS !== 'web';

export function DurationPicker({
  disabled = false,
  large = false,
  onChange,
  onUpgrade,
  plusEnabled = true,
  reducedMotion = false,
  selected,
  stacked = false,
}: {
  disabled?: boolean;
  large?: boolean;
  onChange: (duration: RecordingDuration) => void;
  onUpgrade?: () => void;
  plusEnabled?: boolean;
  reducedMotion?: boolean;
  selected: RecordingDuration;
  stacked?: boolean;
}) {
  const [sizeByDuration, setSizeByDuration] = useState<Partial<Record<RecordingDuration, { height: number; width: number }>>>({});
  // Must match `option`/`optionLarge`'s own borderRadius exactly — a mismatch
  // here is what makes the ring visibly cut across (or fall short of) the
  // option's actual rounded corner.
  const ringRadius = large ? radii.lg : radii.md;

  function onOptionLayout(duration: RecordingDuration, event: LayoutChangeEvent) {
    const { height, width } = event.nativeEvent.layout;
    setSizeByDuration((previous) => {
      const existing = previous[duration];
      if (existing && existing.height === height && existing.width === width) {
        return previous;
      }
      return { ...previous, [duration]: { height, width } };
    });
  }

  return (
    <View accessibilityLabel="Recording duration" accessibilityRole="radiogroup" style={[styles.row, stacked && styles.stacked]} testID="duration-picker">
      {RECORDING_DURATIONS.map((duration) => {
        const isSelected = selected === duration;
        const locked = !plusEnabled && duration !== 30;
        const size = sizeByDuration[duration];
        const showRingAccent = SUPPORTS_SKIA_ACCENTS && !reducedMotion && !disabled && !locked && isSelected && size !== undefined;
        return (
          <Pressable
            aria-checked={isSelected}
            accessibilityHint={locked ? 'Opens DropMic Plus to unlock this duration' : `Sets the Drop to ${duration} seconds`}
            accessibilityLabel={`${duration} seconds`}
            accessibilityRole="radio"
            accessibilityState={{ checked: isSelected, disabled: disabled || locked, selected: isSelected }}
            disabled={disabled}
            key={duration}
            onLayout={(event) => onOptionLayout(duration, event)}
            onPress={() => locked ? onUpgrade?.() : onChange(duration)}
            style={({ pressed }) => [styles.option, large && styles.optionLarge, stacked && styles.stackedOption, isSelected && styles.selected, locked && styles.locked, pressed && styles.pressed, disabled && styles.disabled]}>
            <Text maxFontSizeMultiplier={1.35} style={[styles.number, large && styles.numberLarge, isSelected && styles.selectedText]}>{duration}</Text>
            <Text maxFontSizeMultiplier={1.35} style={[styles.unit, large && styles.unitLarge, isSelected && styles.selectedUnit]}>seconds</Text>
            {locked && <Text style={styles.lockedLabel}>PLUS</Text>}
            {showRingAccent && size && <ActionButtonRingAccent height={size.height} radius={ringRadius} width={size.width} />}
            {showRingAccent && size && (
              <ElectricBorder borderRadius={ringRadius} chaos={0.5} color={colors.flow} height={size.height} outset={5} spread={0.5} strands={3} thickness={2} width={size.width} />
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.sm },
  stacked: { flexDirection: 'column' },
  option: { alignItems: 'center', backgroundColor: colors.surfaceMuted, borderColor: colors.border, borderRadius: radii.md, borderWidth: 1, flex: 1, justifyContent: 'center', minHeight: 88, minWidth: minimumTouchTarget, padding: spacing.sm, position: 'relative' },
  optionLarge: { borderRadius: radii.lg, minHeight: 116, padding: spacing.md },
  stackedOption: { flexDirection: 'row', gap: spacing.sm, minHeight: 58 },
  selected: { backgroundColor: colors.textPrimary, borderColor: colors.textPrimary },
  number: { color: colors.textPrimary, fontFamily: typography.displayFamily, fontSize: 27, fontWeight: '700' },
  numberLarge: { fontSize: 36 },
  unit: { color: colors.muted, fontSize: 11, fontWeight: '800', letterSpacing: 0.3 },
  unitLarge: { fontSize: 14 },
  selectedText: { color: colors.textInverse },
  selectedUnit: { color: colors.textInverse },
  pressed: { opacity: 0.72 },
  disabled: { opacity: 0.55 },
  locked: { opacity: 0.68 },
  lockedLabel: { color: colors.coral, fontSize: 9, fontWeight: '900', letterSpacing: 1, marginTop: 4 },
});
