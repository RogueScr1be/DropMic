import { act, create } from 'react-test-renderer';
import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { Dimensions } from 'react-native';

import { WelcomeScreen } from './WelcomeScreen';

// WelcomeScreen renders the Solari ticker, which plays a clack sound via
// expo-audio — unavailable in this test environment. Same minimal stub as
// solari-sound.test.tsx. (Jest hoists this above the imports above at run
// time regardless of its textual position here.)
jest.mock('expo-audio', () => ({
  setAudioModeAsync: jest.fn(() => Promise.resolve()),
  setIsAudioActiveAsync: jest.fn(() => Promise.resolve()),
  useAudioPlayer: jest.fn(() => ({ pause: jest.fn(), play: jest.fn(), seekTo: jest.fn(() => Promise.resolve()) })),
}));

const ORIGINAL_WINDOW = Dimensions.get('window');

function setWindow(width: number, height: number) {
  Dimensions.set({ window: { ...ORIGINAL_WINDOW, width, height } });
}

describe('WelcomeScreen', () => {
  afterEach(() => {
    setWindow(ORIGINAL_WINDOW.width, ORIGINAL_WINDOW.height);
  });

  it('uses the phone layout (no centered/capped tablet column) at phone dimensions', () => {
    setWindow(390, 844);
    let tree!: ReturnType<typeof create>;
    act(() => {
      tree = create(<WelcomeScreen onStart={jest.fn()} />);
    });
    expect(tree.root.findAllByProps({ testID: 'welcome-tablet-column' }).length).toBe(0);
    expect(tree.root.findByProps({ accessibilityLabel: 'Start' })).toBeTruthy();
    act(() => tree.unmount());
  });

  it('switches to a centered, width-capped column at tablet dimensions', () => {
    setWindow(820, 1180);
    let tree!: ReturnType<typeof create>;
    act(() => {
      tree = create(<WelcomeScreen onStart={jest.fn()} />);
    });
    expect(tree.root.findAllByProps({ testID: 'welcome-tablet-column' }).length).toBeGreaterThan(0);
    expect(tree.root.findByProps({ accessibilityLabel: 'Start' })).toBeTruthy();
    act(() => tree.unmount());
  });

  it('still starts the recording flow with a single tap on tablet', () => {
    setWindow(820, 1180);
    const onStart = jest.fn();
    let tree!: ReturnType<typeof create>;
    act(() => {
      tree = create(<WelcomeScreen onStart={onStart} />);
    });
    act(() => tree.root.findByProps({ accessibilityLabel: 'Start' }).props.onPress());
    expect(onStart).toHaveBeenCalledTimes(1);
    act(() => tree.unmount());
  });
});
