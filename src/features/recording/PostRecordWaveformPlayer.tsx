import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Canvas, Path, Skia, type SkSize } from '@shopify/react-native-skia';
import { useDerivedValue, useSharedValue } from 'react-native-reanimated';

import { ActionButton } from '@/ui/ActionButton';
import { colors, radii, spacing } from '@/ui/theme';

import { TAKE_WAVEFORM_BAR_COUNT, formatPlaybackTime, fractionFromTouch, neutralBars, playedBarCount } from './take-waveform';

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
  onSeek,
  positionSeconds,
}: {
  bars: readonly number[] | null;
  durationSeconds: number;
  isPlaying: boolean;
  onPause: () => void;
  onPlay: () => void;
  /** Called once, on release, with the chosen position in seconds. */
  onSeek?: (seconds: number) => void;
  positionSeconds: number;
}) {
  const levels = bars && bars.length === TAKE_WAVEFORM_BAR_COUNT ? bars : neutralBars();
  const [scrubFraction, setScrubFraction] = useState<number | null>(null);
  const laneWidth = useRef(0);
  const lastTickBar = useRef(-1);
  const shownPosition = scrubFraction === null ? positionSeconds : scrubFraction * durationSeconds;
  const played = playedBarCount(shownPosition, durationSeconds);

  const updateScrub = (event: GestureResponderEvent) => {
    const fraction = fractionFromTouch(event.nativeEvent.locationX, laneWidth.current);
    setScrubFraction(fraction);
    const bar = Math.floor(fraction * TAKE_WAVEFORM_BAR_COUNT);
    if (bar !== lastTickBar.current) {
      lastTickBar.current = bar;
      void Haptics.selectionAsync().catch(() => undefined);
    }
  };
  const finishScrub = (event: GestureResponderEvent) => {
    const fraction = fractionFromTouch(event.nativeEvent.locationX, laneWidth.current);
    setScrubFraction(null);
    lastTickBar.current = -1;
    if (durationSeconds > 0) {
      onSeek?.(fraction * durationSeconds);
    }
  };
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
    const barCount = 36;
    const barWidth = 3;
    const barGap = 3.5;
    const minBarHeight = 4;
    const maxBarHeight = 34;
    const rowWidth = barCount * barWidth + (barCount - 1) * barGap;
    const startX = Math.max(0, (width - rowWidth) / 2);
    levels.forEach((level, index) => {
      if ((index < playedCount.value) !== wantPlayed) {
        return;
      }
      const barHeight = Math.min(height, minBarHeight + level * (maxBarHeight - minBarHeight));
      const x = startX + index * (barWidth + barGap);
      path.addRRect(Skia.RRectXY(Skia.XYWHRect(x, (height - barHeight) / 2, barWidth, barHeight), barWidth / 2, barWidth / 2));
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
      <View
        accessibilityHint="Touch and drag to choose where playback starts"
        accessibilityLabel="Playback position"
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        accessibilityRole="adjustable"
        accessibilityValue={{ text: `${formatPlaybackTime(shownPosition)} of ${formatPlaybackTime(durationSeconds)}` }}
        onAccessibilityAction={(event) => {
          const step = event.nativeEvent.actionName === 'increment' ? 5 : -5;
          onSeek?.(Math.min(durationSeconds, Math.max(0, shownPosition + step)));
        }}
        onLayout={(event: LayoutChangeEvent) => { laneWidth.current = event.nativeEvent.layout.width; }}
        onResponderGrant={updateScrub}
        onResponderMove={updateScrub}
        onResponderRelease={finishScrub}
        onResponderTerminate={() => { setScrubFraction(null); lastTickBar.current = -1; }}
        onStartShouldSetResponder={() => Boolean(onSeek) && durationSeconds > 0}
        style={styles.waveform}
        testID="post-record-scrubber">
        <Canvas onSize={canvasSize} style={StyleSheet.absoluteFill}>
          <Path color="rgba(245,239,230,0.18)" path={unplayedPath} />
          <Path color={colors.onAir} path={playedPath} />
        </Canvas>
      </View>
      <Text maxFontSizeMultiplier={1.3} style={styles.time}>
        {formatPlaybackTime(shownPosition)} / {formatPlaybackTime(durationSeconds)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    alignItems: 'center',
    backgroundColor: 'rgba(20,23,31,0.78)',
    borderColor: colors.borderHairline,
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
