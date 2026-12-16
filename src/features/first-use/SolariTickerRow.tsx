import { useEffect, useMemo, useState } from 'react';
import { Animated, AppState, StyleSheet, Text, View } from 'react-native';

import { colors, radii } from '@/ui/theme';
import { SOLARI_FLIP_DURATION_MS, solariFlipSequence } from '@/features/solari/SolariBoard';
import { shouldAnimateSolari } from './first-use-flow';

/**
 * A single row of split-flap tiles cycling through a short word list, for the Welcome
 * hero. This deliberately does not import `SolariTile` from `@/features/solari/SolariBoard`:
 * that component is private to the full prompt board and shaped for a 5-row grid. This
 * row reuses that board's own exported stepping math instead — `SOLARI_CHARACTER_ORDER`,
 * `SOLARI_FLIP_DURATION_MS`, and `solariFlipSequence` — so every word change genuinely
 * drum-rolls through the character order to the next real word, the same mechanism and
 * timing as the real board, rather than a plain two-state crossfade. Each column lands at
 * its own step count (a small deterministic jitter, mirroring the real board's uneven
 * arrival), driven by one shared clock so the whole row ticks in lockstep.
 */

export const SOLARI_TICKER_FLIP_DURATION_MS = SOLARI_FLIP_DURATION_MS;
export const SOLARI_TICKER_DEFAULT_INTERVAL_MS = 1500;
const SOLARI_TICKER_MIN_STEPS = 3;
const SOLARI_TICKER_EXTRA_STEPS = 4;

/** Characters the ticker can render; anything else in a supplied word is dropped rather than misrendered. */
const TICKER_CHARACTER_ALLOWLIST = /^[A-Z0-9 .,?!'-]$/;

/** Upper-cases, strips unsupported characters, and pads/truncates to an exact column count. */
export function paddedTickerWord(word: string, columnCount: number): string {
  const sanitized = word
    .toUpperCase()
    .split('')
    .filter((character) => TICKER_CHARACTER_ALLOWLIST.test(character))
    .join('');
  return sanitized.length >= columnCount
    ? sanitized.slice(0, columnCount)
    : sanitized.padEnd(columnCount, ' ');
}

/** The word index to show next, wrapping back to the start. A single-word (or empty) list holds in place. */
export function nextTickerIndex(currentIndex: number, wordCount: number): number {
  if (wordCount <= 1) {
    return 0;
  }
  return (currentIndex + 1) % wordCount;
}

/**
 * One static summary of the whole word list, read once by VoiceOver rather than
 * re-announced on every flip — a flip every second and a half would otherwise spam
 * a screen reader user with the same information over and over.
 */
export function tickerAccessibilitySummary(words: readonly string[]): string {
  const lowered = words.map((word) => word.toLowerCase()).filter(Boolean);
  if (lowered.length === 0) {
    return '';
  }
  if (lowered.length === 1) {
    return `${capitalize(lowered[0])}.`;
  }
  const allButLast = lowered.slice(0, -1).join(', ');
  return `${capitalize(allButLast)}, and ${lowered[lowered.length - 1]}.`;
}

function capitalize(value: string): string {
  return value.length === 0 ? value : value.charAt(0).toUpperCase() + value.slice(1);
}

/** Deterministic per-column variation so columns don't all land in lockstep — same technique as the real board's own jitter. */
function tickerTileJitter(column: number): number {
  return ((column * 5) + 2) % SOLARI_TICKER_EXTRA_STEPS;
}

/** Steps a column counts through the character order before landing on its target letter. */
export function tickerTileSteps(column: number): number {
  return SOLARI_TICKER_MIN_STEPS + tickerTileJitter(column);
}

export type SolariTickerRowProps = {
  /** Shown in order, looping. A single word just holds, unanimated. */
  words: readonly string[];
  /** How long each settled word is shown before flipping to the next. */
  intervalMs?: number;
  reducedMotion: boolean;
  /** Smaller tiles for a hero row that sits above other content, matching SolariBoard's own `compact-landscape` sizing intent. */
  compact?: boolean;
  /** Paused (alongside backgrounding and reduced motion) while the screen holding this row isn't focused. Defaults to true for standalone use outside a routed screen. */
  isScreenFocused?: boolean;
  /** Explicit tile width/height/gap/glyph size, overriding `compact`'s fixed sizing — for a caller (the iPad hero stage) that computes its own tile size from the stage's measured width rather than using either of this row's two built-in densities. */
  tileWidth?: number;
  tileHeight?: number;
  tileGap?: number;
  fontSize?: number;
};

export function SolariTickerRow({
  words,
  intervalMs = SOLARI_TICKER_DEFAULT_INTERVAL_MS,
  reducedMotion,
  compact,
  isScreenFocused = true,
  tileWidth,
  tileHeight,
  tileGap,
  fontSize,
}: SolariTickerRowProps) {
  const columnCount = useMemo(() => words.reduce((max, word) => Math.max(max, word.length), 1), [words]);
  const [index, setIndex] = useState(0);
  // Lazily reads AppState.currentState once, at mount, rather than only reacting to
  // future 'change' events — mirrors DropWait's own fix for the same gap (a mount
  // while already backgrounded must start paused, not animate until the next change).
  const [isAppActive, setIsAppActive] = useState(() => AppState.currentState === 'active');
  const [phase] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      setIsAppActive(state === 'active');
    });
    return () => subscription.remove();
  }, []);

  const animateFlip = shouldAnimateSolari(reducedMotion) && words.length > 1 && isAppActive && isScreenFocused;
  const targetChars = paddedTickerWord(words[index] ?? '', columnCount);
  const stepsPerColumn = useMemo(
    () => Array.from({ length: columnCount }, (_, column) => tickerTileSteps(column)),
    [columnCount],
  );
  const totalSteps = useMemo(() => Math.max(...stepsPerColumn, 0), [stepsPerColumn]);
  const [step, setStep] = useState(animateFlip ? 0 : totalSteps);
  // Tracks which index the current `step` clock belongs to, so a change in `index`
  // (a new target word) is detected synchronously during render — React's documented
  // "adjust state during render" pattern, the same one `trackedIndex`/`prevChars`
  // already used in this file before this rewrite — rather than a setState call
  // inside the effect below. Resets the clock to the start of a fresh roll, or
  // straight to settled when the row isn't animating.
  const [trackedIndex, setTrackedIndex] = useState(index);
  if (trackedIndex !== index) {
    setTrackedIndex(index);
    setStep(animateFlip && totalSteps > 0 ? 0 : totalSteps);
  } else if ((!animateFlip || totalSteps === 0) && step !== totalSteps) {
    setStep(totalSteps);
  }

  // Advances to the next word on a fixed interval.
  useEffect(() => {
    if (!animateFlip) {
      return;
    }
    const id = setInterval(() => {
      setIndex((current) => nextTickerIndex(current, words.length));
    }, intervalMs);
    return () => clearInterval(id);
  }, [animateFlip, intervalMs, words.length]);

  // Drum-rolls the whole row, one shared clock tick at a time, whenever the target word changes.
  useEffect(() => {
    if (!animateFlip || totalSteps === 0) {
      return;
    }
    let current = 0;
    const flip = () => {
      phase.setValue(0);
      Animated.timing(phase, { duration: SOLARI_FLIP_DURATION_MS, toValue: 1, useNativeDriver: true }).start();
    };
    flip();
    const id = setInterval(() => {
      current += 1;
      setStep(current);
      if (current >= totalSteps) {
        clearInterval(id);
        return;
      }
      flip();
    }, SOLARI_FLIP_DURATION_MS);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, animateFlip, totalSteps]);

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={styles.panel}>
      <View accessibilityLabel={tickerAccessibilitySummary(words)} accessibilityRole="text" style={[styles.row, tileGap !== undefined && { gap: tileGap }]}>
        {Array.from({ length: columnCount }, (_, column) => {
          const steps = stepsPerColumn[column];
          const character = targetChars[column] ?? ' ';
          const flipping = animateFlip && steps > 0 && step >= 0 && step < steps;
          const sequence = flipping ? solariFlipSequence(character, steps) : null;
          return (
            <TickerTile
              compact={compact}
              current={sequence ? sequence[step] : (step < steps && animateFlip && steps > 0 ? '' : character)}
              fontSize={fontSize}
              key={column}
              next={sequence ? sequence[step + 1] : null}
              phase={phase}
              testID={`solari-ticker-tile-${column}`}
              tileHeight={tileHeight}
              tileWidth={tileWidth}
            />
          );
        })}
      </View>
    </View>
  );
}

type TickerTileProps = {
  compact?: boolean;
  current: string;
  fontSize?: number;
  next: string | null;
  phase: Animated.Value;
  testID: string;
  tileHeight?: number;
  tileWidth?: number;
};

const TICKER_TILE_WIDTH = 28;
const TICKER_TILE_WIDTH_COMPACT = 26;
const TICKER_TILE_HEIGHT = 44;
const TICKER_TILE_HEIGHT_COMPACT = 40;

function TickerTile({ compact, current, fontSize, next, phase, testID, tileHeight, tileWidth }: TickerTileProps) {
  const characterStyle = [styles.character, compact && styles.characterCompact, fontSize !== undefined && { fontSize }];
  const height = tileHeight ?? (compact ? TICKER_TILE_HEIGHT_COMPACT : TICKER_TILE_HEIGHT);
  const width = tileWidth ?? (compact ? TICKER_TILE_WIDTH_COMPACT : TICKER_TILE_WIDTH);
  const cellStyle = [styles.cell, compact && styles.cellCompact, { height, width }];

  if (next === null) {
    return (
      <View style={cellStyle} testID={testID}>
        <Text maxFontSizeMultiplier={1} style={characterStyle}>{current === ' ' || current === '' ? '' : current}</Text>
        <View style={styles.cellDivider} />
      </View>
    );
  }

  // Same mechanical idea as SolariBoard's own tile, driven by the same shared `phase`
  // value every column receives: the upper half already shows the incoming character,
  // the current upper flap falls to the hinge, then the incoming lower flap drops from
  // the hinge over the current lower half.
  const half = height / 2;
  const hinge = half / 2;
  const topFlap = phase.interpolate({ inputRange: [0, 0.5, 1], outputRange: ['0deg', '-90deg', '-90deg'] });
  const bottomFlap = phase.interpolate({ inputRange: [0, 0.5, 1], outputRange: ['90deg', '90deg', '0deg'] });
  const topVisible = phase.interpolate({ inputRange: [0, 0.49, 0.5, 1], outputRange: [1, 1, 0, 0] });
  const bottomVisible = phase.interpolate({ inputRange: [0, 0.5, 0.51, 1], outputRange: [0, 0, 1, 1] });

  return (
    <View style={cellStyle} testID={testID}>
      <TickerFlapHalf character={next} half="top" height={height} style={characterStyle} />
      <TickerFlapHalf character={current} half="bottom" height={height} style={characterStyle} />
      <Animated.View
        style={[styles.flap, { height: half, opacity: topVisible, top: 0, transform: [{ perspective: 600 }, { translateY: hinge }, { rotateX: topFlap }, { translateY: -hinge }] }]}>
        <TickerFlapHalf character={current} half="top" height={height} style={characterStyle} />
      </Animated.View>
      <Animated.View
        style={[styles.flap, { height: half, opacity: bottomVisible, top: half, transform: [{ perspective: 600 }, { translateY: -hinge }, { rotateX: bottomFlap }, { translateY: hinge }] }]}>
        <TickerFlapHalf character={next} half="bottom" height={height} style={characterStyle} />
      </Animated.View>
      <View style={styles.cellDivider} />
    </View>
  );
}

function TickerFlapHalf({ character, half, height, style }: {
  character: string;
  half: 'bottom' | 'top';
  height: number;
  style: (false | object | undefined)[];
}) {
  return (
    <View style={[styles.half, { height: height / 2, top: half === 'top' ? 0 : height / 2 }]}>
      <View style={[styles.halfFace, { height, top: half === 'top' ? 0 : -height / 2 }]}>
        <Text maxFontSizeMultiplier={1} style={style}>{character === ' ' ? '' : character}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    alignSelf: 'flex-start',
  },
  row: {
    flexDirection: 'row',
    gap: 3,
  },
  cell: {
    alignItems: 'center',
    // DropMic's existing dark-neutral/warm-cream pair — the same tokens the real
    // SolariBoard tiles use — rather than a palette invented for this one screen.
    backgroundColor: colors.board,
    borderColor: colors.boardRail,
    borderRadius: radii.sm,
    borderWidth: 1,
    height: TICKER_TILE_HEIGHT,
    justifyContent: 'center',
    overflow: 'hidden',
    width: TICKER_TILE_WIDTH,
  },
  cellCompact: { height: TICKER_TILE_HEIGHT_COMPACT, width: TICKER_TILE_WIDTH_COMPACT },
  cellDivider: {
    backgroundColor: colors.boardRail,
    height: 1,
    left: 0,
    opacity: 0.5,
    position: 'absolute',
    right: 0,
    top: '50%',
  },
  half: {
    left: 0,
    overflow: 'hidden',
    position: 'absolute',
    right: 0,
  },
  halfFace: {
    alignItems: 'stretch',
    justifyContent: 'center',
    left: 0,
    position: 'absolute',
    right: 0,
  },
  flap: {
    left: 0,
    overflow: 'hidden',
    position: 'absolute',
    right: 0,
  },
  character: {
    color: colors.boardCell,
    fontSize: 24,
    fontWeight: '800',
    includeFontPadding: false,
    // Stretch to the tile: a lone narrow glyph ("I") can measure to zero width on
    // iOS and vanish otherwise — the exact fix SolariBoard's own tile already uses.
    alignSelf: 'stretch',
    textAlign: 'center',
  },
  characterCompact: { fontSize: 22 },
});
