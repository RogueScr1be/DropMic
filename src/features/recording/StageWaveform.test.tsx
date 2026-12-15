import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { describe, expect, it } from '@jest/globals';

import { StageWaveform } from './StageWaveform';

describe('StageWaveform', () => {
  it('mounts, accepts new metering samples, and unmounts without throwing', () => {
    let tree!: ReactTestRenderer;
    expect(() => {
      act(() => { tree = create(<StageWaveform live meteringDb={-30} />); });
      act(() => { tree.update(<StageWaveform live meteringDb={-8} />); });
      act(() => { tree.update(<StageWaveform live={false} meteringDb={null} />); });
    }).not.toThrow();
    expect(tree.root.findAllByProps({ testID: 'stage-waveform' }).length).toBeGreaterThan(0);
    act(() => tree.unmount());
  });
});
