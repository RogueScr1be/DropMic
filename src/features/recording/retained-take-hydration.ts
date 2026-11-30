import type { SavedDrop } from './saved-drops';

export function canShowRetainedTakeCard(take: SavedDrop | null, ownerId: string | null): boolean {
  return Boolean(ownerId && take?.ownerId === ownerId);
}

export function createRetainedTakeHydrator(
  load: (ownerId: string) => Promise<SavedDrop[]>,
  publish: (ownerId: string | null, take: SavedDrop | null, hydrating: boolean) => void,
) {
  let ownerId: string | null = null;
  let generation = 0;
  let initialized = false;

  return {
    get ownerId() { return ownerId; },
    get initialized() { return initialized; },
    transition(nextOwnerId: string | null) {
      if (initialized && ownerId === nextOwnerId) return;
      initialized = true;
      ownerId = nextOwnerId;
      const requestGeneration = ++generation;
      publish(nextOwnerId, null, Boolean(nextOwnerId));
      if (!nextOwnerId) return;
      void load(nextOwnerId).then((drops) => {
        if (generation !== requestGeneration || ownerId !== nextOwnerId) return;
        publish(nextOwnerId, drops.find((drop) => drop.ownerId === nextOwnerId) ?? null, false);
      }).catch(() => {
        if (generation === requestGeneration && ownerId === nextOwnerId) publish(nextOwnerId, null, false);
      });
    },
    invalidate() { generation += 1; },
  };
}
