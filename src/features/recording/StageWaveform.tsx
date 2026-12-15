import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { Canvas, Path, Skia, type SkSize } from '@shopify/react-native-skia';
import { useDerivedValue, useSharedValue } from 'react-native-reanimated';

import { colors } from '@/ui/theme';

import { normalizeMeteringLevel } from './RecordingIndicator';
import {
  STAGE_WAVEFORM_BAR_COUNT,
  STAGE_WAVEFORM_MAX_HEIGHT,
  emptyWaveformLevels,
  isPeakLevel,
  pushWaveformLevel,
  waveformBarHeight,
} from './stage-waveform';

const BAR_WIDTH = 3.5;
const BAR_GAP = 5;

/**
 * Stage Mode's live level history: a rolling row of mirrored pill bars, one
 * new bar per real recorder metering sample (the recorder reports about five
 * a second), oldest on the left. It only ever draws real samples — silence,
 * paused, or no metering at all lands as the quiet floor, never a simulated
 * voice. Samples go straight into a Reanimated shared value, so a new reading
 * redraws the Skia paths on the UI thread without any React state update.
 */
export function StageWaveform({ live, meteringDb }: { live: boolean; meteringDb: number | null }) {
  const canvasSize = useSharedValue<SkSize>({ height: 0, width: 0 });
  const levels = useSharedValue<number[]>(emptyWaveformLevels());

  useEffect(() => {
    const level = live ? normalizeMeteringLevel(meteringDb) ?? 0 : 0;
    levels.value = pushWaveformLevel(levels.value, level);
  }, [levels, live, meteringDb]);

  const buildPath = (peaks: boolean) => {
    'worklet';
    const path = Skia.Path.Make();
    const { height, width } = canvasSize.value;
    if (width <= 0 || height <= 0) {
      return path;
    }
    const rowWidth = STAGE_WAVEFORM_BAR_COUNT * BAR_WIDTH + (STAGE_WAVEFORM_BAR_COUNT - 1) * BAR_GAP;
    const startX = (width - rowWidth) / 2;
    const centerY = height / 2;
    levels.value.forEach((level, index) => {
      if (isPeakLevel(level) !== peaks) {
        return;
      }
      const barHeight = Math.min(height, waveformBarHeight(level));
      const x = startX + index * (BAR_WIDTH + BAR_GAP);
      path.addRRect(Skia.RRectXY(Skia.XYWHRect(x, centerY - barHeight / 2, BAR_WIDTH, barHeight), BAR_WIDTH / 2, BAR_WIDTH / 2));
    });
    return path;
  };

  const calmPath = useDerivedValue(() => buildPath(false));
  const peakPath = useDerivedValue(() => buildPath(true));

  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.wrap} testID="stage-waveform">
      <Canvas onSize={canvasSize} style={StyleSheet.absoluteFill}>
        {/* Stage Mode's screen is `colors.stage` (navy) — a dark-on-light ink
            fill here would be nearly invisible against it. Light, translucent
            `colors.stageText` reads as a subtle bar against the navy instead. */}
        <Path color="rgba(248,245,238,0.4)" path={calmPath} />
        <Path color={colors.live} path={peakPath} />
      </Canvas>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignSelf: 'stretch', height: STAGE_WAVEFORM_MAX_HEIGHT + 8 },
});
