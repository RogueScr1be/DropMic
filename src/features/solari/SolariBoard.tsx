import { memo, useEffect, useMemo, useState } from 'react';
import { Animated, AppState, Easing, Platform, StyleSheet, Text, View } from 'react-native';

import { createCompletionGate, shouldAnimateSolari } from '@/features/first-use/first-use-flow';
import { colors, spacing } from '@/ui/theme';
import { tapSolariHaptic, useClackSound } from './solari-sound';

type SolariBoardProps = {
  density: 'compact-landscape' | 'phone' | 'tablet';
  prompt: string;
  reducedMotion: boolean;
  revealKey: number;
  onComplete: () => void;
};

export const SOLARI_ROW_COUNT = 5;
export const SOLARI_COLUMN_COUNT = 10;
export const SOLARI_MAX_COLUMN_COUNT = 12;
export const SOLARI_MIN_TILE_COUNT = SOLARI_ROW_COUNT * SOLARI_COLUMN_COUNT;
export const SOLARI_MAX_TILE_COUNT = SOLARI_ROW_COUNT * SOLARI_MAX_COLUMN_COUNT;
/** One mechanical step: the top flap falls, then the bottom flap settles. Every tile steps on the same clock. */
export const SOLARI_FLIP_DURATION_MS = 80;
/** Each row starts one step after the row above it. */
export const SOLARI_ROW_START_STEPS = 1;
/** Each tile counts at least this many characters before landing; later columns count further. */
export const SOLARI_MIN_TILE_STEPS = 3;
const SOLARI_EXTRA_STEPS = 4;
/** Characters a flap cycles through, in board order. */
export const SOLARI_CHARACTER_ORDER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.,?!\'-:';

const revealedSolariIds = new Set<string>();

/** A prompt already revealed in this app session (e.g. returning from duration selection) renders settled. Memory only. */
export function hasRevealedSolari(revealId: string) {
  return revealedSolariIds.has(revealId);
}

export function resetRevealedSolariForTests() {
  revealedSolariIds.clear();
}

function splitLongWord(word: string, columnCount: number) {
  const chunks: string[] = [];
  for (let index = 0; index < word.length; index += columnCount) {
    chunks.push(word.slice(index, index + columnCount));
  }
  return chunks;
}

function normalizedPromptWords(prompt: string, columnCount: number) {
  return prompt
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .flatMap((word) => word.length > columnCount ? splitLongWord(word, columnCount) : word)
    .filter(Boolean);
}

function wrapSolariPrompt(prompt: string, columnCount: number) {
  const words = prompt
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .flatMap((word) => word.length > columnCount ? splitLongWord(word, columnCount) : word)
    .filter(Boolean);
  const lines: string[][] = [];
  let currentLine: string[] = [];
  let currentLength = 0;

  words.forEach((word) => {
    const nextLength = currentLine.length === 0 ? word.length : currentLength + 1 + word.length;
    if (currentLine.length > 0 && nextLength > columnCount) {
      lines.push(currentLine);
      currentLine = [word];
      currentLength = word.length;
      return;
    }
    currentLine.push(word);
    currentLength = nextLength;
  });

  if (currentLine.length > 0) {
    lines.push(currentLine);
  }

  return lines.map((line) => line.join(' '));
}

function chooseColumnCount(prompt: string) {
  for (let columnCount = SOLARI_COLUMN_COUNT; columnCount <= SOLARI_MAX_COLUMN_COUNT; columnCount += 1) {
    if (wrapSolariPrompt(prompt, columnCount).length <= SOLARI_ROW_COUNT) {
      return columnCount;
    }
  }
  return SOLARI_MAX_COLUMN_COUNT;
}

/** Deterministic per-tile variation so the board lands unevenly, like a real mechanism. */
function tileJitter(index: number) {
  return ((index * 7) + 3) % SOLARI_EXTRA_STEPS;
}

/** How many steps a tile spends counting before it lands. A tile that stays blank never moves. */
export function solariTileSteps(character: string, row: number, column: number, index: number) {
  if (character === '' || character === ' ') return 0;
  return SOLARI_MIN_TILE_STEPS + column + tileJitter(index);
}

/** Step at which a tile starts counting. */
export function solariTileStart(row: number) {
  return row * SOLARI_ROW_START_STEPS;
}

/**
 * The characters a tile shows, from blank to its final character, counting forward through
 * SOLARI_CHARACTER_ORDER the way a split-flap drum does.
 */
export function solariFlipSequence(character: string, steps: number): string[] {
  if (steps === 0) return [character === ' ' ? '' : character];
  const order = SOLARI_CHARACTER_ORDER;
  const position = order.indexOf(character);
  const counted = Array.from({ length: steps - 1 }, (_, offset) => {
    const from = position >= 0 ? position : order.length;
    const index = (((from - (steps - 1) + offset) % order.length) + order.length) % order.length;
    return order[index];
  });
  return ['', ...counted, character];
}

/** Steps until every tile on a grid has landed. */
export function solariRevealSteps(rows: string[][]) {
  return rows.reduce((longest, row, rowIndex) => Math.max(
    longest,
    ...row.map((character, column) => {
      const steps = solariTileSteps(character, rowIndex, column, (rowIndex * row.length) + column);
      return steps === 0 ? 0 : solariTileStart(rowIndex) + steps;
    }),
  ), 0);
}

/** Total arrival time for a grid. */
export function solariRevealDuration(rows: string[][]) {
  return solariRevealSteps(rows) * SOLARI_FLIP_DURATION_MS;
}

export function buildSolariGrid(prompt: string): string[][] {
  const columnCount = chooseColumnCount(prompt);
  const lines = wrapSolariPrompt(prompt, columnCount);
  const fallbackWords = normalizedPromptWords(prompt, columnCount);
  const fittedLines = lines.length <= SOLARI_ROW_COUNT ? lines : fallbackWords.slice(0, SOLARI_ROW_COUNT);
  const characters = fittedLines.flatMap((line) => {
    const lineCharacters = Array.from(line).slice(0, columnCount);
    return [
      ...lineCharacters,
      ...Array<string>(columnCount - lineCharacters.length).fill(''),
    ];
  });
  if (characters.length > SOLARI_MAX_TILE_COUNT) {
    throw new Error(`Solari prompt exceeds ${SOLARI_MAX_TILE_COUNT} positions.`);
  }
  const cells = [...characters, ...Array<string>((SOLARI_ROW_COUNT * columnCount) - characters.length).fill('')];
  return Array.from(
    { length: SOLARI_ROW_COUNT },
    (_, rowIndex) => cells.slice(rowIndex * columnCount, (rowIndex + 1) * columnCount),
  );
}

export function SolariBoard({
  density,
  prompt,
  reducedMotion,
  revealKey,
  onComplete,
}: SolariBoardProps) {
  const playClack = useClackSound(true);
  const rows = useMemo(() => buildSolariGrid(prompt), [prompt]);
  const shouldAnimateReveal = shouldAnimateSolari(reducedMotion);
  const totalSteps = useMemo(() => solariRevealSteps(rows), [rows]);
  const revealId = `${revealKey}:${prompt}`;
  const settledOnMount = !shouldAnimateReveal || hasRevealedSolari(revealId);
  // One shared clock for the whole board. The step only changes once per flip (about 20 times per arrival).
  const [clock, setClock] = useState({ id: '', step: 0 });
  const step = settledOnMount ? totalSteps : clock.id === revealId ? clock.step : 0;
  const [phase] = useState(() => new Animated.Value(0));
  const tileHeight = density === 'compact-landscape' ? 32 : density === 'tablet' ? 66 : 48;

  useEffect(() => {
    const complete = createCompletionGate(onComplete);
    revealedSolariIds.add(revealId);
    playClack();
    if (settledOnMount || totalSteps === 0) {
      phase.setValue(1);
      const timer = setTimeout(complete, 0);
      return () => clearTimeout(timer);
    }

    let current = 0;
    let running: Animated.CompositeAnimation | null = null;
    const flip = () => {
      phase.setValue(0);
      running = Animated.timing(phase, {
        duration: SOLARI_FLIP_DURATION_MS,
        easing: Easing.linear,
        toValue: 1,
        useNativeDriver: true,
      });
      running.start();
    };
    const settle = () => {
      clearInterval(ticker);
      running?.stop();
      phase.setValue(1);
      setClock({ id: revealId, step: totalSteps });
      complete();
    };
    const ticker = setInterval(() => {
      current += 1;
      if (current >= totalSteps) {
        settle();
        return;
      }
      if (current % 2 === 0) tapSolariHaptic();
      setClock({ id: revealId, step: current });
      flip();
    }, SOLARI_FLIP_DURATION_MS);
    flip();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') settle();
    });

    return () => {
      subscription.remove();
      clearInterval(ticker);
      running?.stop();
    };
  }, [onComplete, phase, playClack, revealId, settledOnMount, totalSteps]);

  return (
    <View
      accessible
      accessibilityLabel={`Speaking prompt: ${prompt}`}
      accessibilityRole="text"
      style={[styles.board, density === 'compact-landscape' && styles.boardCompact]}>
      <View style={styles.boardRail} />
      <View style={styles.grid}>
        {rows.map((row, rowIndex) => (
          <View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            key={`row-${rowIndex}`}
            style={styles.row}
            testID={`solari-row-${rowIndex}`}>
            {row.map((character, columnIndex) => {
              const index = (rowIndex * row.length) + columnIndex;
              const steps = solariTileSteps(character, rowIndex, columnIndex, index);
              const local = step - solariTileStart(rowIndex);
              const flipping = shouldAnimateReveal && steps > 0 && local >= 0 && local < steps;
              const sequence = flipping ? solariFlipSequence(character, steps) : null;
              return (
                <SolariTile
                  current={sequence ? sequence[local] : (local < 0 && shouldAnimateReveal && steps > 0 ? '' : character)}
                  density={density}
                  height={tileHeight}
                  key={`${revealKey}-${index}`}
                  next={sequence ? sequence[local + 1] : null}
                  phase={phase}
                  testID={`solari-tile-${index}`}
                />
              );
            })}
          </View>
        ))}
      </View>
      <View style={styles.boardRail} />
    </View>
  );
}

type SolariTileProps = {
  current: string;
  density: SolariBoardProps['density'];
  height: number;
  next: string | null;
  phase: Animated.Value;
  testID: string;
};

/**
 * A split-flap module. At rest it is one plain character. While flipping, the upper half already
 * shows the next character, the upper flap (old character) falls to the hinge, then the lower flap
 * (new character) drops from the hinge over the old lower half.
 */
const SolariTile = memo(function SolariTile({ current, density, height, next, phase, testID }: SolariTileProps) {
  const characterStyle = [
    styles.character,
    density === 'compact-landscape' && styles.characterCompact,
    density === 'tablet' && styles.characterTablet,
    current === 'I' && styles.characterI,
  ];
  const cellStyle = [
    styles.cell,
    density === 'compact-landscape' && styles.cellCompact,
    density === 'tablet' && styles.cellTablet,
  ];

  if (next === null) {
    return (
      <View style={cellStyle} testID={testID}>
        <Text maxFontSizeMultiplier={1} style={characterStyle}>{current === ' ' ? '' : current}</Text>
        <View style={styles.cellDivider} />
      </View>
    );
  }

  const nextStyle = [...characterStyle.slice(0, 3), next === 'I' && styles.characterI];
  const half = height / 2;
  const topFlap = phase.interpolate({ inputRange: [0, 0.5, 1], outputRange: ['0deg', '-90deg', '-90deg'] });
  const bottomFlap = phase.interpolate({ inputRange: [0, 0.5, 1], outputRange: ['90deg', '90deg', '0deg'] });
  // Each flap is hidden while edge-on so nothing can project past the tile between steps.
  const topVisible = phase.interpolate({ inputRange: [0, 0.49, 0.5, 1], outputRange: [1, 1, 0, 0] });
  const bottomVisible = phase.interpolate({ inputRange: [0, 0.5, 0.51, 1], outputRange: [0, 0, 1, 1] });
  // Hinge at the tile's centre line, set with explicit translates rather than transformOrigin.
  const hinge = half / 2;

  return (
    <View style={cellStyle} testID={testID}>
      <FlapHalf character={next} half="top" height={height} style={nextStyle} />
      <FlapHalf character={current} half="bottom" height={height} style={characterStyle} />
      <Animated.View
        style={[styles.flap, { height: half, opacity: topVisible, top: 0, transform: [{ perspective: 700 }, { translateY: hinge }, { rotateX: topFlap }, { translateY: -hinge }] }]}>
        <FlapHalf character={current} half="top" height={height} style={characterStyle} />
      </Animated.View>
      <Animated.View
        style={[styles.flap, { height: half, opacity: bottomVisible, top: half, transform: [{ perspective: 700 }, { translateY: -hinge }, { rotateX: bottomFlap }, { translateY: hinge }] }]}>
        <FlapHalf character={next} half="bottom" height={height} style={nextStyle} />
      </Animated.View>
      <View style={styles.cellDivider} />
    </View>
  );
});

function FlapHalf({ character, half, height, style }: {
  character: string;
  half: 'bottom' | 'top';
  height: number;
  style: (false | object)[];
}) {
  return (
    <View style={[styles.half, { height: height / 2, top: half === 'top' ? 0 : height / 2 }]}>
      <View style={[styles.halfFace, { height, top: half === 'top' ? 0 : -height / 2 }]}>
        <Text maxFontSizeMultiplier={1} style={style}>{character}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  board: {
    alignSelf: 'stretch',
    // A solid recessed chassis, darker than the tiles themselves, so no page
    // background shows between tiles and the mechanical grid reads as felt
    // rather than a high-contrast outline competing with the lettering.
    backgroundColor: colors.boardChassis,
    borderRadius: 12,
    gap: spacing.xs,
    padding: spacing.sm,
  },
  boardCompact: { gap: spacing.xs },
  boardRail: {
    backgroundColor: colors.border,
    height: 2,
    opacity: 0.7,
  },
  grid: {
    // Taller than the column gap so each line of text tracks cleanly apart
    // from its neighbors.
    gap: 5,
  },
  row: {
    flexDirection: 'row',
    // Tight enough that letters within a row read as grouped words rather
    // than isolated tiles.
    gap: 2,
  },
  cell: {
    alignItems: 'center',
    // DropMic's existing dark-neutral/warm-cream pair (colors.board, colors.boardCell), reused here
    // as tile background and letter color rather than cream background and navy ink.
    backgroundColor: colors.board,
    borderColor: colors.boardRail,
    borderRadius: 3,
    borderWidth: 1,
    flex: 1,
    height: 50,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  cellCompact: { height: 34 },
  cellTablet: { height: 68 },
  cellDivider: {
    // Same chassis color as the outer housing: the hinge reads as a physical
    // split without competing with the white lettering.
    backgroundColor: colors.boardChassis,
    height: 1,
    left: 0,
    opacity: 0.6,
    position: 'absolute',
    right: 0,
    top: '50%',
  },
  half: {
    backgroundColor: colors.board,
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
    position: 'absolute',
    right: 0,
  },
  character: {
    color: colors.boardCell,
    fontFamily: Platform.select({ android: 'monospace', ios: 'Menlo', web: 'ui-monospace, SFMono-Regular, Menlo, monospace' }),
    fontSize: 31,
    fontWeight: '900',
    includeFontPadding: false,
    lineHeight: 34,
    // Stretch to the tile: a lone narrow glyph ("I") can measure to zero width on iOS and vanish.
    alignSelf: 'stretch',
    textAlign: 'center',
  },
  characterCompact: { fontSize: 21, lineHeight: 24 },
  characterI: { transform: [{ scaleX: 1.18 }] },
  characterTablet: { fontSize: 45, fontWeight: '900', letterSpacing: -1, lineHeight: 50 },
});
