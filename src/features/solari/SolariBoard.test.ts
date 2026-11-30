import React from 'react';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { Animated, AppState, StyleSheet, Text } from 'react-native';
import { act, create } from 'react-test-renderer';

import { createCompletionGate, shouldAnimateSolari } from '@/features/first-use/first-use-flow';
import { colors } from '@/ui/theme';
import { TOPIC_CATALOG } from '@/features/topics/topic-catalog';
import {
  buildSolariGrid,
  SOLARI_COLUMN_COUNT,
  SOLARI_MAX_TILE_COUNT,
  SOLARI_MIN_TILE_COUNT,
  SOLARI_CHARACTER_ORDER,
  SOLARI_FLIP_DURATION_MS,
  SOLARI_ROW_COUNT,
  SolariBoard,
  hasRevealedSolari,
  resetRevealedSolariForTests,
  solariFlipSequence,
  solariRevealDuration,
  solariRevealSteps,
  solariTileSteps,
} from './SolariBoard';

jest.mock('./solari-sound', () => ({ useClackSound: () => () => undefined, tapSolariHaptic: () => undefined }));

function renderBoard(prompt: string, revealKey = 0) {
  let tree: ReturnType<typeof create>;
  act(() => {
    tree = create(React.createElement(SolariBoard, {
      density: 'phone',
      onComplete: () => undefined,
      prompt,
      reducedMotion: true,
      revealKey,
    }));
  });
  return tree!;
}

describe('Solari board contracts', () => {
  it('disables movement when reduced motion is enabled', () => {
    expect(shouldAnimateSolari(true)).toBe(false);
    expect(shouldAnimateSolari(false)).toBe(true);
  });

  it('uses a static completion path when reduced motion is enabled', () => {
    let completions = 0;
    const complete = createCompletionGate(() => {
      completions += 1;
    });

    complete();
    complete();

    expect(completions).toBe(1);
  });

  it('renders exactly five rows with adaptive physical columns', () => {
    const tree = renderBoard('Short prompt?');
    const rows = tree.root.findAll((node) => typeof node.props.testID === 'string' && node.props.testID.startsWith('solari-row-'));
    const tiles = tree.root.findAll((node) => typeof node.props.testID === 'string' && node.props.testID.startsWith('solari-tile-'));
    const rowIds = new Set(rows.map((row) => row.props.testID));
    const tileIds = new Set(tiles.map((tile) => tile.props.testID));

    expect(rowIds.size).toBe(SOLARI_ROW_COUNT);
    expect(tileIds.size).toBeGreaterThanOrEqual(SOLARI_MIN_TILE_COUNT);
    expect(tileIds.size).toBeLessThanOrEqual(SOLARI_MAX_TILE_COUNT);
    rows.forEach((row) => {
      const renderedTileIds = new Set(
        row
          .findAll((node) => typeof node.props.testID === 'string' && node.props.testID.startsWith('solari-tile-'))
          .map((tile) => tile.props.testID),
      );
      expect(renderedTileIds.size).toBeGreaterThanOrEqual(SOLARI_COLUMN_COUNT);
    });
    buildSolariGrid('Short prompt?').forEach((row) => expect(row.length).toBeGreaterThanOrEqual(SOLARI_COLUMN_COUNT));
  });

  it('wraps by whole words into a complete adaptive grid', () => {
    const prompt = 'Which everyday invention deserves more credit?';
    const grid = buildSolariGrid(prompt);

    expect(Array.from(prompt)).toHaveLength(46);
    expect(grid.flat()).toHaveLength(60);
    expect(grid.map((row) => row.join(''))).toEqual([
      'WHICH',
      'EVERYDAY',
      'INVENTION',
      'DESERVES',
      'MORE CREDIT?',
    ]);
    grid.forEach((row) => expect(row).toHaveLength(12));
  });

  it('avoids excessive inter-word gaps and missing letters', () => {
    const smallJoyRows = buildSolariGrid('What is a small joy you make time for?').map((row) => row.join(''));
    const changedRows = buildSolariGrid('What is something you changed your mind about?').map((row) => row.join(''));

    expect(smallJoyRows).toContain('WHAT IS A');
    expect(changedRows).toContain('YOU CHANGED');
    [...smallJoyRows, ...changedRows].forEach((row) => {
      expect(row).not.toMatch(/ {2,}/);
      expect(row).not.toContain('TME');
    });
  });

  it('preserves every non-space character from each catalog prompt', () => {
    TOPIC_CATALOG.forEach((topic) => {
      const expected = topic.prompt.toUpperCase().replace(/\s/g, '');
      const actual = buildSolariGrid(topic.prompt).flat().join('').replace(/\s/g, '');

      expect(actual).toBe(expected);
    });
  });

  it('keeps common words intact instead of splitting them across rows', () => {
    const grid = buildSolariGrid('What could you teach someone in ten minutes?');
    const rows = grid.map((row) => row.join(''));

    expect(rows).toContain('MINUTES?');
    rows.forEach((row, index) => {
      expect(row).not.toMatch(/MINU$|^TES/);
      expect(grid[index]).toHaveLength(SOLARI_COLUMN_COUNT);
    });
  });

  it('keeps the natural prompt accessible while rendering blank space tiles silently', () => {
    const prompt = 'A pause, then: go!';
    const tree = renderBoard(prompt);
    const board = tree.root.findByProps({ accessibilityLabel: `Speaking prompt: ${prompt}` });
    const emptyTile = tree.root.findByProps({ testID: 'solari-tile-1' });

    expect(board.props.accessibilityRole).toBe('text');
    expect(emptyTile.findByType(Text).props.children).toBe('');
    expect(buildSolariGrid(prompt).map((row) => row.join(''))).toContain('A PAUSE,');
  });

  it('retains the fixed grid after a reroll on the reduced-motion path', () => {
    const tree = renderBoard('First prompt.', 1);
    act(() => {
      tree.update(React.createElement(SolariBoard, {
        density: 'tablet',
        onComplete: () => undefined,
        prompt: 'New drop!',
        reducedMotion: true,
        revealKey: 2,
      }));
    });

    const tileIds = new Set(
      tree.root
        .findAll((node) => typeof node.props.testID === 'string' && node.props.testID.startsWith('solari-tile-'))
        .map((tile) => tile.props.testID),
    );
    expect(tileIds.size).toBeGreaterThanOrEqual(SOLARI_MIN_TILE_COUNT);
    expect(tileIds.size).toBeLessThanOrEqual(SOLARI_MAX_TILE_COUNT);
  });
});

describe('Solari arrival motion', () => {
  beforeEach(() => resetRevealedSolariForTests());
  afterEach(() => { jest.useRealTimers(); });

  function renderAnimated(prompt: string) {
    let tree: ReturnType<typeof create>;
    act(() => {
      tree = create(React.createElement(SolariBoard, {
        density: 'phone',
        onComplete: () => undefined,
        prompt,
        reducedMotion: false,
        revealKey: 0,
      }));
    });
    return tree!;
  }

  it('counts each tile forward through the drum to its own character, starting blank', () => {
    expect(solariFlipSequence('D', 4)).toEqual(['', 'A', 'B', 'C', 'D']);
    expect(solariFlipSequence('B', 4)).toEqual(['', SOLARI_CHARACTER_ORDER.at(-2), SOLARI_CHARACTER_ORDER.at(-1), 'A', 'B']);
    expect(solariFlipSequence('', 0)).toEqual(['']);
    expect(solariTileSteps(' ', 0, 0, 0)).toBe(0);
    expect(solariTileSteps('A', 0, 5, 0)).toBeGreaterThan(solariTileSteps('A', 0, 0, 0));
  });

  it('lands the whole board in under two seconds, top rows first', () => {
    TOPIC_CATALOG.forEach((topic) => {
      expect(solariRevealDuration(buildSolariGrid(topic.prompt))).toBeLessThanOrEqual(2000);
    });
    const rows = buildSolariGrid('A b c d e f g h i j k l m n o');
    expect(solariRevealSteps(rows)).toBeGreaterThan(solariRevealSteps(rows.slice(0, 1)));
  });

  it('drives every flap from one native-driver clock and stops on unmount', () => {
    jest.useFakeTimers();
    const animation = { start: jest.fn(), stop: jest.fn() } as unknown as ReturnType<typeof Animated.timing>;
    const timing = jest.spyOn(Animated, 'timing').mockReturnValue(animation);
    const tree = renderAnimated('Short prompt?');
    act(() => { jest.advanceTimersByTime(SOLARI_FLIP_DURATION_MS * 3); });
    expect(timing.mock.calls.length).toBeGreaterThanOrEqual(3);
    expect(timing.mock.calls.every(([, config]) => config.useNativeDriver === true && config.duration === SOLARI_FLIP_DURATION_MS)).toBe(true);
    act(() => tree.unmount());
    expect(animation.stop).toHaveBeenCalled();
    timing.mockRestore();
    jest.useRealTimers();
  });

  it('shows the final prompt once the clock finishes and keeps the prompt label throughout', () => {
    jest.useFakeTimers();
    const prompt = 'Should health care be a human right?';
    const completed = jest.fn();
    let tree!: ReturnType<typeof create>;
    act(() => {
      tree = create(React.createElement(SolariBoard, { density: 'phone', onComplete: completed, prompt, reducedMotion: false, revealKey: 0 }));
    });
    expect(tree.root.findByProps({ accessibilityLabel: `Speaking prompt: ${prompt}` })).toBeTruthy();
    act(() => { jest.advanceTimersByTime(solariRevealDuration(buildSolariGrid(prompt)) + SOLARI_FLIP_DURATION_MS); });
    expect(completed).toHaveBeenCalledTimes(1);
    const seen = new Set<string>();
    const rendered = tree.root.findAll((node) => node.props.testID?.startsWith?.('solari-tile-'))
      .filter((tile) => !seen.has(tile.props.testID) && Boolean(seen.add(tile.props.testID)))
      .map((tile) => tile.findAllByType(Text).map((text) => text.props.children).join(''))
      .join('');
    expect(rendered.replace(/\s/g, '')).toBe(prompt.toUpperCase().replace(/\s/g, ''));
    act(() => tree.unmount());
    jest.useRealTimers();
  });

  it('stretches each character across its tile so a lone "I" cannot shrink to nothing', () => {
    const tree = renderAnimated('Is it fine?');
    const tile = tree.root.findAll((node) => node.props.testID === 'solari-tile-0')[0];
    const style = StyleSheet.flatten(tile.findAllByType(Text)[0].props.style);
    expect(style).toEqual(expect.objectContaining({ alignSelf: 'stretch', textAlign: 'center' }));
    act(() => tree.unmount());
  });

  it('lands a newly revealed prompt on a native-driver clock, then shows the same revealId settled immediately', () => {
    jest.useFakeTimers();
    const prompt = 'Returning prompt?';
    const firstComplete = jest.fn();
    expect(hasRevealedSolari(`0:${prompt}`)).toBe(false);
    let first!: ReturnType<typeof create>;
    act(() => {
      first = create(React.createElement(SolariBoard, { density: 'phone', onComplete: firstComplete, prompt, reducedMotion: false, revealKey: 0 }));
    });
    act(() => { jest.advanceTimersByTime(solariRevealDuration(buildSolariGrid(prompt)) + SOLARI_FLIP_DURATION_MS); });
    expect(firstComplete).toHaveBeenCalledTimes(1);
    expect(hasRevealedSolari(`0:${prompt}`)).toBe(true);
    act(() => first.unmount());

    // Returning to the same prompt (e.g. the back button from duration selection) must not re-run the drum,
    // and must call onComplete without waiting for any clock, so "Let's Go!" is never delayed.
    const animation = { start: jest.fn(), stop: jest.fn() } as unknown as ReturnType<typeof Animated.timing>;
    const timing = jest.spyOn(Animated, 'timing').mockReturnValue(animation);
    const secondComplete = jest.fn();
    let second!: ReturnType<typeof create>;
    act(() => {
      second = create(React.createElement(SolariBoard, { density: 'phone', onComplete: secondComplete, prompt, reducedMotion: false, revealKey: 0 }));
    });
    act(() => { jest.runOnlyPendingTimers(); });
    expect(timing).not.toHaveBeenCalled();
    expect(secondComplete).toHaveBeenCalledTimes(1);
    const rendered = second.root.findAll((node) => node.props.testID === 'solari-tile-0')[0].findAllByType(Text)[0].props.children;
    expect(rendered).toBe(prompt.toUpperCase()[0]);
    act(() => second.unmount());
    timing.mockRestore();
  });

  it('renders DropMic\'s dark-neutral tile with warm cream letters', () => {
    const tree = renderAnimated('Is it fine?');
    const tile = tree.root.findAll((node) => node.props.testID === 'solari-tile-0' && Boolean(node.props.style)).at(-1)!;
    const cellStyle = StyleSheet.flatten(tile.props.style);
    const textStyle = StyleSheet.flatten(tile.findAllByType(Text)[0].props.style);
    expect(cellStyle.backgroundColor).toBe(colors.board);
    expect(textStyle.color).toBe(colors.boardCell);
    act(() => tree.unmount());
  });

  it('settles immediately when the app leaves the foreground', () => {
    const animation = { start: jest.fn(), stop: jest.fn() } as unknown as ReturnType<typeof Animated.timing>;
    jest.spyOn(Animated, 'timing').mockReturnValue(animation);
    let listener: ((state: string) => void) | undefined;
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, callback) => {
      listener = callback as (state: string) => void;
      return { remove: jest.fn() } as unknown as ReturnType<typeof AppState.addEventListener>;
    });
    const completed = jest.fn();
    let tree: ReturnType<typeof create>;
    act(() => {
      tree = create(React.createElement(SolariBoard, { density: 'phone', onComplete: completed, prompt: 'Go now', reducedMotion: false, revealKey: 0 }));
    });
    act(() => listener?.('background'));
    expect(completed).toHaveBeenCalledTimes(1);
    act(() => tree!.unmount());
    jest.restoreAllMocks();
  });
});
