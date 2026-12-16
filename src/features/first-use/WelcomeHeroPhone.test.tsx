import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { Dimensions } from 'react-native';

import { SolariTickerRow } from './SolariTickerRow';
import { WELCOME_TICKER_WORDS } from './WelcomeScreen';
import { WelcomeHeroPhone } from './WelcomeHeroPhone';

// Same minimal stubs WelcomeScreen's own test files already use: SolariTickerRow
// pulls in SolariBoard (for its stepping math), which imports solari-sound
// (and, transitively, expo-audio) — unavailable in this test environment.
jest.mock('@/features/solari/solari-sound', () => ({ useClackSound: () => () => undefined, tapSolariHaptic: () => undefined }));
jest.mock('expo-haptics', () => ({
  ImpactFeedbackStyle: { Medium: 'medium' },
  impactAsync: jest.fn(() => Promise.resolve()),
}));

const ORIGINAL_WINDOW = Dimensions.get('window');

function setWindow(width: number, height: number) {
  Dimensions.set({ window: { ...ORIGINAL_WINDOW, height, width } });
}

let renderedTrees: ReactTestRenderer[] = [];

function render(props: Partial<React.ComponentProps<typeof WelcomeHeroPhone>> = {}) {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(
      <WelcomeHeroPhone
        onStart={jest.fn()}
        reducedMotion={false}
        supportingLine="Say It With Your Chest."
        words={WELCOME_TICKER_WORDS}
        {...props}
      />,
    );
  });
  renderedTrees.push(tree);
  return tree;
}

function fireStageLayout(tree: ReactTestRenderer, width = 390, height = 844) {
  act(() => {
    tree.root.findByProps({ testID: 'welcome-phone-stage' }).props.onLayout({ nativeEvent: { layout: { height, width, x: 0, y: 0 } } });
  });
}

afterEach(() => {
  renderedTrees.forEach((tree) => { act(() => { try { tree.unmount(); } catch { /* already unmounted */ } }); });
  renderedTrees = [];
  setWindow(ORIGINAL_WINDOW.width, ORIGINAL_WINDOW.height);
});

describe('WelcomeHeroPhone', () => {
  it('renders the vertical stage with the headline, the recessed Solari housing, the wordmark, and the tagline', () => {
    setWindow(390, 844);
    const tree = render();
    expect(tree.root.findAllByProps({ testID: 'welcome-phone-stage' }).length).toBeGreaterThan(0);
    expect(tree.root.findAllByProps({ testID: 'welcome-phone-board-housing' }).length).toBeGreaterThan(0);
    // "Better" renders as one Animated.Text per letter, not a single string node.
    expect(tree.root.findAll((node) => node.props.children === 'B').length).toBeGreaterThan(0);
    expect(tree.root.findAll((node) => node.props.children === 'r').length).toBeGreaterThan(0);
    expect(tree.root.findAll((node) => node.props.children === 'DropMic').length).toBeGreaterThan(0);
    expect(tree.root.findAll((node) => node.props.children === 'Say').length).toBeGreaterThan(0);
    expect(tree.root.findAll((node) => node.props.children === 'Chest.').length).toBeGreaterThan(0);
  });

  it('starts the recording flow with a single tap on the Start button', () => {
    setWindow(390, 844);
    const onStart = jest.fn();
    const tree = render({ onStart });
    act(() => tree.root.findByProps({ accessibilityLabel: 'Start' }).props.onPress());
    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it('stretches the Start button to the full stage width, never a capped column like the iPad stage', () => {
    setWindow(390, 844);
    const tree = render();
    let node = tree.root.findByProps({ accessibilityLabel: 'Start' }).parent;
    let found = false;
    while (node && !found) {
      const style = node.props.style;
      const entries = Array.isArray(style) ? style : [style];
      found = entries.some((entry: { width?: string | number } | undefined) => entry?.width === '100%');
      node = node.parent;
    }
    expect(found).toBe(true);
  });

  it('shrinks the headline on narrow (<380pt) devices like iPhone SE, and uses the default size on wider phones', () => {
    setWindow(375, 667);
    const narrowTree = render();
    const narrowLetter = narrowTree.root.findAll((node) => node.props.children === 'B')[0];
    const narrowStyle = [narrowLetter.props.style].flat(Infinity);
    const narrowFontSize = narrowStyle.find((entry: { fontSize?: number }) => typeof entry?.fontSize === 'number')?.fontSize;

    setWindow(430, 932);
    const wideTree = render();
    const wideLetter = wideTree.root.findAll((node) => node.props.children === 'B')[0];
    const wideStyle = [wideLetter.props.style].flat(Infinity);
    const wideFontSize = wideStyle.find((entry: { fontSize?: number }) => typeof entry?.fontSize === 'number')?.fontSize;

    expect(narrowFontSize).toBe(48);
    expect(wideFontSize).toBe(54);
  });

  it('computes the Solari housing tile size from the stage width it actually measures, fitting all 12 columns with zero overflow on both a compact and a large iPhone', () => {
    setWindow(375, 667);
    const compactTree = render();
    fireStageLayout(compactTree, 335, 600); // 375 - 2*20 horizontal padding
    const compactTicker = compactTree.root.findByType(SolariTickerRow);

    setWindow(430, 932);
    const largeTree = render();
    fireStageLayout(largeTree, 390, 800); // 430 - 2*20
    const largeTicker = largeTree.root.findByType(SolariTickerRow);

    expect(compactTicker.props.tileWidth).toBeGreaterThan(0);
    expect(largeTicker.props.tileWidth).toBeGreaterThan(compactTicker.props.tileWidth);
    // "CONVERSATION" (12 characters) must fit: 12 tiles + 11 gaps within the
    // measured stage width, with no column spilling past it.
    const totalCompactWidth = compactTicker.props.tileWidth * 12 + 3 * 11 + 8 * 2;
    expect(totalCompactWidth).toBeLessThanOrEqual(335 + 1); // +1: rounding slack
  });

  it('shows the caller-supplied error message above Start without disabling it', () => {
    setWindow(390, 844);
    const onStart = jest.fn();
    const tree = render({ errorMessage: 'Unable to save your progress. Try again.', onStart });
    expect(tree.root.findAll((node) => node.props.children === 'Unable to save your progress. Try again.').length).toBeGreaterThan(0);
    act(() => tree.root.findByProps({ accessibilityLabel: 'Start' }).props.onPress());
    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it('renders cleanly under Reduced Motion, with Start still immediately tappable', () => {
    setWindow(390, 844);
    const onStart = jest.fn();
    const tree = render({ onStart, reducedMotion: true });
    expect(tree.root.findAll((node) => node.props.children === 'DropMic').length).toBeGreaterThan(0);
    act(() => tree.root.findByProps({ accessibilityLabel: 'Start' }).props.onPress());
    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it('splits an overridden supporting line into its own word-by-word row', () => {
    setWindow(390, 844);
    const tree = render({ supportingLine: 'Practice your next conversation.' });
    expect(tree.root.findAll((node) => node.props.children === 'Practice').length).toBeGreaterThan(0);
    expect(tree.root.findAll((node) => node.props.children === 'conversation.').length).toBeGreaterThan(0);
  });
});
