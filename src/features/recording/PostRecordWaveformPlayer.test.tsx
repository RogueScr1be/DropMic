import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { describe, expect, it, jest } from '@jest/globals';

import { PostRecordWaveformPlayer } from './PostRecordWaveformPlayer';
import { TAKE_WAVEFORM_BAR_COUNT } from './take-waveform';

function mount(props: Partial<React.ComponentProps<typeof PostRecordWaveformPlayer>> = {}) {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(
      <PostRecordWaveformPlayer
        bars={Array.from({ length: TAKE_WAVEFORM_BAR_COUNT }, () => 0.5)}
        durationSeconds={30}
        isPlaying={false}
        onPause={jest.fn()}
        onPlay={jest.fn()}
        onSeek={jest.fn()}
        positionSeconds={0}
        {...props}
      />,
    );
  });
  return tree;
}

function scrubber(tree: ReactTestRenderer) {
  return tree.root.findByProps({ testID: 'post-record-player-scrubber' });
}

/** The real width PanResponder's handlers close over comes from onLayout — simulate it the same way RN would. */
function layoutScrubber(tree: ReactTestRenderer, width: number) {
  act(() => scrubber(tree).props.onLayout({ nativeEvent: { layout: { height: 40, width, x: 0, y: 0 } } }));
}

describe('PostRecordWaveformPlayer', () => {
  it('offers Play Drop when stopped and calls onPlay', () => {
    const onPlay = jest.fn();
    const tree = mount({ onPlay });
    act(() => tree.root.findByProps({ accessibilityLabel: 'Play Drop' }).props.onPress());
    expect(onPlay).toHaveBeenCalledTimes(1);
    act(() => tree.unmount());
  });

  it('offers Pause while playing and calls onPause', () => {
    const onPause = jest.fn();
    const tree = mount({ isPlaying: true, onPause });
    act(() => tree.root.findByProps({ accessibilityLabel: 'Pause' }).props.onPress());
    expect(onPause).toHaveBeenCalledTimes(1);
    act(() => tree.unmount());
  });

  it('shows elapsed and total time, and tolerates missing waveform levels', () => {
    const tree = mount({ bars: null, positionSeconds: 12, durationSeconds: 30 });
    expect(JSON.stringify(tree.toJSON())).toContain('0:12');
    expect(JSON.stringify(tree.toJSON())).toContain('0:30');
    act(() => tree.unmount());
  });

  it('seeks to the dragged fraction of the track on grant and on move', () => {
    const onSeek = jest.fn();
    const tree = mount({ durationSeconds: 40, onSeek, positionSeconds: 0 });
    layoutScrubber(tree, 200);
    act(() => scrubber(tree).props.onResponderGrant({ nativeEvent: { locationX: 100 } }));
    expect(onSeek).toHaveBeenCalledWith(20);
    act(() => scrubber(tree).props.onResponderMove({ nativeEvent: { locationX: 50 } }));
    expect(onSeek).toHaveBeenCalledWith(10);
    act(() => tree.unmount());
  });

  it('clamps a drag past either edge of the track', () => {
    const onSeek = jest.fn();
    const tree = mount({ durationSeconds: 40, onSeek });
    layoutScrubber(tree, 200);
    act(() => scrubber(tree).props.onResponderMove({ nativeEvent: { locationX: -50 } }));
    expect(onSeek).toHaveBeenLastCalledWith(0);
    act(() => scrubber(tree).props.onResponderMove({ nativeEvent: { locationX: 500 } }));
    expect(onSeek).toHaveBeenLastCalledWith(40);
    act(() => tree.unmount());
  });

  it('shows the dragged position immediately, ahead of the real playback status catching up', () => {
    const tree = mount({ durationSeconds: 40, positionSeconds: 0 });
    layoutScrubber(tree, 200);
    act(() => scrubber(tree).props.onResponderGrant({ nativeEvent: { locationX: 150 } }));
    // positionSeconds prop is still 0 (the real status poll hasn't landed yet) —
    // the label must already read the dragged 30s, not the stale 0.
    expect(JSON.stringify(tree.toJSON())).toContain('0:30');
    act(() => tree.unmount());
  });

  it('does nothing on a drag before the track has reported a layout width', () => {
    const onSeek = jest.fn();
    const tree = mount({ onSeek });
    act(() => scrubber(tree).props.onResponderGrant({ nativeEvent: { locationX: 50 } }));
    expect(onSeek).not.toHaveBeenCalled();
    act(() => tree.unmount());
  });

  it('steps forward and backward through VoiceOver\'s increment/decrement actions', () => {
    const onSeek = jest.fn();
    const tree = mount({ durationSeconds: 40, onSeek, positionSeconds: 10 });
    act(() => scrubber(tree).props.onAccessibilityAction({ nativeEvent: { actionName: 'increment' } }));
    expect(onSeek).toHaveBeenLastCalledWith(12);
    act(() => scrubber(tree).props.onAccessibilityAction({ nativeEvent: { actionName: 'decrement' } }));
    expect(onSeek).toHaveBeenLastCalledWith(8);
    act(() => tree.unmount());
  });

  it('clamps VoiceOver stepping at either end of the take', () => {
    const onSeek = jest.fn();
    const tree = mount({ durationSeconds: 40, onSeek, positionSeconds: 39 });
    act(() => scrubber(tree).props.onAccessibilityAction({ nativeEvent: { actionName: 'increment' } }));
    expect(onSeek).toHaveBeenLastCalledWith(40);
    const treeAtStart = mount({ durationSeconds: 40, onSeek, positionSeconds: 1 });
    act(() => scrubber(treeAtStart).props.onAccessibilityAction({ nativeEvent: { actionName: 'decrement' } }));
    expect(onSeek).toHaveBeenLastCalledWith(0);
    act(() => tree.unmount());
    act(() => treeAtStart.unmount());
  });
});
