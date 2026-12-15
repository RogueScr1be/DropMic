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
});
