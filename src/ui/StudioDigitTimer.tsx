import { useMemo } from 'react';
import { Platform, StyleSheet, Text, View, type TextStyle } from 'react-native';
import { Canvas, RadialGradient, Rect, matchFont } from '@shopify/react-native-skia';

import { StudioDigitCell } from './StudioDigitCell';
import { typography } from './theme';

const DIGIT_CHARS = '0123456789';
const DIGIT_CELL_PADDING = 6;
const PUNCTUATION_CELL_PADDING = 2;

/**
 * Renders `value` as a row of independently-morphing character cells (see
 * `StudioDigitCell`) over a soft studio-light backdrop — the countdown and
 * recording-timer instrument, built to match a reference counter app's
 * "physical studio object" look: each digit blur-cross-fades into the next
 * rather than hard-cutting, sits over a softly blurred, alpha-faded floor
 * reflection (not a hard-clipped rectangle), and the whole thing rests on a
 * gentle radial vignette instead of a flat fill.
 *
 * The real, accessible value lives in one plain (visually hidden, but not
 * removed from the accessibility tree) `Text` — every character cell below
 * it is purely decorative and hidden from screen readers.
 */
export function StudioDigitTimer({
  color,
  fontSize,
  fontWeight = '700',
  reducedMotion = false,
  showReflection = true,
  value,
}: {
  color: string;
  fontSize: number;
  fontWeight?: TextStyle['fontWeight'];
  /** Skips the blur-morph, reflection, and vignette entirely — same treatment as this app's other decorative accents. */
  reducedMotion?: boolean;
  /** Crisp numerals with no floor reflection and no tall reflection area under them. */
  showReflection?: boolean;
  value: string | number;
}) {
  const text = String(value);
  const chars = useMemo(() => text.split(''), [text]);

  const supportsSkia = Platform.OS !== 'web';

  const font = useMemo(
    // react-native-skia's `matchFont` weight type is a strict string-literal
    // union (Skia's own); RN's `TextStyle['fontWeight']` is a looser,
    // overlapping-but-not-identical union — cast rather than re-narrow this
    // component's own prop type just to satisfy that mismatch.
    () => matchFont({ fontFamily: typography.displayFamily, fontSize, fontWeight: (fontWeight ?? '700') as never }),
    [fontSize, fontWeight],
  );

  const digitCellWidth = useMemo(
    () => Math.max(...DIGIT_CHARS.split('').map((digit) => font.measureText(digit).width)) + DIGIT_CELL_PADDING * 2,
    [font],
  );

  const metrics = useMemo(() => font.getMetrics(), [font]);
  const cellHeight = Math.round((-metrics.ascent + metrics.descent) * (showReflection ? 1.9 : 1.1));

  const rowWidth = chars.reduce((total, char) => total + cellWidthFor(char, font, digitCellWidth), 0);
  const vignetteWidth = Math.round(Math.max(rowWidth, fontSize) * 1.6);
  const vignetteHeight = Math.round(cellHeight * 2.1);

  return (
    <View style={styles.wrap}>
      {supportsSkia && !reducedMotion && (
        // Deliberately `position: 'absolute'` with NO top/left/right/bottom
        // of its own: Yoga still centers an absolutely-positioned child
        // horizontally via the parent's `alignItems: 'center'`, and keeps
        // its natural (first-child, so top-of-wrap) vertical position, as
        // long as nothing here overrides that — `StyleSheet.absoluteFill`'s
        // own `left: 0, right: 0` was tried first and fought the centering,
        // visibly dragging the glow off to one side.
        <Canvas pointerEvents="none" style={{ height: vignetteHeight, position: 'absolute', width: vignetteWidth }}>
          <Rect height={vignetteHeight} width={vignetteWidth} x={0} y={0}>
            <RadialGradient
              c={{ x: vignetteWidth / 2, y: vignetteHeight * 0.17 }}
              colors={['rgba(255,255,255,0.55)', 'rgba(255,255,255,0)']}
              r={vignetteWidth / 2}
            />
          </Rect>
        </Canvas>
      )}

      <Text accessibilityLiveRegion="polite" style={styles.accessibleValue}>{text}</Text>

      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.row}>
        {chars.map((char, index) => (
          <StudioDigitCell
            key={index}
            char={char}
            color={color}
            font={font}
            height={cellHeight}
            reducedMotion={reducedMotion}
            showReflection={showReflection}
            width={cellWidthFor(char, font, digitCellWidth)}
          />
        ))}
      </View>
    </View>
  );
}

function cellWidthFor(char: string, font: ReturnType<typeof matchFont>, digitCellWidth: number): number {
  if (DIGIT_CHARS.includes(char)) {
    return digitCellWidth;
  }
  return font.measureText(char).width + PUNCTUATION_CELL_PADDING * 2;
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center' },
  // Kept in the layout (not removed from the accessibility tree) but
  // visually invisible and effectively zero-size — the decorative row below
  // carries the actual pixels sighted users see. A 1x1 frame (rather than
  // literal 0) avoids any platform accessibility implementation treating a
  // perfectly zero-sized element as absent.
  accessibleValue: { height: 1, opacity: 0, overflow: 'hidden', width: 1 },
  row: { flexDirection: 'row' },
});
