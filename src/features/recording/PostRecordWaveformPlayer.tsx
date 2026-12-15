import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';
import { Canvas, Path, Skia, type SkSize } from '@shopify/react-native-skia';
import { useDerivedValue, useSharedValue } from 'react-native-reanimated';

import { ActionButton } from '@/ui/ActionButton';
import { colors, radii, spacing } from '@/ui/theme';

import { TAKE_WAVEFORM_BAR_COUNT, formatPlaybackTime, neutralBars, playedBarCount, secondsForFraction } from './take-waveform';

const BAR_WIDTH = 3;
const BAR_GAP = 3.5;
const MAX_BAR_HEIGHT = 34;
const MIN_BAR_HEIGHT = 4;
// A finished drag's onSeek() already moved the real player, but the status
// poll that would reflect it back into `positionSeconds` can lag a beat —
// hold the dragged value on screen until either the real position catches
// up or this much time passes, so the bar never visibly snaps backward.
const SCRUB_SETTLE_TIMEOUT_MS = 400;
const SCRUB_SETTLE_TOLERANCE_SECONDS = 0.5;
const ACCESSIBILITY_SEEK_STEP_SECONDS = 2;

/**
 * Post-record review's compact player: a play/pause control, a bar waveform
 * drawn from the levels captured while this take was recorded (flat neutral
 * bars when they were not captured), the already-played bars filled in navy,
 * and an elapsed / total readout. The waveform itself is also the scrubber —
 * dragging anywhere across it seeks to that point, live, whether the take is
 * currently playing or paused.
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
  onSeek: (seconds: number) => void;
  positionSeconds: number;
}) {
  const levels = bars && bars.length === TAKE_WAVEFORM_BAR_COUNT ? bars : neutralBars();
  const canvasSize = useSharedValue<SkSize>({ height: 0, width: 0 });

  // While a drag is in flight (or just released), the dragged value drives
  // what's drawn/read — not the real `positionSeconds`, which only catches
  // up once the next status poll lands. Once it does (within tolerance),
  // render picks `positionSeconds` back up on its own below; this effect
  // only guarantees the override eventually clears even if the status poll
  // never lands exactly within tolerance — it re-arms once per new scrub,
  // not on every position tick, so it never fights that render-time check.
  const [scrubSeconds, setScrubSeconds] = useState<number | null>(null);
  useEffect(() => {
    if (scrubSeconds === null) {
      return;
    }
    const timeout = setTimeout(() => setScrubSeconds(null), SCRUB_SETTLE_TIMEOUT_MS);
    return () => clearTimeout(timeout);
  }, [scrubSeconds]);

  const displayPositionSeconds =
    scrubSeconds !== null && Math.abs(positionSeconds - scrubSeconds) >= SCRUB_SETTLE_TOLERANCE_SECONDS
      ? scrubSeconds
      : positionSeconds;
  const played = playedBarCount(displayPositionSeconds, durationSeconds);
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

  // Ref, not state — these handlers close over this once; a width learned
  // after that (the common case: onLayout fires after the first render)
  // must still be visible to them.
  const trackWidthRef = useRef(0);

  // No gesture-state math (dx/dy/velocity) is needed here — just where the
  // touch currently is — so this wires the View's native responder props
  // directly instead of going through PanResponder's dx/dy bookkeeping.
  const seekToEvent = useCallback(
    (event: GestureResponderEvent) => {
      const width = trackWidthRef.current;
      if (!(width > 0) || !(durationSeconds > 0)) {
        return;
      }
      const seconds = secondsForFraction(event.nativeEvent.locationX / width, durationSeconds);
      setScrubSeconds(seconds);
      onSeek(seconds);
    },
    [durationSeconds, onSeek],
  );

  function onTrackLayout(event: LayoutChangeEvent) {
    trackWidthRef.current = event.nativeEvent.layout.width;
  }

  const onAccessibilityAction = useCallback(
    (event: { nativeEvent: { actionName: string } }) => {
      if (event.nativeEvent.actionName === 'increment') {
        onSeek(Math.min(durationSeconds, displayPositionSeconds + ACCESSIBILITY_SEEK_STEP_SECONDS));
      } else if (event.nativeEvent.actionName === 'decrement') {
        onSeek(Math.max(0, displayPositionSeconds - ACCESSIBILITY_SEEK_STEP_SECONDS));
      }
    },
    [displayPositionSeconds, durationSeconds, onSeek],
  );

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
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        accessibilityLabel="Scrub Drop playback"
        accessibilityRole="adjustable"
        accessibilityValue={{ text: `${formatPlaybackTime(displayPositionSeconds)} of ${formatPlaybackTime(durationSeconds)}` }}
        onAccessibilityAction={onAccessibilityAction}
        onLayout={onTrackLayout}
        onMoveShouldSetResponder={() => true}
        onResponderGrant={seekToEvent}
        onResponderMove={seekToEvent}
        onResponderRelease={seekToEvent}
        onStartShouldSetResponder={() => true}
        style={styles.waveform}
        testID="post-record-player-scrubber">
        <Canvas onSize={canvasSize} style={StyleSheet.absoluteFill}>
          <Path color="rgba(17,24,39,0.18)" path={unplayedPath} />
          <Path color={colors.ink} path={playedPath} />
        </Canvas>
      </View>
      <Text maxFontSizeMultiplier={1.3} style={styles.time}>
        {formatPlaybackTime(displayPositionSeconds)} / {formatPlaybackTime(durationSeconds)}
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
  waveform: { borderRadius: radii.sm, flex: 1, height: 40, justifyContent: 'center' },
  time: { color: colors.muted, fontSize: 12, fontVariant: ['tabular-nums'], fontWeight: '600', minWidth: 62, textAlign: 'right' },
});
