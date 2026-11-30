import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { useEffect } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import { LOCAL_COMPLETED_TAKE_VERSION } from './local-completed-take';
import { getSavedDropInventory, saveAndVerifySavedDrop, type SavedDrop, type SavedDropInventoryEntry } from './saved-drops';
import { useOwnerSavedTakes, type OwnerSavedTakes } from './owner-saved-takes';

const first: SavedDrop = {
  version: LOCAL_COMPLETED_TAKE_VERSION,
  savedDropId: 'take-one',
  clientAttemptId: 'take-one',
  quickReadIdempotencyKey: 'read-one',
  ownerId: 'owner-one',
  localUri: 'file:///mock/ExpoAudio/one.m4a',
  topicId: 'topic-one',
  prompt: 'A safe prompt',
  category: 'Perspective',
  selectedDurationSeconds: 30,
  completedDurationSeconds: 30,
  completedAt: '2026-11-21T12:00:00.000Z',
};
const second: SavedDrop = {
  ...first,
  savedDropId: 'take-two',
  clientAttemptId: 'take-two',
  quickReadIdempotencyKey: 'read-two',
  localUri: 'file:///mock/ExpoAudio/two.m4a',
  takeTwoBaselineClientAttemptId: 'take-one',
  completedAt: '2026-11-21T12:10:00.000Z',
};
const otherOwner: SavedDrop = { ...first, ownerId: 'owner-two', savedDropId: 'other', clientAttemptId: 'other' };
const exists = jest.fn((_uri: string) => true);
const load = (ownerId: string | null) => getSavedDropInventory(ownerId, { fileExists: exists });
const player = { play: jest.fn(async (_uri: string) => undefined), stopPlayback: jest.fn(async () => undefined), isPlaying: false };
let model: OwnerSavedTakes;

function Harness({ ownerId, playbackPlaying = false }: { ownerId: string | null; playbackPlaying?: boolean }) {
  const current = useOwnerSavedTakes(ownerId, { ...player, isPlaying: playbackPlaying }, { load, fileExists: exists });
  useEffect(() => { model = current; });
  return null;
}

async function render(ownerId: string | null) {
  let tree!: ReactTestRenderer;
  await act(async () => { tree = create(React.createElement(Harness, { ownerId })); });
  return tree;
}

describe('owner saved takes', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    jest.clearAllMocks();
    exists.mockReturnValue(true);
  });

  it('hydrates two distinct takes after relaunch and switches playback by selected identity', async () => {
    await saveAndVerifySavedDrop(first, { fileExists: exists });
    await saveAndVerifySavedDrop(second, { fileExists: exists });
    const tree = await render('owner-one');
    expect(model.takes.map((take) => take.id)).toEqual(['take-two', 'take-one']);
    expect(model.takes.map((take) => take.order)).toEqual([2, 1]);
    expect(model.pairedTakes.map((take) => take.id)).toEqual(['take-one', 'take-two']);
    await act(async () => { await model.playTake('take-one'); });
    expect(player.play).toHaveBeenCalledWith(expect.stringContaining('/one.m4a'));
    await act(async () => { await model.selectTake('take-two'); await model.playTake('take-two'); });
    expect(player.play).toHaveBeenCalledWith(expect.stringContaining('/two.m4a'));
    expect(model.selectedTakeId).toBe('take-two');
    expect(model.playback).toEqual({ takeId: 'take-two', state: 'playing' });
    await act(async () => { tree.unmount(); });
    const reopened = await render('owner-one');
    expect(model.takes.map((take) => take.id)).toEqual(['take-two', 'take-one']);
    expect(model.pairedTakes.map((take) => take.id)).toEqual(['take-one', 'take-two']);
    await act(async () => { reopened.unmount(); });
  });

  it('refuses playback when a file disappears after hydration', async () => {
    await saveAndVerifySavedDrop(first, { fileExists: exists });
    const tree = await render('owner-one');
    exists.mockReturnValue(false);
    await act(async () => { await model.playTake('take-one'); });
    expect(model.playback).toEqual({ takeId: 'take-one', state: 'unavailable' });
    expect(player.play).not.toHaveBeenCalled();
    await act(async () => { tree.unmount(); });
  });

  it('keeps the pair after relaunch when one audio file is missing at startup', async () => {
    await saveAndVerifySavedDrop(first, { fileExists: exists });
    await saveAndVerifySavedDrop(second, { fileExists: exists });
    exists.mockImplementation((uri) => !uri.endsWith('/one.m4a'));
    const tree = await render('owner-one');
    expect(model.pairedTakes.map((take) => ({ id: take.id, audioAvailable: take.audioAvailable }))).toEqual([
      { id: 'take-one', audioAvailable: false },
      { id: 'take-two', audioAvailable: true },
    ]);
    await act(async () => { await model.playTake('take-one'); });
    expect(model.playback).toEqual({ takeId: 'take-one', state: 'unavailable' });
    expect(player.play).not.toHaveBeenCalled();
    await act(async () => { tree.unmount(); });
    const reopened = await render('owner-one');
    expect(model.pairedTakes.map((take) => take.id)).toEqual(['take-one', 'take-two']);
    await act(async () => { reopened.unmount(); });
  });

  it('returns playback to idle after natural audio completion', async () => {
    await saveAndVerifySavedDrop(first, { fileExists: exists });
    const tree = await render('owner-one');
    await act(async () => { await model.playTake('take-one'); });
    expect(model.playback.state).toBe('playing');
    await act(async () => { tree.update(React.createElement(Harness, { ownerId: 'owner-one', playbackPlaying: true })); });
    await act(async () => { tree.update(React.createElement(Harness, { ownerId: 'owner-one', playbackPlaying: false })); });
    expect(model.playback).toEqual({ takeId: null, state: 'idle' });
    await act(async () => { tree.unmount(); });
  });

  it('returns to idle if another player was already active before selecting this take', async () => {
    await saveAndVerifySavedDrop(first, { fileExists: exists });
    let tree!: ReactTestRenderer;
    await act(async () => { tree = create(React.createElement(Harness, { ownerId: 'owner-one', playbackPlaying: true })); });
    await act(async () => { await model.playTake('take-one'); });
    await act(async () => { tree.update(React.createElement(Harness, { ownerId: 'owner-one', playbackPlaying: false })); });
    expect(model.playback).toEqual({ takeId: null, state: 'idle' });
    await act(async () => { tree.unmount(); });
  });

  it('keeps a playback stop failure recoverable without selecting another take', async () => {
    await saveAndVerifySavedDrop(first, { fileExists: exists });
    await saveAndVerifySavedDrop(second, { fileExists: exists });
    const tree = await render('owner-one');
    player.stopPlayback.mockRejectedValueOnce(new Error('stop failed'));
    await act(async () => { await model.selectTake('take-one'); });
    expect(model.selectedTakeId).toBe('take-two');
    expect(model.playback.state).toBe('error');
    await act(async () => { tree.unmount(); });
  });

  it('masks the previous owner on account switch and never plays their take', async () => {
    await saveAndVerifySavedDrop(first, { fileExists: exists });
    await saveAndVerifySavedDrop(otherOwner, { fileExists: exists });
    const tree = await render('owner-one');
    await act(async () => { tree.update(React.createElement(Harness, { ownerId: 'owner-two' })); });
    expect(model.takes.map((take) => take.id)).toEqual(['other']);
    await act(async () => { await model.playTake('take-one'); });
    expect(player.play).not.toHaveBeenCalled();
    await act(async () => { tree.update(React.createElement(Harness, { ownerId: null })); });
    expect(model.takes).toEqual([]);
    expect(model.selectedTakeId).toBeNull();
    await act(async () => { tree.unmount(); });
  });

  it('ignores stale hydration from an earlier owner', async () => {
    let resolveFirst!: (entries: SavedDropInventoryEntry[]) => void;
    const delayedLoad = (ownerId: string | null) => ownerId === 'owner-one'
      ? new Promise<SavedDropInventoryEntry[]>((resolve) => { resolveFirst = resolve; })
      : Promise.resolve([{ drop: otherOwner, audioAvailable: true }]);
    function Delayed({ ownerId }: { ownerId: string | null }) {
      const current = useOwnerSavedTakes(ownerId, player, { load: delayedLoad, fileExists: exists });
      useEffect(() => { model = current; });
      return null;
    }
    let tree!: ReactTestRenderer;
    await act(async () => { tree = create(React.createElement(Delayed, { ownerId: 'owner-one' })); });
    await act(async () => { tree.update(React.createElement(Delayed, { ownerId: 'owner-two' })); });
    await act(async () => { resolveFirst([{ drop: first, audioAvailable: true }]); });
    expect(model.takes.map((take) => take.id)).toEqual(['other']);
    await act(async () => { tree.unmount(); });
  });

  it('masks a loaded owner while the next owner load is still in flight', async () => {
    let finishSecond!: (entries: SavedDropInventoryEntry[]) => void;
    const delayedLoad = (ownerId: string | null) => ownerId === 'owner-one'
      ? Promise.resolve([{ drop: first, audioAvailable: true }])
      : new Promise<SavedDropInventoryEntry[]>((resolve) => { finishSecond = resolve; });
    function Delayed({ ownerId }: { ownerId: string | null }) {
      const current = useOwnerSavedTakes(ownerId, player, { load: delayedLoad, fileExists: exists });
      useEffect(() => { model = current; });
      return null;
    }
    let tree!: ReactTestRenderer;
    await act(async () => { tree = create(React.createElement(Delayed, { ownerId: 'owner-one' })); });
    expect(model.takes.map((take) => take.id)).toEqual(['take-one']);
    await act(async () => { tree.update(React.createElement(Delayed, { ownerId: 'owner-two' })); });
    expect(model.takes).toEqual([]);
    expect(model.pairedTakes).toEqual([]);
    expect(model.selectedTakeId).toBeNull();
    await act(async () => { finishSecond([{ drop: otherOwner, audioAvailable: true }]); });
    expect(model.takes.map((take) => take.id)).toEqual(['other']);
    await act(async () => { tree.unmount(); });
  });
});
