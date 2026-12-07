import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const mockAuthState: { configured: boolean; client: object | null; owner: string | null | undefined } = {
  configured: false,
  client: null,
  owner: undefined,
};

/* eslint-disable import/first */

jest.mock('@/features/auth/auth-client', () => ({
  get isSupabaseConfigured() {
    return mockAuthState.configured;
  },
  get supabase() {
    return mockAuthState.client;
  },
}));
jest.mock('./quick-read-service', () => ({
  startQuickRead: jest.fn(),
}));
jest.mock('./take-two-service', () => ({
  compareTakeTwo: jest.fn(),
}));
jest.mock('@/features/billing/plus-display', () => ({
  getPlusDisplayEligibility: jest.fn(),
  subscribeToPlusDisplaySession: jest.fn(),
}));
jest.mock('@/features/analytics/analytics', () => ({
  trackEvent: jest.fn(),
}));
jest.mock('./ScoreReveal', () => ({ ScoreReveal: () => null }));
jest.mock('./TakeSelector', () => ({ TakeSelector: () => null }));
jest.mock('./TakeTwoCompare', () => ({ TakeTwoCompare: () => null }));
// QuickReadFlow now transitively imports SolariTransitionOverlay's own
// completion-clack sound, which reaches for expo-audio's native module.
jest.mock('expo-audio', () => ({
  setAudioModeAsync: jest.fn(() => Promise.resolve()),
  setIsAudioActiveAsync: jest.fn(() => Promise.resolve()),
  useAudioPlayer: jest.fn(() => ({ pause: jest.fn(), play: jest.fn(), seekTo: jest.fn(() => Promise.resolve()) })),
}));

import { QuickReadFlow } from './QuickReadFlow';
import { getPlusDisplayEligibility, subscribeToPlusDisplaySession } from '@/features/billing/plus-display';
import { trackEvent } from '@/features/analytics/analytics';
import { startQuickRead } from './quick-read-service';

const mockedStart = startQuickRead as jest.MockedFunction<typeof startQuickRead>;
const mockedEligibility = getPlusDisplayEligibility as jest.MockedFunction<typeof getPlusDisplayEligibility>;
const mockedSubscribe = subscribeToPlusDisplaySession as jest.MockedFunction<typeof subscribeToPlusDisplaySession>;
const mockedTrack = trackEvent as jest.MockedFunction<typeof trackEvent>;

const result = {
  clarity: 0.8,
  structure: 0.7,
  specificity: 0.6,
  concision: 0.9,
  strength: 'Clear opening.',
  improvement: 'Add one example.',
  nextDrill: 'Answer with one example and a closing sentence.',
};

function props(): React.ComponentProps<typeof QuickReadFlow> {
  return {
    attemptId: 'server-a',
    audioExtension: 'wav',
    audioUri: 'blob:a',
    idempotencyKey: 'key-a',
    onClose: jest.fn(),
    prompt: 'What is a small joy you make time for?',
    reducedMotion: true,
    takeId: 'take-a',
    visible: true,
  };
}

function renderFlow(): ReactTestRenderer {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = create(React.createElement(QuickReadFlow, props()));
  });
  return renderer;
}

async function press(renderer: ReactTestRenderer): Promise<void> {
  await act(async () => {
    renderer.root.findByProps({ accessibilityLabel: 'Upload & get my Quick Read' }).props.onPress();
    await Promise.resolve();
  });
}

describe('QuickReadFlow backend and owner boundary', () => {
  beforeEach(() => {
    mockAuthState.configured = false;
    mockAuthState.client = null;
    mockAuthState.owner = undefined;
    jest.clearAllMocks();
    mockedSubscribe.mockImplementation((callback, onUnavailable) => {
      if (!mockAuthState.configured) onUnavailable?.();
      if (mockAuthState.owner !== undefined) callback(mockAuthState.owner);
      return jest.fn();
    });
    mockedStart.mockResolvedValue({ runId: 'run-a', result });
    mockedEligibility.mockResolvedValue(false);
    mockedTrack.mockResolvedValue(false);
  });

  it('shows not_configured before processing when Supabase is unavailable', async () => {
    const renderer = renderFlow();

    await press(renderer);

    expect(renderer.root.findByProps({ accessibilityLabel: 'Quick Read paused safely.' })).toBeTruthy();
    expect(renderer.root.findAll((node) => node.props.children === 'Quick Read is not configured yet. Your recording remains on this device.').length).toBeGreaterThan(0);
    expect(renderer.root.findAllByProps({ accessibilityLabel: 'Analyzing Drop' })).toHaveLength(0);
    expect(mockedStart).not.toHaveBeenCalled();
    expect(mockedTrack).not.toHaveBeenCalledWith('quick_read_requested', expect.anything());
  });

  it('starts for a configured anonymous owner', async () => {
    mockAuthState.configured = true;
    mockAuthState.client = {};
    mockAuthState.owner = null;
    const renderer = renderFlow();

    await press(renderer);

    expect(mockedStart).toHaveBeenCalledTimes(1);
    expect(renderer.root.findAllByProps({ accessibilityLabel: 'Quick Read paused safely.' })).toHaveLength(0);
  });

  it('starts for a configured signed-in owner', async () => {
    mockAuthState.configured = true;
    mockAuthState.client = {};
    mockAuthState.owner = 'user-a';
    const renderer = renderFlow();

    await press(renderer);

    expect(mockedStart).toHaveBeenCalledTimes(1);
    expect(renderer.root.findAllByProps({ accessibilityLabel: 'Quick Read paused safely.' })).toHaveLength(0);
  });

  it('auto-starts into not_configured when the backend is unavailable, even though the owner never confirms', async () => {
    // The owner can never confirm here (subscribeToPlusDisplaySession's
    // unconfigured branch only calls onUnavailable, never callback), so the
    // autoStart effect must react to backendAvailable itself, not wait on
    // ownerConfirmed forever.
    let renderer!: ReactTestRenderer;
    await act(async () => {
      renderer = create(React.createElement(QuickReadFlow, { ...props(), autoStart: true }));
      await Promise.resolve();
    });
    act(() => { renderer.root.findAll((node) => String(node.type) === 'Modal')[0].props.onShow(); });
    await act(async () => { await Promise.resolve(); });

    expect(mockedStart).not.toHaveBeenCalled();
    expect(renderer.root.findByProps({ accessibilityLabel: 'Quick Read paused safely.' })).toBeTruthy();
    expect(renderer.root.findAll((node) => node.props.children === 'Quick Read is not configured yet. Your recording remains on this device.').length).toBeGreaterThan(0);
  });
});
