import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Canvas, Path, Skia, type SkSize } from '@shopify/react-native-skia';
import { useDerivedValue, useSharedValue } from 'react-native-reanimated';

import { ActionButton } from '@/ui/ActionButton';
import { colors, radii, spacing } from '@/ui/theme';

import { TAKE_WAVEFORM_BAR_COUNT, formatPlaybackTime, neutralBars, playedBarCount } from './take-waveform';

const BAR_WIDTH = 3;
const BAR_GAP = 3.5;
const MAX_BAR_HEIGHT = 34;
const MIN_BAR_HEIGHT = 4;

/**
 * Post-record review's compact player: a play/pause control, a bar waveform
 * drawn from the levels captured while this take was recorded (flat neutral
 * bars when they were not captured), the already-played bars filled in navy,
 * and an elapsed / total readout. Presentation only — it plays through the
 * same `onPlay`/`onPause` handlers the plain Play Drop button used.
 */
export function PostRecordWaveformPlayer({
  bars,
  durationSeconds,
  isPlaying,
  onPause,
  onPlay,
  positionSeconds,
}: {
  bars: readonly number[] | null;
  durationSeconds: number;
  isPlaying: boolean;
  onPause: () => void;
  onPlay: () => void;
  positionSeconds: number;
}) {
  const levels = bars && bars.length === TAKE_WAVEFORM_BAR_COUNT ? bars : neutralBars();
  const played = playedBarCount(positionSeconds, durationSeconds);
  const canvasSize = useSharedValue<SkSize>({ height: 0, width: 0 });
  const playedCount = useSharedValue(played);
  useEffect(() => {
    playedCount.value = played;
  }, [played, playedCount]);

  const buildPath = (wantPlayed: boolean) => {
    'worklet';
    const path = Skia.Path.Make();
    const { height, width } = canvasSize.value;
    if (width <= 0 || height <= 0) {
      return path;
    }
    const rowWidth = TAKE_WAVEFORM_BAR_COUNT * BAR_WIDTH + (TAKE_WAVEFORM_BAR_COUNT - 1) * BAR_GAP;
    const startX = Math.max(0, (width - rowWidth) / 2);
    levels.forEach((level, index) => {
      if ((index < playedCount.value) !== wantPlayed) {
        return;
      }
      const barHeight = Math.min(height, MIN_BAR_HEIGHT + level * (MAX_BAR_HEIGHT - MIN_BAR_HEIGHT));
      const x = startX + index * (BAR_WIDTH + BAR_GAP);
      path.addRRect(Skia.RRectXY(Skia.XYWHRect(x, (height - barHeight) / 2, BAR_WIDTH, barHeight), BAR_WIDTH / 2, BAR_WIDTH / 2));
    });
    return path;
  };

  const playedPath = useDerivedValue(() => buildPath(true));
  const unplayedPath = useDerivedValue(() => buildPath(false));

  return (
    <View style={styles.card} testID="post-record-player">
      <View style={styles.playWrap}>
        <ActionButton
          compact
          label={isPlaying ? 'Pause' : 'Play Drop'}
          onPress={isPlaying ? onPause : onPlay}
        />
      </View>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.waveform}>
        <Canvas onSize={canvasSize} style={StyleSheet.absoluteFill}>
          <Path color="rgba(17,24,39,0.18)" path={unplayedPath} />
          <Path color={colors.ink} path={playedPath} />
        </Canvas>
      </View>
      <Text maxFontSizeMultiplier={1.3} style={styles.time}>
        {formatPlaybackTime(positionSeconds)} / {formatPlaybackTime(durationSeconds)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.78)',
    borderColor: 'rgba(17,24,39,0.08)',
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    gap: spacing.md,
    minHeight: 64,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  playWrap: { minWidth: 104 },
  waveform: { borderRadius: radii.sm, flex: 1, height: 40 },
  time: { color: colors.muted, fontSize: 12, fontVariant: ['tabular-nums'], fontWeight: '600', minWidth: 62, textAlign: 'right' },
});
