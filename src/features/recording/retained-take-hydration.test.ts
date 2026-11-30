import { describe, expect, it } from '@jest/globals';

import type { SavedDrop } from './saved-drops';
import { canShowRetainedTakeCard, createRetainedTakeHydrator } from './retained-take-hydration';

const take = { ownerId: 'owner-one', savedDropId: 'take-one' } as SavedDrop;

describe('retained take owner hydration', () => {
  it('clears the prior owner immediately and ignores their late load', async () => {
    let finishFirst!: (drops: SavedDrop[]) => void;
    const states: { ownerId: string | null; take: SavedDrop | null; loading: boolean }[] = [];
    const hydrator = createRetainedTakeHydrator(
      (ownerId) => ownerId === 'owner-one'
        ? new Promise<SavedDrop[]>((resolve) => { finishFirst = resolve; })
        : Promise.resolve([{ ...take, ownerId: 'owner-two', savedDropId: 'take-two' }]),
      (ownerId, saved, loading) => { states.push({ ownerId, take: saved, loading }); },
    );

    hydrator.transition('owner-one');
    expect(canShowRetainedTakeCard(take, hydrator.ownerId)).toBe(true);
    hydrator.transition('owner-two');
    expect(states.at(-1)).toEqual({ ownerId: 'owner-two', take: null, loading: true });
    expect(canShowRetainedTakeCard(take, hydrator.ownerId)).toBe(false);
    await Promise.resolve();
    finishFirst([take]);
    await Promise.resolve();
    expect(states.at(-1)?.take?.ownerId).toBe('owner-two');

    hydrator.transition(null);
    expect(states.at(-1)).toEqual({ ownerId: null, take: null, loading: false });
    expect(canShowRetainedTakeCard(take, hydrator.ownerId)).toBe(false);
  });

  it('rejects a mismatched owner returned by storage', async () => {
    const states: (SavedDrop | null)[] = [];
    const hydrator = createRetainedTakeHydrator(async () => [take], (_ownerId, saved) => { states.push(saved); });
    hydrator.transition('owner-two');
    await Promise.resolve();
    expect(states.at(-1)).toBeNull();
  });
});
