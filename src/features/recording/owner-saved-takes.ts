import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

import { localCompletedTakeFileExists } from './local-completed-take';
import { getSavedDropInventory, getSavedTakeTwoPair, type SavedDrop, type SavedDropInventoryEntry } from './saved-drops';

export type SavedTakeOption = {
  id: string;
  clientAttemptId: string;
  label: string;
  order: number;
  prompt: string;
  durationSeconds: SavedDrop['selectedDurationSeconds'];
  audioAvailable: boolean;
};

export type SavedTakePlayback = {
  takeId: string | null;
  state: 'idle' | 'loading' | 'playing' | 'unavailable' | 'error';
};

export type OwnerSavedTakes = {
  takes: SavedTakeOption[];
  pairedTakes: SavedTakeOption[];
  hydrating: boolean;
  selectedTakeId: string | null;
  playback: SavedTakePlayback;
  selectTake: (id: string) => Promise<void>;
  playTake: (id: string) => Promise<void>;
  stopPlayback: () => Promise<void>;
  refresh: () => Promise<void>;
};

type AudioPlayer = {
  play: (uri: string) => Promise<void>;
  stopPlayback: () => Promise<void>;
  isPlaying: boolean;
};

type Dependencies = {
  load?: typeof getSavedDropInventory;
  fileExists?: (uri: string) => boolean | Promise<boolean>;
};

type Snapshot = {
  ownerId: string | null;
  entries: SavedDropInventoryEntry[];
  selectedTakeId: string | null;
  playback: SavedTakePlayback;
};

const IDLE: SavedTakePlayback = { takeId: null, state: 'idle' };

export function useOwnerSavedTakes(
  ownerId: string | null,
  player: AudioPlayer,
  dependencies: Dependencies = {},
): OwnerSavedTakes {
  const [snapshot, setSnapshot] = useState<Snapshot>({ ownerId: null, entries: [], selectedTakeId: null, playback: IDLE });
  const activeOwner = useRef(ownerId);
  const generation = useRef(0);
  const playbackOperation = useRef(0);
  const playbackTask = useRef<Promise<void>>(Promise.resolve());
  const playerRef = useRef(player);
  const mounted = useRef(false);
  const observedPlayingOperation = useRef<number | null>(null);

  useLayoutEffect(() => {
    activeOwner.current = ownerId;
    generation.current += 1;
    playbackOperation.current += 1;
  }, [ownerId]);
  useLayoutEffect(() => {
    playerRef.current = player;
  }, [player]);
  // Mask old-owner data during the render before the cleanup effect runs.
  const visible = snapshot.ownerId === ownerId ? snapshot : { ownerId, entries: [], selectedTakeId: null, playback: IDLE };
  const load = dependencies.load ?? getSavedDropInventory;
  const fileExists = dependencies.fileExists ?? localCompletedTakeFileExists;
  const queuePlayback = useCallback((work: () => Promise<void>) => {
    const task = playbackTask.current.then(work, work);
    playbackTask.current = task.catch(() => undefined);
    return task;
  }, []);

  const refresh = useCallback(async () => {
    const requestedOwner = ownerId;
    const requestGeneration = ++generation.current;
    if (!requestedOwner) {
      setSnapshot({ ownerId: null, entries: [], selectedTakeId: null, playback: IDLE });
      return;
    }
    let entries: SavedDropInventoryEntry[];
    try {
      entries = (await load(requestedOwner)).filter(({ drop }) => drop.ownerId === requestedOwner);
    } catch {
      entries = [];
    }
    if (activeOwner.current !== requestedOwner || generation.current !== requestGeneration) return;
    setSnapshot((previous) => ({
      ownerId: requestedOwner,
      entries,
      selectedTakeId: previous.ownerId === requestedOwner && entries.some(({ drop }) => drop.savedDropId === previous.selectedTakeId)
        ? previous.selectedTakeId
        : entries[0]?.drop.savedDropId ?? null,
      playback: previous.ownerId === requestedOwner ? previous.playback : IDLE,
    }));
  }, [load, ownerId]);

  useEffect(() => {
    void Promise.resolve().then(refresh);
    return () => { generation.current += 1; };
  }, [refresh]);

  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    playbackOperation.current += 1;
    observedPlayingOperation.current = null;
    void queuePlayback(() => playerRef.current.stopPlayback()).catch(() => undefined);
  }, [ownerId, queuePlayback]);

  useEffect(() => {
    if (player.isPlaying) {
      observedPlayingOperation.current = playbackOperation.current;
      return;
    }
    const finishedOperation = observedPlayingOperation.current;
    observedPlayingOperation.current = null;
    if (finishedOperation === null || finishedOperation !== playbackOperation.current) return;
    setSnapshot((previous) => previous.ownerId === ownerId && previous.playback.state === 'playing'
      ? { ...previous, playback: IDLE }
      : previous);
  }, [ownerId, player.isPlaying]);

  const stopPlayback = useCallback(async () => {
    playbackOperation.current += 1;
    try {
      await queuePlayback(() => playerRef.current.stopPlayback());
      setSnapshot((previous) => previous.ownerId === activeOwner.current ? { ...previous, playback: IDLE } : previous);
    } catch {
      setSnapshot((previous) => previous.ownerId === activeOwner.current
        ? { ...previous, playback: { takeId: previous.playback.takeId, state: 'error' } }
        : previous);
    }
  }, [queuePlayback]);

  const selectTake = useCallback(async (id: string) => {
    if (!visible.entries.some(({ drop }) => drop.savedDropId === id) || !ownerId || activeOwner.current !== ownerId) return;
    const operation = ++playbackOperation.current;
    observedPlayingOperation.current = null;
    try {
      await queuePlayback(() => playerRef.current.stopPlayback());
    } catch {
      if (activeOwner.current === ownerId && playbackOperation.current === operation) {
        setSnapshot((previous) => previous.ownerId === ownerId
          ? { ...previous, playback: { takeId: previous.selectedTakeId, state: 'error' } }
          : previous);
      }
      return;
    }
    if (activeOwner.current !== ownerId || playbackOperation.current !== operation) return;
    setSnapshot((previous) => previous.ownerId === ownerId ? { ...previous, selectedTakeId: id, playback: IDLE } : previous);
  }, [ownerId, queuePlayback, visible.entries]);

  const playTake = useCallback(async (id: string) => {
    const entry = visible.entries.find(({ drop }) => drop.savedDropId === id);
    if (!entry || !ownerId || activeOwner.current !== ownerId) return;
    const operation = ++playbackOperation.current;
    observedPlayingOperation.current = null;
    setSnapshot((previous) => previous.ownerId === ownerId
      ? { ...previous, selectedTakeId: id, playback: { takeId: id, state: 'loading' } }
      : previous);
    await queuePlayback(async () => {
      try {
      if (activeOwner.current !== ownerId || playbackOperation.current !== operation) return;
      await playerRef.current.stopPlayback();
      if (!(await Promise.resolve(fileExists(entry.drop.localUri)))) {
        if (activeOwner.current === ownerId && playbackOperation.current === operation) {
          setSnapshot((previous) => previous.ownerId === ownerId
            ? { ...previous,
              entries: previous.entries.map((item) => item.drop.savedDropId === id ? { ...item, audioAvailable: false } : item),
              playback: { takeId: id, state: 'unavailable' } }
            : previous);
        }
        return;
      }
      if (activeOwner.current !== ownerId || playbackOperation.current !== operation) return;
      await playerRef.current.play(entry.drop.localUri);
      if (activeOwner.current !== ownerId || playbackOperation.current !== operation) {
        await playerRef.current.stopPlayback();
        return;
      }
      observedPlayingOperation.current = operation;
      setSnapshot((previous) => previous.ownerId === ownerId
        ? { ...previous,
          entries: previous.entries.map((item) => item.drop.savedDropId === id ? { ...item, audioAvailable: true } : item),
          playback: { takeId: id, state: 'playing' } }
        : previous);
      } catch {
      if (activeOwner.current === ownerId && playbackOperation.current === operation) {
        setSnapshot((previous) => previous.ownerId === ownerId
          ? { ...previous, playback: { takeId: id, state: 'error' } }
          : previous);
      }
      }
    });
  }, [fileExists, ownerId, queuePlayback, visible.entries]);

  const takes = visible.entries.map(({ drop, audioAvailable }, index, all) => ({
    id: drop.savedDropId,
    clientAttemptId: drop.clientAttemptId,
    label: `Take ${all.length - index}`,
    order: all.length - index,
    prompt: drop.prompt,
    durationSeconds: drop.selectedDurationSeconds,
    audioAvailable,
  }));
  const pair = visible.selectedTakeId ? getSavedTakeTwoPair(visible.entries.map(({ drop }) => drop), visible.selectedTakeId) : null;
  const pairedTakes = pair ? pair.map((drop, index) => ({
    id: drop.savedDropId,
    clientAttemptId: drop.clientAttemptId,
    label: `Take ${index + 1}`,
    order: index + 1,
    prompt: drop.prompt,
    durationSeconds: drop.selectedDurationSeconds,
    audioAvailable: visible.entries.find(({ drop: item }) => item.savedDropId === drop.savedDropId)?.audioAvailable ?? false,
  })) : [];
  return { takes, pairedTakes, hydrating: Boolean(ownerId && snapshot.ownerId !== ownerId), selectedTakeId: visible.selectedTakeId, playback: visible.playback, selectTake, playTake, stopPlayback, refresh };
}
