import AsyncStorage from '@react-native-async-storage/async-storage';
import { beforeEach, describe, expect, it } from '@jest/globals';

import { isChallengeShareEligible } from '@/features/challenge/challenge-share-action';
import { LOCAL_COMPLETED_TAKE_KEY, LOCAL_COMPLETED_TAKE_VERSION, type LocalCompletedTake } from './local-completed-take';
import {
  clearSavedDrops,
  deleteSavedDrop,
  FREE_SAVED_DROP_LIMIT,
  getSavedDrops,
  getSavedDropInventory,
  getSavedTakeTwoPair,
  linkTakeTwoSavedDrop,
  SAVED_DROPS_KEY,
  saveAndVerifySavedDrop,
  SavedDropLimitError,
  type SavedDrop,
} from './saved-drops';

const base: LocalCompletedTake = {
  version: LOCAL_COMPLETED_TAKE_VERSION,
  clientAttemptId: 'client-1',
  completedAt: '2026-09-24T12:00:00.000Z',
  completedDurationSeconds: 30,
  localUri: 'file:///mock/document/ExpoAudio/drop.m4a',
  ownerId: 'owner-1',
  prompt: 'What did you learn?',
  quickReadIdempotencyKey: 'quick-read-1',
  selectedDurationSeconds: 30,
  topicId: 'topic-1',
};

function drop(overrides: Partial<SavedDrop> = {}): SavedDrop {
  return { ...base, savedDropId: base.clientAttemptId, ...overrides };
}

describe('Saved Drop library', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  it('migrates the legacy single-take record into newest-first library storage', async () => {
    await AsyncStorage.setItem(LOCAL_COMPLETED_TAKE_KEY, JSON.stringify(base));

    await expect(getSavedDrops('owner-1', { fileExists: () => true })).resolves.toEqual([drop()]);
    await expect(AsyncStorage.getItem(SAVED_DROPS_KEY)).resolves.toContain('client-1');
  });

  it('rebases a legacy absolute URI and stores only the safe filename', async () => {
    const legacyDrop = drop({ localUri: 'file:///obsolete/container/Documents/ExpoAudio/drop.m4a' });
    await AsyncStorage.setItem(SAVED_DROPS_KEY, JSON.stringify([legacyDrop]));

    await expect(getSavedDrops('owner-1', { fileExists: (uri) => uri === base.localUri })).resolves.toEqual([drop()]);
    const stored = JSON.parse((await AsyncStorage.getItem(SAVED_DROPS_KEY)) as string) as SavedDrop[];
    expect(stored[0]?.localUri).toBe('drop.m4a');
  });

  it('preserves challenge eligibility after successful hydration', async () => {
    await AsyncStorage.setItem(SAVED_DROPS_KEY, JSON.stringify([drop()]));
    const [hydrated] = await getSavedDrops('owner-1', { fileExists: () => true });

    expect(isChallengeShareEligible({
      authenticatedUserId: hydrated?.ownerId ?? null,
      category: 'Personal Growth',
      durationSeconds: hydrated?.selectedDurationSeconds ?? null,
      localUriMatches: true,
      persisted: Boolean(hydrated),
      prompt: hydrated?.prompt ?? null,
      recordingCompleted: true,
      recordingUri: hydrated?.localUri ?? null,
      savedDropOwnerId: hydrated?.ownerId ?? null,
    })).toBe(true);
  });

  it('keeps metadata when the rebased audio file is missing', async () => {
    await AsyncStorage.setItem(SAVED_DROPS_KEY, JSON.stringify([drop({ localUri: 'file:///obsolete/drop.m4a' })]));

    await expect(getSavedDrops('owner-1', { fileExists: () => false })).resolves.toEqual([]);
    await expect(AsyncStorage.getItem(SAVED_DROPS_KEY)).resolves.toContain('file:///obsolete/drop.m4a');
  });

  it('keeps a missing-audio pair link when another Drop is saved', async () => {
    const first = drop({ savedDropId: 'first', clientAttemptId: 'first', localUri: 'file:///mock/document/ExpoAudio/first.m4a' });
    const second = drop({ savedDropId: 'second', clientAttemptId: 'second', completedAt: '2026-09-24T12:01:00.000Z', localUri: 'file:///mock/document/ExpoAudio/second.m4a', takeTwoBaselineClientAttemptId: 'first' });
    await saveAndVerifySavedDrop(first, { fileExists: () => true });
    await saveAndVerifySavedDrop(second, { fileExists: () => true });
    const available = (uri: string) => !uri.endsWith('/first.m4a');
    const inventory = await getSavedDropInventory('owner-1', { fileExists: available });
    expect((await getSavedDrops('owner-1', { fileExists: available })).map((take) => take.clientAttemptId)).toEqual(['second']);
    expect(inventory.map(({ drop, audioAvailable }) => ({ id: drop.clientAttemptId, audioAvailable }))).toEqual([
      { id: 'second', audioAvailable: true },
      { id: 'first', audioAvailable: false },
    ]);
    expect(getSavedTakeTwoPair(inventory.map(({ drop }) => drop), 'second')?.map((take) => take.clientAttemptId)).toEqual(['first', 'second']);
    await saveAndVerifySavedDrop(drop({ savedDropId: 'third', clientAttemptId: 'third', localUri: 'file:///mock/document/ExpoAudio/third.m4a' }), { fileExists: available });
    const afterSave = await getSavedDropInventory('owner-1', { fileExists: available });
    expect(getSavedTakeTwoPair(afterSave.map(({ drop }) => drop), 'second')?.map((take) => take.clientAttemptId)).toEqual(['first', 'second']);
    expect(await AsyncStorage.getItem(SAVED_DROPS_KEY)).toContain('takeTwoBaselineClientAttemptId');
  });

  it.each([
    '../drop.m4a',
    'file:///tmp/drop.wav',
    'https://example.com/drop.m4a',
  ])('rejects unsafe stored recording path %s without deleting metadata', async (localUri) => {
    await AsyncStorage.setItem(SAVED_DROPS_KEY, JSON.stringify([drop({ localUri })]));

    await expect(getSavedDrops('owner-1', { fileExists: () => true })).resolves.toEqual([]);
    await expect(AsyncStorage.getItem(SAVED_DROPS_KEY)).resolves.toContain(localUri);
  });

  it('keeps three free Drops and rejects the fourth without changing prior data', async () => {
    for (let index = 1; index <= FREE_SAVED_DROP_LIMIT; index += 1) {
      await saveAndVerifySavedDrop(drop({ savedDropId: `drop-${index}`, clientAttemptId: `client-${index}`, completedAt: `2026-09-24T12:0${index}:00.000Z` }), { fileExists: () => true });
    }

    await expect(saveAndVerifySavedDrop(drop({ savedDropId: 'drop-4', clientAttemptId: 'client-4' }), { fileExists: () => true })).rejects.toBeInstanceOf(SavedDropLimitError);
    await expect(getSavedDrops('owner-1', { fileExists: () => true })).resolves.toHaveLength(3);
  });

  it('allows Plus to retain beyond the free cap and supports deletion', async () => {
    for (let index = 1; index <= 4; index += 1) {
      await saveAndVerifySavedDrop(drop({ savedDropId: `drop-${index}`, clientAttemptId: `client-${index}` }), { fileExists: () => true, plus: true });
    }
    await expect(getSavedDrops('owner-1', { fileExists: () => true })).resolves.toHaveLength(4);
    await deleteSavedDrop('drop-2', 'owner-1');
    await expect(getSavedDrops('owner-1', { fileExists: () => true })).resolves.not.toEqual(expect.arrayContaining([expect.objectContaining({ savedDropId: 'drop-2' })]));
  });

  it('retains the first saved audio reference alongside a second take', async () => {
    const first = drop();
    const second = drop({
      savedDropId: 'client-2', clientAttemptId: 'client-2',
      completedAt: '2026-09-24T12:01:00.000Z',
      localUri: 'file:///mock/document/ExpoAudio/drop-2.m4a',
    });
    await saveAndVerifySavedDrop(first, { fileExists: () => true, plus: true });
    await saveAndVerifySavedDrop(second, { fileExists: () => true, plus: true });

    await expect(getSavedDrops(first.ownerId, { fileExists: () => true })).resolves.toEqual([second, first]);
  });

  it('keeps owners isolated in shared local storage', async () => {
    await saveAndVerifySavedDrop(drop(), { fileExists: () => true });
    await saveAndVerifySavedDrop(drop({ savedDropId: 'other', clientAttemptId: 'other-client', ownerId: 'owner-2' }), { fileExists: () => true });

    await expect(getSavedDrops('owner-1', { fileExists: () => true })).resolves.toEqual([drop()]);
    await expect(getSavedDrops('owner-2', { fileExists: () => true })).resolves.toEqual([expect.objectContaining({ ownerId: 'owner-2' })]);
  });

  it('pairs only an explicitly linked Take Two from the same owner, prompt, and duration', () => {
    const first = drop({ savedDropId: 'first', clientAttemptId: 'first' });
    const second = drop({ savedDropId: 'second', clientAttemptId: 'second', takeTwoBaselineClientAttemptId: 'first' });
    const samePromptUnrelated = drop({ savedDropId: 'other', clientAttemptId: 'other' });
    expect(getSavedTakeTwoPair([samePromptUnrelated, second, first], 'second')).toEqual([first, second]);
    expect(getSavedTakeTwoPair([samePromptUnrelated, second, first], 'first')).toEqual([first, second]);
    expect(getSavedTakeTwoPair([samePromptUnrelated, first], 'other')).toBeNull();
    expect(getSavedTakeTwoPair([first, { ...second, ownerId: 'owner-2' }], 'first')).toBeNull();
    expect(getSavedTakeTwoPair([first, { ...second, prompt: 'Different prompt' }], 'first')).toBeNull();
    expect(getSavedTakeTwoPair([first, { ...second, selectedDurationSeconds: 60 }], 'first')).toBeNull();
  });

  it('persists an explicit pair link across reload and never links an unrelated identical prompt', async () => {
    const first = drop({ savedDropId: 'first', clientAttemptId: 'first' });
    const unrelated = drop({ savedDropId: 'other', clientAttemptId: 'other' });
    const followUp = drop({ savedDropId: 'second', clientAttemptId: 'second' });
    const linked = linkTakeTwoSavedDrop(first, followUp);
    expect(linked?.takeTwoBaselineClientAttemptId).toBe('first');
    await saveAndVerifySavedDrop(first, { fileExists: () => true });
    await saveAndVerifySavedDrop(unrelated, { fileExists: () => true });
    await saveAndVerifySavedDrop(linked!, { fileExists: () => true });

    const reloaded = await getSavedDrops('owner-1', { fileExists: () => true });
    expect(getSavedTakeTwoPair(reloaded, 'second')?.map((take) => take.clientAttemptId)).toEqual(['first', 'second']);
    expect(getSavedTakeTwoPair(reloaded, 'other')).toBeNull();
    expect(linkTakeTwoSavedDrop({ ...first, ownerId: 'other-owner' }, followUp)).toBeNull();
    expect(linkTakeTwoSavedDrop({ ...first, selectedDurationSeconds: 60 }, followUp)).toBeNull();
  });

  it('clears only the launch library key', async () => {
    await AsyncStorage.setItem(SAVED_DROPS_KEY, JSON.stringify([drop()]));
    await clearSavedDrops();
    await expect(AsyncStorage.getItem(SAVED_DROPS_KEY)).resolves.toBeNull();
  });
});
