import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, radii, spacing } from '@/ui/theme';
import { HoldToCancelLiquidFill } from './HoldToCancelLiquidFill';

const SUPPORTS_SKIA_ACCENTS = Platform.OS !== 'web';

export const HOLD_TO_CANCEL_MS = 1_500;

type HoldToCancelProps = {
  disabled?: boolean;
  /** Lighter border and label for the dark Stage Mode backdrop, where the danger red alone is too low-contrast. */
  onDarkSurface?: boolean;
  onCancel: () => void;
  onHoldStart?: () => void;
  onHoldRelease?: () => void;
  reducedMotion: boolean;
};

export function HoldToCancel({
  disabled = false,
  onCancel,
  onDarkSurface = false,
  onHoldRelease,
  onHoldStart,
  reducedMotion,
}: HoldToCancelProps) {
  const [holding, setHolding] = useState(false);
  const [progress, setProgress] = useState(0);
  const startedAt = useRef<number | null>(null);
  const cancelFired = useRef(false);
  const gestureActive = useRef(false);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const clearHold = (resetCancellation = true) => {
    if (timer.current) {
      clearInterval(timer.current);
      timer.current = null;
    }
    startedAt.current = null;
    gestureActive.current = false;
    if (resetCancellation) {
      cancelFired.current = false;
    }
    setHolding(false);
    setProgress(0);
  };

  const finishCancel = () => {
    if (cancelFired.current || disabled) {
      return;
    }
    cancelFired.current = true;
    clearHold(false);
    onCancel();
  };

  const beginHold = () => {
    if (disabled || gestureActive.current || cancelFired.current) {
      return;
    }
    gestureActive.current = true;
    startedAt.current = Date.now();
    cancelFired.current = false;
    setHolding(true);
    setProgress(0);
    onHoldStart?.();
    timer.current = setInterval(() => {
      if (startedAt.current === null) {
        return;
      }
      const nextProgress = Math.min(1, (Date.now() - startedAt.current) / HOLD_TO_CANCEL_MS);
      if (!reducedMotion) {
        setProgress(nextProgress);
      }
      if (nextProgress >= 1) {
        finishCancel();
      }
    }, 50);
  };

  const releaseHold = () => {
    if (!gestureActive.current || cancelFired.current) {
      return;
    }
    clearHold();
    onHoldRelease?.();
  };

  useEffect(() => {
    if (disabled && gestureActive.current && !cancelFired.current) {
      clearHold();
    }
  }, [disabled]);

  useEffect(() => () => clearHold(false), []);

  // Reduced motion still gets a clear "holding" signal (the pill itself
  // turns solid danger-red), it just skips the animated glow sweep — the
  // same decorative-motion-only treatment as this app's other accents
  // (LiquidNumber's reflection, ActionButton's ring/flash).
  const showFill = !reducedMotion && progress > 0;

  return (
    <View style={styles.wrap}>
      <Pressable
        accessibilityHint="Hold for 1.5 seconds to cancel and delete the current Drop"
        accessibilityLabel="Hold to Cancel"
        accessibilityRole="button"
        accessibilityState={{ disabled }}
        disabled={disabled}
        onPressIn={beginHold}
        onPressOut={releaseHold}
        onResponderTerminate={releaseHold}
        style={[styles.holdButton, holding && styles.holdingButton, disabled && styles.disabled, onDarkSurface && styles.holdButtonOnDark]}
        testID="hold-to-cancel">
        {showFill && SUPPORTS_SKIA_ACCENTS && (
          <HoldToCancelLiquidFill progress={progress} testID="hold-to-cancel-progress" />
        )}
        {showFill && !SUPPORTS_SKIA_ACCENTS && (
          <View
            pointerEvents="none"
            style={[styles.fillTrack, { width: `${Math.round(progress * 100)}%` }]}
            testID="hold-to-cancel-progress">
            <View style={styles.fillBase} />
            {/* A small brighter cap riding the fill's leading edge — the
                "glowing fill growing left-to-right inside the pill" look,
                in the app's own danger-red palette rather than the
                reference's color. Web has no Skia in this app, so it keeps
                this flat version instead of the liquid wave. */}
            <View style={styles.fillGlowCap} />
          </View>
        )}
        <Text style={[styles.holdLabel, onDarkSurface && styles.holdLabelOnDark, holding && styles.holdLabelHolding]}>{holding ? 'Keep holding to cancel' : 'Hold to Cancel'}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'stretch', gap: spacing.md, width: '100%' },
  holdButton: {
    alignItems: 'center',
    borderColor: colors.danger,
    borderRadius: radii.pill,
    borderWidth: 1,
    justifyContent: 'center',
    minHeight: 56,
    overflow: 'hidden',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  // The activated pill goes solid danger-red immediately on press, like the
  // reference's filled "Keep Holding" pill — the glow fill then sweeps
  // across on top of it as the hold progresses.
  holdingButton: { backgroundColor: colors.danger },
  holdLabel: { color: colors.danger, fontSize: 15, fontWeight: '800', textAlign: 'center' },
  holdButtonOnDark: { borderColor: colors.dangerSoft },
  holdLabelOnDark: { color: colors.dangerSoft },
  holdLabelHolding: { color: colors.white },
  fillTrack: { bottom: 0, left: 0, position: 'absolute', top: 0 },
  fillBase: { backgroundColor: colors.danger, height: '100%', width: '100%' },
  fillGlowCap: { backgroundColor: colors.dangerSoft, bottom: 0, position: 'absolute', right: 0, top: 0, width: 10 },
  disabled: { opacity: 0.5 },
});
