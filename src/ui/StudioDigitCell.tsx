import { useEffect, useState } from 'react';
import { Platform, View } from 'react-native';
import { Blur, Canvas, Group, LinearGradient, Rect, Text as SkiaText, type SkFont } from '@shopify/react-native-skia';
import { Easing, cancelAnimation, useDerivedValue, useSharedValue, withTiming } from 'react-native-reanimated';

import {
  MORPH_DURATION_MS,
  incomingBlurAtProgress,
  incomingOpacityAtProgress,
  incomingScaleAtProgress,
  outgoingBlurAtProgress,
  outgoingOpacityAtProgress,
  outgoingScaleAtProgress,
  reflectionBlurFor,
} from './studio-digit';

/**
 * One character slot in a `StudioDigitTimer` row — a self-contained Skia
 * canvas that blur-cross-fades between its previous and current character
 * when (and only when) `char` actually changes, and is otherwise a single
 * static, fully-settled glyph: unchanged neighbors (e.g. "00:" while only
 * the trailing second ticks over) never animate or re-render, matching a
 * real studio counter where only the digit that's actually moving blurs.
 *
 * Purely decorative — the row wrapper (`StudioDigitTimer`) is responsible
 * for the one real, accessible value text; this component's canvas is
 * always hidden from screen readers by its caller.
 */
export function StudioDigitCell({
  char,
  color,
  font,
  height,
  reducedMotion,
  showReflection = true,
  width,
}: {
  char: string;
  color: string;
  font: SkFont;
  /** Total cell height: hero glyph area + gap + reflection area. */
  height: number;
  reducedMotion: boolean;
  /** Draws the blurred floor reflection under the glyph. Off for the recording Stage Mode, where the ghost digits read as a rendering glitch mid-transition. */
  showReflection?: boolean;
  width: number;
}) {
  // `trackedChar` mirrors `char` every render — it exists only so the block
  // below can detect "char changed since the last render" and capture what
  // it changed FROM, using React's own documented pattern for adjusting
  // state in response to a prop change (calling setState directly during
  // render, not in an effect): https://react.dev/learn/you-might-not-need-an-effect
  // `prevChar` is what actually renders as the outgoing glyph; it stays
  // deliberately stale once a transition settles; it doesn't need to
  // re-sync to `char`; the outgoing layer's opacity curve reaches exactly 0
  // by the time it matters, so what text it still names is moot.
  const [trackedChar, setTrackedChar] = useState(char);
  const [prevChar, setPrevChar] = useState(char);
  if (char !== trackedChar) {
    setTrackedChar(char);
    setPrevChar(reducedMotion ? char : trackedChar);
  }

  const progress = useSharedValue(1);

  useEffect(() => {
    // Reading `prevChar`/`char` here (both plain React state, not a
    // render-local variable) is what lets this still see "a real transition
    // just started" after the render-time block above has already run and
    // settled `trackedChar === char` for this pass.
    if (char === prevChar) {
      return;
    }
    progress.value = 0;
    progress.value = withTiming(1, { duration: MORPH_DURATION_MS, easing: Easing.out(Easing.cubic) });
    return () => cancelAnimation(progress);
  }, [char, prevChar, progress]);

  const outOpacity = useDerivedValue(() => outgoingOpacityAtProgress(progress.value));
  const inOpacity = useDerivedValue(() => incomingOpacityAtProgress(progress.value));
  const outBlur = useDerivedValue(() => outgoingBlurAtProgress(progress.value));
  const inBlur = useDerivedValue(() => incomingBlurAtProgress(progress.value));
  // react-native-skia's Reanimated integration resolves a shared/derived
  // value that IS the whole prop (like `opacity`/`blur` above) — it does
  // NOT resolve one nested a level deep inside a plain array/object, which
  // is what a `transform={[{ scale: someDerivedValue }]}` literal is. The
  // transform prop itself has to be the derived value (returning the whole
  // array), confirmed by a genuine native crash ("Value is an object,
  // expected a number") when this was the nested form.
  const outTransform = useDerivedValue(() => [{ scale: outgoingScaleAtProgress(progress.value) }]);
  const inTransform = useDerivedValue(() => [{ scale: incomingScaleAtProgress(progress.value) }]);
  const outReflectionBlur = useDerivedValue(() => reflectionBlurFor(outBlur.value));
  const inReflectionBlur = useDerivedValue(() => reflectionBlurFor(inBlur.value));

  if (Platform.OS === 'web') {
    // Skia glyph-level blur isn't exercised on web (same SUPPORTS_SKIA_ACCENTS
    // convention as this app's other Skia accents) — a plain, crisp static
    // glyph keeps the character readable there.
    return (
      <View style={{ alignItems: 'center', height, justifyContent: 'flex-start', width }} testID="studio-digit-cell">
        <SkiaText color={color} font={font} text={char} x={(width - font.measureText(char).width) / 2} y={-font.getMetrics().ascent} />
      </View>
    );
  }

  const metrics = font.getMetrics();
  const baselineY = -metrics.ascent;
  const heroBoxHeight = baselineY + metrics.descent;
  const reflectionGap = Math.max(2, baselineY * 0.08);
  const reflectionTop = heroBoxHeight + reflectionGap;
  const reflectionHeight = Math.max(0, height - reflectionTop);

  const prevX = (width - font.measureText(prevChar).width) / 2;
  const curX = (width - font.measureText(char).width) / 2;

  return (
    <View testID="studio-digit-cell">
    <Canvas style={{ height, width }}>
      {showReflection && reflectionHeight > 0 && (
        // An offscreen `layer` isolates this whole subtree so the `dstIn`
        // blend below only multiplies THIS content's own alpha — it never
        // reaches back to blend with the hero glyphs drawn afterward, or
        // anything behind the Canvas. (A `<Mask>` convenience wrapper was
        // tried first; it silently rendered nothing here — Skia's
        // declarative renderer appears not to materialize the same
        // Reanimated-prop-bearing element reused twice the way `<Mask>`'s
        // own implementation does internally. This manual, single-reference
        // version is the one actually confirmed live on device.)
        <Group layer>
          {/* Flip the glyph(s) vertically in place around their own box's
              center, same trick the plain-RN-View reflection used — then
              slide that already-flipped box down to sit right under the
              hero glyph. Two nested groups so the flip's pivot is the
              glyph box's own center, not the canvas origin. */}
          <Group transform={[{ translateY: reflectionTop }]}>
            <Group origin={{ x: width / 2, y: heroBoxHeight / 2 }} transform={[{ scaleY: -1 }]}>
              <Group opacity={outOpacity}>
                {/* react-native-skia's `Radius` (number | Vector) animated-prop
                    union doesn't resolve cleanly against a Reanimated
                    `DerivedValue` source even though it's fully supported at
                    runtime — same cast throughout this file. */}
                <Blur blur={outReflectionBlur as unknown as number} />
                <SkiaText color={color} font={font} text={prevChar} x={prevX} y={baselineY} />
              </Group>
              <Group opacity={inOpacity}>
                <Blur blur={inReflectionBlur as unknown as number} />
                <SkiaText color={color} font={font} text={char} x={curX} y={baselineY} />
              </Group>
            </Group>
          </Group>
          {/* Multiplies the already-drawn reflection's alpha by this fading
              gradient's own alpha (dstIn: keep destination, scaled by the
              new shape's alpha) — a fully opaque top edge sliding down to
              fully transparent, instead of a hard clip. */}
          <Group blendMode="dstIn">
            <Rect height={reflectionHeight} width={width} x={0} y={reflectionTop}>
              <LinearGradient
                colors={['rgba(0,0,0,0.55)', 'rgba(0,0,0,0)']}
                end={{ x: 0, y: reflectionTop + reflectionHeight }}
                start={{ x: 0, y: reflectionTop }}
              />
            </Rect>
          </Group>
        </Group>
      )}

      <Group origin={{ x: width / 2, y: baselineY }} transform={outTransform} opacity={outOpacity}>
        <Blur blur={outBlur as unknown as number} />
        <SkiaText color={color} font={font} text={prevChar} x={prevX} y={baselineY} />
      </Group>
      <Group origin={{ x: width / 2, y: baselineY }} transform={inTransform} opacity={inOpacity}>
        <Blur blur={inBlur as unknown as number} />
        <SkiaText color={color} font={font} text={char} x={curX} y={baselineY} />
      </Group>
    </Canvas>
    </View>
  );
}
