import React, { useRef, useState } from 'react';
import { act, create } from 'react-test-renderer';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';

jest.mock('./auth-recovery', () => ({
  authFlowResumeStep: jest.fn(() => 'explanation'),
  getPendingAuth: jest.fn(() => Promise.resolve(null)),
}));
jest.mock('./auth-service', () => ({
  AuthServiceError: class AuthServiceError extends Error {},
  beginEmailConversion: jest.fn(() => Promise.resolve()),
  beginEmailSignIn: jest.fn(() => Promise.resolve()),
  claimUnclaimedAttempt: jest.fn(() => Promise.resolve('server-attempt-1')),
  deleteAccount: jest.fn(() => Promise.resolve()),
  getSession: jest.fn(() => Promise.resolve({ user: { id: 'owner-1', is_anonymous: false } })),
  isDevTestLoginEnabled: jest.fn(() => false),
  signInWithDevTestAccount: jest.fn(() => Promise.resolve({ user: { id: 'owner-1', is_anonymous: false } })),
  signOut: jest.fn(() => Promise.resolve()),
  verifyEmailConversion: jest.fn(() => Promise.resolve()),
  verifyEmailSignIn: jest.fn(() => Promise.resolve()),
}));
jest.mock('@/features/auth/auth-client', () => ({ isSupabaseConfigured: true, supabase: {} }));
jest.mock('@/features/billing/plus-display', () => ({
  getPlusDisplayEligibility: jest.fn(() => Promise.resolve(false)),
  subscribeToPlusDisplaySession: jest.fn((callback: (ownerId: string | null) => void) => {
    callback('owner-1');
    return jest.fn();
  }),
}));
jest.mock('../quick-read/quick-read-service', () => ({ startQuickRead: jest.fn() }));
jest.mock('../quick-read/take-two-service', () => ({ compareTakeTwo: jest.fn() }));
jest.mock('@/features/analytics/analytics', () => ({ trackEvent: jest.fn(() => Promise.resolve(false)) }));
jest.mock('@/features/challenge/challenge-service', () => ({ createChallenge: jest.fn() }));
jest.mock('@/features/share/share-service', () => ({ shareDropCard: jest.fn() }));
jest.mock('../quick-read/ScoreReveal', () => ({ ScoreReveal: () => null }));
jest.mock('../quick-read/TakeSelector', () => ({ TakeSelector: () => null }));
jest.mock('../quick-read/TakeTwoCompare', () => ({ TakeTwoCompare: () => null }));
jest.mock('expo-audio', () => ({
  setAudioModeAsync: jest.fn(() => Promise.resolve()),
  setIsAudioActiveAsync: jest.fn(() => Promise.resolve()),
  useAudioPlayer: jest.fn(() => ({ pause: jest.fn(), play: jest.fn(), seekTo: jest.fn(() => Promise.resolve()) })),
}));

/* eslint-disable import/first */
import { SignupFlow } from './SignupFlow';
import type { UnclaimedAttempt } from './auth-recovery';
import { QuickReadFlow } from '../quick-read/QuickReadFlow';
import { startQuickRead } from '../quick-read/quick-read-service';

const mockedStart = startQuickRead as jest.MockedFunction<typeof startQuickRead>;
const attempt: UnclaimedAttempt = {
  audioRetained: false,
  clientAttemptId: 'take-1',
  completedAt: new Date(0).toISOString(),
  completedDurationSeconds: 30,
  selectedDurationSeconds: 30,
  topicId: 'topic-1',
};

function NativeHandoffHarness() {
  const [authVisible, setAuthVisible] = useState(true);
  const [quickReadVisible, setQuickReadVisible] = useState(false);
  const [autoStart, setAutoStart] = useState(false);
  const staged = useRef(false);
  return (
    <>
      <SignupFlow
        attempt={attempt}
        autoResumeUpload
        onAttemptClaimed={() => {
          staged.current = true;
          setAuthVisible(false);
          return true;
        }}
        onClose={jest.fn()}
        onDismiss={() => {
          if (staged.current) setQuickReadVisible(true);
        }}
        onSignedOut={jest.fn()}
        visible={authVisible}
      />
      <QuickReadFlow
        __previewRunner={mockedStart}
        attemptId="server-attempt-1"
        audioExtension="m4a"
        audioUri="file:///take-1.m4a"
        autoStart={autoStart}
        idempotencyKey="key-1"
        onClose={jest.fn()}
        onShow={() => setAutoStart(true)}
        prompt="A short prompt"
        reducedMotion
        takeId="take-1"
        visible={quickReadVisible}
      />
    </>
  );
}

describe('native auth to Quick Read handoff', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedStart.mockResolvedValue({
      result: {
        clarity: 0.8,
        structure: 0.7,
        specificity: 0.6,
        concision: 0.9,
        strength: 'Clear opening.',
        improvement: 'Add one example.',
        nextDrill: 'Answer with one example and a closing sentence.',
      },
      runId: 'run-1',
    });
  });

  it('dismisses auth, shows Quick Read, and starts one request after native onShow', async () => {
    let renderer!: ReturnType<typeof create>;
    await act(async () => {
      renderer = create(<NativeHandoffHarness />);
      await Promise.resolve();
    });

    const authModal = () => renderer.root.find((node) => String(node.type) === 'Modal' && typeof node.props.onDismiss === 'function');
    const quickReadModal = () => renderer.root.find((node) => String(node.type) === 'Modal' && typeof node.props.onShow === 'function');
    expect(authModal().props.visible).toBe(true);

    await act(async () => {
      await renderer.root.findByType(SignupFlow).props.onAttemptClaimed({
        authPath: 'existing_sign_in',
        clientAttemptId: 'take-1',
        ownerId: 'owner-1',
        serverAttemptId: 'server-attempt-1',
      });
    });
    expect(renderer.root.findAll((node) => String(node.type) === 'Modal' && typeof node.props.onDismiss === 'function')).toHaveLength(0);

    await act(async () => {
      renderer.root.findByType(SignupFlow).props.onDismiss();
      await Promise.resolve();
    });
    expect(quickReadModal().props.visible).toBe(true);
    expect(mockedStart).not.toHaveBeenCalled();

    await act(async () => {
      quickReadModal().props.onShow();
      quickReadModal().props.onShow();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(mockedStart).toHaveBeenCalledTimes(1);
  });
});
