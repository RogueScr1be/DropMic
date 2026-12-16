import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { describe, expect, it } from '@jest/globals';

import { HoldToCancelLiquidFill } from './HoldToCancelLiquidFill';

describe('HoldToCancelLiquidFill', () => {
  it('mounts and unmounts cleanly at any progress, including zero', () => {
    let tree: ReactTestRenderer;
    expect(() => {
      act(() => {
        tree = create(<HoldToCancelLiquidFill progress={0} testID="hold-to-cancel-progress" />);
      });
    }).not.toThrow();
    expect(() => {
      act(() => {
        tree!.update(<HoldToCancelLiquidFill progress={0.5} testID="hold-to-cancel-progress" />);
      });
    }).not.toThrow();
    expect(() => {
      act(() => {
        tree!.unmount();
      });
    }).not.toThrow();
  });

  it('carries the exact progress it was given, for the caller to drive the wave from', () => {
    let tree: ReactTestRenderer;
    act(() => {
      tree = create(<HoldToCancelLiquidFill progress={0.72} testID="hold-to-cancel-progress" />);
    });
    expect(tree!.root.findByProps({ testID: 'hold-to-cancel-progress' }).props.progress).toBe(0.72);
    act(() => {
      tree!.unmount();
    });
  });
});
