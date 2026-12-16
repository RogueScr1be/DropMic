import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, describe, expect, it, jest } from '@jest/globals';

import { SolariTickerRow } from './SolariTickerRow';
import { WELCOME_TICKER_WORDS } from './WelcomeScreen';
import { WELCOME_V2_CTA_MAX_WIDTH, WelcomeHeroTablet } from './WelcomeHeroTablet';

// Same minimal stubs WelcomeScreen's own test files already use: SolariTickerRow
// pulls in SolariBoard (for its stepping math), which imports solari-sound
// (and, transitively, expo-audio) — unavailable in this test environment.
jest.mock('@/features/solari/solari-sound', () => ({ useClackSound: () => () => undefined, tapSolariHaptic: () => undefined }));
jest.mock('expo-haptics', () => ({
  ImpactFeedbackStyle: { Medium: 'medium' },
  impactAsync: jest.fn(() => Promise.resolve()),
}));

let renderedTrees: ReactTestRenderer[] = [];

function render(props: Partial<React.ComponentProps<typeof WelcomeHeroTablet>> = {}) {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(
      <WelcomeHeroTablet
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

function fireStageLayout(tree: ReactTestRenderer, width = 720, height = 900) {
  act(() => {
    tree.root.findByProps({ testID: 'welcome-tablet-column' }).props.onLayout({ nativeEvent: { layout: { height, width, x: 0, y: 0 } } });
  });
}

afterEach(() => {
  renderedTrees.forEach((tree) => { act(() => { try { tree.unmount(); } catch { /* already unmounted */ } }); });
  renderedTrees = [];
});

describe('WelcomeHeroTablet', () => {
  it('renders the stage with the headline, the recessed Solari housing, the wordmark, and the tagline', () => {
    const tree = render();
    expect(tree.root.findAllByProps({ testID: 'welcome-tablet-column' }).length).toBeGreaterThan(0);
    expect(tree.root.findAllByProps({ testID: 'welcome-tablet-board-housing' }).length).toBeGreaterThan(0);
    // "Better" renders as one Animated.Text per letter, not a single string node.
    expect(tree.root.findAll((node) => node.props.children === 'B').length).toBeGreaterThan(0);
    expect(tree.root.findAll((node) => node.props.children === 'r').length).toBeGreaterThan(0);
    expect(tree.root.findAll((node) => node.props.children === 'DropMic').length).toBeGreaterThan(0);
    expect(tree.root.findAll((node) => node.props.children === 'Say').length).toBeGreaterThan(0);
    expect(tree.root.findAll((node) => node.props.children === 'Chest.').length).toBeGreaterThan(0);
  });

  it('starts the recording flow with a single tap on the Start button', () => {
    const onStart = jest.fn();
    const tree = render({ onStart });
    act(() => tree.root.findByProps({ accessibilityLabel: 'Start' }).props.onPress());
    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it('caps the Start button at the disciplined iPad width, never stretching edge to edge', () => {
    const tree = render();
    // Walk up from the button to find the ancestor carrying the capped width
    // — the same "wrapper carries the sizing, button carries the visuals"
    // split WelcomeScreen's own phone Start button already uses.
    let node = tree.root.findByProps({ accessibilityLabel: 'Start' }).parent;
    let found = false;
    while (node && !found) {
      const style = node.props.style;
      const entries = Array.isArray(style) ? style : [style];
      found = entries.some((entry: { maxWidth?: number } | undefined) => entry?.maxWidth === WELCOME_V2_CTA_MAX_WIDTH);
      node = node.parent;
    }
    expect(found).toBe(true);
  });

  it('computes the Solari housing tile size from the stage width it actually measures, not a fixed preset', () => {
    const narrowTree = render();
    fireStageLayout(narrowTree, 500, 700);
    const narrowTicker = narrowTree.root.findByType(SolariTickerRow);
    const wideTree = render();
    fireStageLayout(wideTree, 720, 900);
    const wideTicker = wideTree.root.findByType(SolariTickerRow);

    expect(narrowTicker.props.tileWidth).toBeGreaterThan(0);
    expect(wideTicker.props.tileWidth).toBeGreaterThan(narrowTicker.props.tileWidth);
  });

  it('shows the caller-supplied error message above Start without disabling it', () => {
    const onStart = jest.fn();
    const tree = render({ errorMessage: 'Unable to save your progress. Try again.', onStart });
    expect(tree.root.findAll((node) => node.props.children === 'Unable to save your progress. Try again.').length).toBeGreaterThan(0);
    act(() => tree.root.findByProps({ accessibilityLabel: 'Start' }).props.onPress());
    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it('renders cleanly under Reduced Motion, with Start still immediately tappable', () => {
    const onStart = jest.fn();
    const tree = render({ onStart, reducedMotion: true });
    expect(tree.root.findAll((node) => node.props.children === 'DropMic').length).toBeGreaterThan(0);
    act(() => tree.root.findByProps({ accessibilityLabel: 'Start' }).props.onPress());
    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it('splits an overridden supporting line into its own word-by-word row', () => {
    const tree = render({ supportingLine: 'Practice your next conversation.' });
    expect(tree.root.findAll((node) => node.props.children === 'Practice').length).toBeGreaterThan(0);
    expect(tree.root.findAll((node) => node.props.children === 'conversation.').length).toBeGreaterThan(0);
  });
});
