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
        positionSeconds={0}
        {...props}
      />,
    );
  });
  return tree;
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

  it('previews the touched position while dragging and seeks once on release', () => {
    const onSeek = jest.fn();
    const tree = mount({ durationSeconds: 30, onSeek, positionSeconds: 0 });
    const lane = tree.root.findByProps({ testID: 'post-record-scrubber' });
    act(() => lane.props.onLayout({ nativeEvent: { layout: { width: 200, height: 40, x: 0, y: 0 } } }));
    act(() => lane.props.onResponderGrant({ nativeEvent: { locationX: 50 } }));
    expect(JSON.stringify(tree.toJSON())).toContain('0:07');
    act(() => lane.props.onResponderMove({ nativeEvent: { locationX: 100 } }));
    expect(onSeek).not.toHaveBeenCalled();
    act(() => lane.props.onResponderRelease({ nativeEvent: { locationX: 100 } }));
    expect(onSeek).toHaveBeenCalledTimes(1);
    expect(onSeek).toHaveBeenCalledWith(15);
    act(() => tree.unmount());
  });

  it('is not a touch target when no seek handler is given', () => {
    const tree = mount({});
    const lane = tree.root.findByProps({ testID: 'post-record-scrubber' });
    expect(lane.props.onStartShouldSetResponder()).toBe(false);
    act(() => tree.unmount());
  });
});
