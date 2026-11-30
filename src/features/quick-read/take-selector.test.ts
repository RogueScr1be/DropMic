import React from 'react';
import { Text } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { describe, expect, it, jest } from '@jest/globals';

import { TakeSelector, takeSelectorStatus, type TakeSelectorModel } from './TakeSelector';

const takes = [
  { id: 'take-two', clientAttemptId: 'take-two', label: 'Take 2', order: 2, prompt: 'P', durationSeconds: 60 as const, audioAvailable: true },
  { id: 'take-one', clientAttemptId: 'take-one', label: 'Take 1', order: 1, prompt: 'P', durationSeconds: 60 as const, audioAvailable: true },
];

function model(overrides: Partial<TakeSelectorModel> = {}): TakeSelectorModel {
  return {
    takes,
    hydrating: false,
    selectedTakeId: 'take-two',
    playback: { takeId: null, state: 'idle' },
    onSelect: jest.fn(),
    onPlay: jest.fn(),
    onStop: jest.fn(),
    ...overrides,
  };
}

function render(value: TakeSelectorModel) {
  let renderer!: ReactTestRenderer;
  act(() => { renderer = create(React.createElement(TakeSelector, { model: value })); });
  return renderer;
}

describe('TakeSelector', () => {
  it('lists takes in chronological order as selectable tabs', () => {
    const renderer = render(model());
    const tabs = renderer.root.findAll((node) => node.props.accessibilityRole === 'tab' && typeof node.props.onPress === 'function');
    expect(tabs.map((tab) => tab.props.accessibilityLabel)).toEqual(['Take 1, 60 seconds', 'Take 2, 60 seconds']);
    expect(tabs.map((tab) => tab.props.accessibilityState.selected)).toEqual([false, true]);
  });

  it('delegates selection, play, and stop to the controller callbacks', () => {
    const value = model();
    const renderer = render(value);
    act(() => renderer.root.findByProps({ testID: 'take-option-1' }).props.onPress());
    expect(value.onSelect).toHaveBeenCalledWith('take-one');
    act(() => renderer.root.findByProps({ testID: 'take-selector-play' }).props.onPress());
    expect(value.onPlay).toHaveBeenCalledWith('take-two');

    const playing = model({ playback: { takeId: 'take-two', state: 'playing' } });
    const playingRenderer = render(playing);
    const button = playingRenderer.root.findByProps({ testID: 'take-selector-play' });
    expect(button.props.accessibilityLabel).toBe('Stop Take 2');
    act(() => button.props.onPress());
    expect(playing.onStop).toHaveBeenCalled();
    expect(playing.onPlay).not.toHaveBeenCalled();
  });

  it('explains missing audio and playback errors without exposing a file path', () => {
    const renderer = render(model({ playback: { takeId: 'take-two', state: 'unavailable' } }));
    const strings = renderer.root.findAllByType(Text).map((node) => String(node.props.children));
    expect(strings).toContain('Take 2 is no longer on this device.');
    expect(strings.some((text) => text.includes('file://'))).toBe(false);
    expect(takeSelectorStatus(model({ playback: { takeId: 'take-two', state: 'error' } }), 'Take 2')).toBe('Take 2 could not play. Try again.');
  });

  it('disables playback while hydrating or when no take is available', () => {
    const hydrating = render(model({ hydrating: true, takes: [], selectedTakeId: null }));
    expect(hydrating.root.findByProps({ testID: 'take-selector-play' }).props.disabled).toBe(true);
    expect(takeSelectorStatus(model({ takes: [] }), null)).toBe('Your saved takes are not on this device.');
  });

  it('keeps a missing-audio take visible in its pair with an unavailable state', () => {
    const missing = model({
      takes: takes.map((take) => take.id === 'take-one' ? { ...take, audioAvailable: false } : take),
      selectedTakeId: 'take-one',
    });
    const renderer = render(missing);
    const tab = renderer.root.findByProps({ testID: 'take-option-1' });
    expect(tab.props.accessibilityLabel).toBe('Take 1, recording unavailable on this device');
    const strings = renderer.root.findAllByType(Text).map((node) => String(node.props.children));
    expect(strings).toContain('Unavailable');
    expect(strings).toContain('Take 1 is no longer on this device. Its scores are still saved.');
    const play = renderer.root.findByProps({ testID: 'take-selector-play' });
    expect(play.props.disabled).toBe(true);
    expect(renderer.root.findAll((node) => node.props.accessibilityRole === 'tab' && typeof node.props.onPress === 'function')).toHaveLength(2);
  });
});
