import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { SavedTakeOption, SavedTakePlayback } from '@/features/recording/owner-saved-takes';
import { colors, minimumTouchTarget, radii, spacing, typography } from '@/ui/theme';

/**
 * Presentation-only Take 1 / Take 2 selector. Ownership, hydration, audio
 * availability, and playback live in the owner-scoped controller; this view
 * receives safe view data and callbacks only.
 */
export type TakeSelectorModel = {
  takes: SavedTakeOption[];
  hydrating: boolean;
  selectedTakeId: string | null;
  playback: SavedTakePlayback;
  onSelect: (id: string) => void;
  onPlay: (id: string) => void;
  onStop: () => void;
};

export function takeSelectorStatus(model: Pick<TakeSelectorModel, 'hydrating' | 'playback' | 'takes'>, label: string | null) {
  if (model.hydrating) return 'Loading your saved takes…';
  if (model.takes.length === 0) return 'Your saved takes are not on this device.';
  const { state } = model.playback;
  if (state === 'unavailable') return `${label ?? 'This take'} is no longer on this device.`;
  if (state === 'error') return `${label ?? 'This take'} could not play. Try again.`;
  if (state === 'loading') return `Starting ${label ?? 'take'}…`;
  if (state === 'playing') return `Playing ${label ?? 'take'}.`;
  return null;
}

export function TakeSelector({ model }: { model: TakeSelectorModel }) {
  const ordered = [...model.takes].sort((a, b) => a.order - b.order);
  const selected = ordered.find((take) => take.id === model.selectedTakeId) ?? null;
  const isPlaying = Boolean(selected && model.playback.takeId === selected.id && (model.playback.state === 'playing' || model.playback.state === 'loading'));
  const selectedUnavailable = Boolean(selected && !selected.audioAvailable);
  const status = selectedUnavailable
    ? `${selected?.label} is no longer on this device. Its scores are still saved.`
    : takeSelectorStatus(model, selected?.label ?? null);
  const playDisabled = !selected || model.hydrating || selectedUnavailable;

  return (
    <View accessibilityLabel="Listen to your takes" style={styles.container} testID="take-selector">
      <Text accessibilityRole="header" style={styles.title}>Listen back</Text>
      {ordered.length > 0 && (
        <View accessibilityRole="tablist" style={styles.segments}>
          {ordered.map((take) => {
            const active = take.id === model.selectedTakeId;
            return (
              <Pressable
                accessibilityHint="Selects this take for playback"
                accessibilityLabel={take.audioAvailable
                  ? `${take.label}, ${take.durationSeconds} seconds`
                  : `${take.label}, recording unavailable on this device`}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                key={take.id}
                onPress={() => model.onSelect(take.id)}
                style={[styles.segment, active && styles.segmentActive]}
                testID={`take-option-${take.order}`}>
                <Text maxFontSizeMultiplier={2} style={[styles.segmentLabel, active && styles.segmentLabelActive]}>{take.label}</Text>
                <Text maxFontSizeMultiplier={2} style={[styles.segmentMeta, active && styles.segmentMetaActive]}>
                  {take.audioAvailable ? `${take.durationSeconds}s` : 'Unavailable'}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}
      <Pressable
        accessibilityLabel={selected ? `${isPlaying ? 'Stop' : 'Play'} ${selected.label}` : 'Play take'}
        accessibilityHint={selectedUnavailable ? 'This recording is no longer on this device' : undefined}
        accessibilityRole="button"
        accessibilityState={{ disabled: playDisabled }}
        disabled={playDisabled}
        onPress={() => {
          if (!selected) return;
          if (isPlaying) model.onStop();
          else model.onPlay(selected.id);
        }}
        style={[styles.play, playDisabled && styles.disabled]}
        testID="take-selector-play">
        <Text maxFontSizeMultiplier={2} style={styles.playText}>
          {selected ? `${isPlaying ? 'Stop' : 'Play'} ${selected.label}` : 'Play take'}
        </Text>
      </Pressable>
      {status && <Text accessibilityLiveRegion="polite" style={styles.status}>{status}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { backgroundColor: colors.surfaceMuted, borderRadius: radii.md, gap: spacing.md, padding: spacing.lg },
  title: { color: colors.textPrimary, ...typography.label },
  segments: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  segment: {
    alignItems: 'center',
    borderColor: colors.border,
    borderRadius: radii.md,
    borderWidth: 1,
    flexGrow: 1,
    justifyContent: 'center',
    minHeight: minimumTouchTarget,
    minWidth: 110,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  segmentActive: { backgroundColor: colors.textPrimary, borderColor: colors.textPrimary },
  segmentLabel: { color: colors.textPrimary, fontSize: 15, fontWeight: '800' },
  segmentLabelActive: { color: colors.textInverse },
  segmentMeta: { color: colors.muted, fontSize: 12, marginTop: 2 },
  segmentMetaActive: { color: colors.textInverse },
  play: { alignItems: 'center', backgroundColor: colors.coral, borderRadius: radii.md, justifyContent: 'center', minHeight: minimumTouchTarget, paddingHorizontal: spacing.lg },
  playText: { color: colors.white, fontSize: 15, fontWeight: '900' },
  status: { color: colors.muted, fontSize: 13, lineHeight: 19 },
  disabled: { opacity: 0.45 },
});
