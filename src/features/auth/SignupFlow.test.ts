import React from 'react';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, create } from 'react-test-renderer';

import { useAuthFlowStore } from './auth-flow-store';
import type { UnclaimedAttempt } from './auth-recovery';

jest.mock('./auth-recovery', () => ({
  authFlowResumeStep: jest.fn<() => 'explanation' | 'complete'>().mockReturnValue('explanation'),
  getPendingAuth: jest.fn<() => Promise<null>>().mockResolvedValue(null),
}));

jest.mock('./auth-service', () => ({
  AuthServiceError: class AuthServiceError extends Error {},
  beginEmailConversion: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
  beginEmailSignIn: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
  claimUnclaimedAttempt: jest.fn<() => Promise<string>>().mockResolvedValue('attempt-1'),
  deleteAccount: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
  getSession: jest.fn<() => Promise<{ user: { id: string; is_anonymous: boolean } } | null>>().mockResolvedValue(null),
  isDevTestLoginEnabled: jest.fn(() => false),
  signInWithDevTestAccount: jest.fn<() => Promise<{ user: { is_anonymous: false } }>>().mockResolvedValue({ user: { is_anonymous: false } }),
  signOut: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
  verifyEmailConversion: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
  verifyEmailSignIn: jest.fn<() => Promise<void>>().mockResolvedValue(undefined),
}));

// eslint-disable-next-line import/first
import { SignupFlow } from './SignupFlow';

const authServiceMocks = jest.requireMock('./auth-service') as {
  claimUnclaimedAttempt: { mockImplementationOnce: (implementation: () => Promise<string>) => void; mock: { calls: unknown[][] } };
  getSession: { mockResolvedValue: (value: unknown) => void; mockImplementationOnce: (implementation: () => Promise<unknown>) => void };
  isDevTestLoginEnabled: { mockReturnValue: (value: boolean) => void };
  signInWithDevTestAccount: {
    mockResolvedValue: (value: unknown) => void;
    mockRejectedValueOnce: (value: unknown) => void;
    mockClear: () => void;
    mock: { calls: unknown[][] };
  };
};
const authRecoveryMocks = jest.requireMock('./auth-recovery') as {
  authFlowResumeStep: { mockReturnValue: (value: 'explanation' | 'complete') => void };
};
const mockIsDevTestLoginEnabled = authServiceMocks.isDevTestLoginEnabled;
const mockSignInWithDevTestAccount = authServiceMocks.signInWithDevTestAccount;

const attempt: UnclaimedAttempt = {
  audioRetained: false,
  clientAttemptId: 'attempt-1',
  completedAt: new Date(0).toISOString(),
  completedDurationSeconds: 30,
  selectedDurationSeconds: 30,
  topicId: 'topic-1',
};

async function renderSignupFlow() {
  let tree: ReturnType<typeof create>;
  await act(async () => {
    tree = create(React.createElement(SignupFlow, {
      attempt,
      onClose: jest.fn(),
      visible: true,
    }));
    await Promise.resolve();
  });
  return tree!;
}

async function renderOtpFlow({
  devLoginEnabled = false,
  autoResumeUpload = false,
  onAttemptClaimed,
  onDeveloperLogin = jest.fn(),
}: {
  devLoginEnabled?: boolean;
  autoResumeUpload?: boolean;
  onAttemptClaimed?: React.ComponentProps<typeof SignupFlow>['onAttemptClaimed'];
  onDeveloperLogin?: () => void;
} = {}) {
  mockIsDevTestLoginEnabled.mockReturnValue(devLoginEnabled);
  mockSignInWithDevTestAccount.mockResolvedValue({ user: { is_anonymous: false } });
  const onClose = jest.fn();
  let tree: ReturnType<typeof create>;
  await act(async () => {
    tree = create(React.createElement(SignupFlow, {
      attempt,
      autoResumeUpload,
      onAttemptClaimed,
      onClose,
      onDeveloperLogin,
      visible: true,
    }));
    await Promise.resolve();
  });
  act(() => {
    tree!.root.findByProps({ accessibilityLabel: 'Sign In' }).props.onPress();
  });
  await act(async () => {
    const emailInput = tree!.root.findByProps({ placeholder: 'you@example.com' });
    emailInput.props.onChangeText('owner@example.com');
    tree!.root.findByProps({ accessibilityLabel: 'Send email code' }).props.onPress();
    await Promise.resolve();
  });
  return { tree: tree!, onClose, onDeveloperLogin };
}

describe('SignupFlow QA7 copy and transitions', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    authServiceMocks.getSession.mockResolvedValue(null);
    authRecoveryMocks.authFlowResumeStep.mockReturnValue('explanation');
    act(() => {
      useAuthFlowStore.getState().reset();
    });
  });

  it('uses Join DropMic copy and keeps Sign Up on the email continuation', async () => {
    const tree = await renderSignupFlow();
    const labels = new Set(tree.root.findAllByProps({ accessibilityRole: 'button' }).map((button) => button.props.accessibilityLabel));

    expect(labels).toEqual(new Set(['Close account setup', 'Sign Up', 'Sign In']));
    expect(tree.root.findByProps({ children: 'Join DropMic' })).toBeTruthy();
    expect(tree.root.findAllByProps({ children: 'Use a new email to keep this saved take attached to the same anonymous owner. Existing accounts should sign in before recording a new Drop.' })).toHaveLength(0);

    act(() => {
      tree.root.findAllByProps({ accessibilityLabel: 'Sign Up' })[0].props.onPress();
    });

    expect(useAuthFlowStore.getState().step).toBe('email');
    act(() => {
      tree.unmount();
    });
  });

  it('routes Sign In into the existing sign_in_email flow', async () => {
    const tree = await renderSignupFlow();

    act(() => {
      tree.root.findAllByProps({ accessibilityLabel: 'Sign In' })[0].props.onPress();
    });

    expect(useAuthFlowStore.getState().step).toBe('sign_in_email');
    act(() => {
      tree.unmount();
    });
  });

  it('discloses the authorized post-code upload and offers iOS autofill', async () => {
    let tree!: ReturnType<typeof create>;
    await act(async () => {
      tree = create(React.createElement(SignupFlow, {
        attempt,
        autoResumeUpload: true,
        onClose: jest.fn(),
          visible: true,
      }));
      await Promise.resolve();
    });
    expect(JSON.stringify(tree.toJSON())).toContain('upload starts automatically');
    act(() => tree.root.findByProps({ accessibilityLabel: 'Sign In' }).props.onPress());
    expect(tree.root.findByProps({ placeholder: 'you@example.com' }).props.textContentType).toBe('emailAddress');
    await act(async () => {
      tree.root.findByProps({ placeholder: 'you@example.com' }).props.onChangeText('owner@example.com');
      tree.root.findByProps({ accessibilityLabel: 'Send email code' }).props.onPress();
      await Promise.resolve();
    });
    expect(tree.root.findByProps({ placeholder: '12345678' }).props.textContentType).toBe('oneTimeCode');
    await act(async () => { useAuthFlowStore.getState().setStep('complete'); });
    expect(tree.root.findByProps({ children: 'Starting your Quick Read…' })).toBeTruthy();
    expect(tree.root.findAllByProps({ accessibilityLabel: 'Sign out' })).toHaveLength(0);
    expect(tree.root.findAllByProps({ accessibilityLabel: 'Delete account' })).toHaveLength(0);
    act(() => tree.unmount());
  });

  it('hides the development action unless both runtime guards are active', async () => {
    const { tree } = await renderOtpFlow();
    expect(tree.root.findAllByProps({ accessibilityLabel: 'Use Dev Test Account' })).toHaveLength(0);
    act(() => tree.unmount());

    const guarded = await renderOtpFlow({ devLoginEnabled: true });
    expect(guarded.tree.root.findAllByProps({ accessibilityLabel: 'Use Dev Test Account' }).length).toBeGreaterThan(0);
    act(() => guarded.tree.unmount());
  });

  it('opens a secure form, submits once, and does not claim the existing take', async () => {
    const onDeveloperLogin = jest.fn();
    const { tree, onClose } = await renderOtpFlow({ devLoginEnabled: true, onDeveloperLogin });
    act(() => tree.root.findByProps({ accessibilityLabel: 'Use Dev Test Account' }).props.onPress());
    const passwordInput = tree.root.findByProps({ accessibilityLabel: 'Development test account password' });
    expect(passwordInput.props.secureTextEntry).toBe(true);
    act(() => {
      tree.root.findByProps({ accessibilityLabel: 'Development test account email' }).props.onChangeText('owner@example.com');
      passwordInput.props.onChangeText('owner-input');
    });
    await act(async () => {
      const submit = tree.root.findByProps({ accessibilityLabel: 'Sign In for Testing' }).props.onPress;
      submit();
      submit();
      await Promise.resolve();
    });
    expect(mockSignInWithDevTestAccount).toHaveBeenCalledTimes(1);
    expect(onDeveloperLogin).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(tree.root.findAllByProps({ accessibilityLabel: 'Sign In for Testing' })).toHaveLength(0);
    act(() => tree.unmount());
  });

  it('clears the password after failure and keeps the form open', async () => {
    mockSignInWithDevTestAccount.mockRejectedValueOnce(new Error('failed'));
    const { tree, onClose } = await renderOtpFlow({ devLoginEnabled: true });
    act(() => tree.root.findByProps({ accessibilityLabel: 'Use Dev Test Account' }).props.onPress());
    act(() => {
      tree.root.findByProps({ accessibilityLabel: 'Development test account email' }).props.onChangeText('owner@example.com');
      tree.root.findByProps({ accessibilityLabel: 'Development test account password' }).props.onChangeText('owner-input');
    });
    await act(async () => {
      tree.root.findByProps({ accessibilityLabel: 'Sign In for Testing' }).props.onPress();
      await Promise.resolve();
    });
    expect(tree.root.findByProps({ accessibilityLabel: 'Development test account password' }).props.value).toBe('');
    expect(onClose).not.toHaveBeenCalled();
    act(() => tree.unmount());
  });

  it('clears development credentials when returning to the code form', async () => {
    const { tree } = await renderOtpFlow({ devLoginEnabled: true });
    act(() => tree.root.findByProps({ accessibilityLabel: 'Use Dev Test Account' }).props.onPress());
    act(() => {
      tree.root.findByProps({ accessibilityLabel: 'Development test account email' }).props.onChangeText('owner@example.com');
      tree.root.findByProps({ accessibilityLabel: 'Development test account password' }).props.onChangeText('owner-input');
    });
    act(() => tree.root.findByProps({ accessibilityLabel: 'Back to Code' }).props.onPress());
    act(() => tree.root.findByProps({ accessibilityLabel: 'Use Dev Test Account' }).props.onPress());
    expect(tree.root.findByProps({ accessibilityLabel: 'Development test account email' }).props.value).toBe('');
    expect(tree.root.findByProps({ accessibilityLabel: 'Development test account password' }).props.value).toBe('');
    act(() => tree.unmount());
  });

  it('reports the requesting take and owner after a late signup claim, without claiming the next take', async () => {
    authServiceMocks.getSession.mockResolvedValue({ user: { id: 'owner-one', is_anonymous: false } });
    let finishClaim!: (id: string) => void;
    authServiceMocks.claimUnclaimedAttempt.mockImplementationOnce(() => new Promise<string>((resolve) => { finishClaim = resolve; }));
    const onAttemptClaimed = jest.fn<NonNullable<React.ComponentProps<typeof SignupFlow>['onAttemptClaimed']>>(() => undefined);
    const renderProps = (activeAttempt: UnclaimedAttempt) => React.createElement(SignupFlow, {
      attempt: activeAttempt,
      onAttemptClaimed,
      onClose: jest.fn(),
      visible: true,
    });
    let tree!: ReturnType<typeof create>;
    await act(async () => { tree = create(renderProps(attempt)); });
    await act(async () => { useAuthFlowStore.getState().setStep('complete'); });
    expect(authServiceMocks.claimUnclaimedAttempt.mock.calls.at(-1)?.[0]).toMatchObject({ clientAttemptId: 'attempt-1' });
    await act(async () => { tree.update(renderProps({ ...attempt, clientAttemptId: 'attempt-2' })); });
    await act(async () => { finishClaim('server-attempt-1'); });
    expect(onAttemptClaimed).toHaveBeenCalledWith({
      serverAttemptId: 'server-attempt-1', clientAttemptId: 'attempt-1', ownerId: 'owner-one', authPath: null,
    });
    expect(authServiceMocks.claimUnclaimedAttempt.mock.calls).toHaveLength(1);
    act(() => tree.unmount());
  });

  it('waits for an existing-account upload handoff before showing Done and reports a failed resume honestly', async () => {
    let finishResume!: (started: boolean) => void;
    const onAttemptClaimed = jest.fn(() => new Promise<boolean>((resolve) => { finishResume = resolve; }));
    const { tree, onClose } = await renderOtpFlow({ autoResumeUpload: true, onAttemptClaimed });
    authServiceMocks.getSession.mockResolvedValue({ user: { id: 'existing-owner', is_anonymous: false } });
    act(() => {
      tree.root.findByProps({ placeholder: '12345678' }).props.onChangeText('12345678');
      tree.root.findByProps({ accessibilityLabel: 'Verify code' }).props.onPress();
    });
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(onAttemptClaimed).toHaveBeenCalledWith({
      serverAttemptId: 'attempt-1', clientAttemptId: 'attempt-1', ownerId: 'existing-owner', authPath: 'existing_sign_in',
    });
    expect(tree.root.findAllByProps({ accessibilityLabel: 'Done' })).toHaveLength(0);
    expect(onClose).not.toHaveBeenCalled();
    await act(async () => { finishResume(false); });
    expect(tree.root.findByProps({ children: 'Quick Read did not start.' })).toBeTruthy();
    expect(JSON.stringify(tree.toJSON())).toContain('Quick Read did not start.');
    act(() => tree.unmount());
  });
  it('treats an already signed-in session after relaunch as an existing-account resume', async () => {
    authServiceMocks.getSession.mockResolvedValue({ user: { id: 'existing-owner', is_anonymous: false } });
    authRecoveryMocks.authFlowResumeStep.mockReturnValue('complete');
    const onAttemptClaimed = jest.fn<NonNullable<React.ComponentProps<typeof SignupFlow>['onAttemptClaimed']>>(() => true);
    let tree!: ReturnType<typeof create>;
    await act(async () => {
      tree = create(React.createElement(SignupFlow, {
        attempt,
        autoResumeUpload: true,
        onAttemptClaimed,
        onClose: jest.fn(),
        visible: true,
      }));
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(onAttemptClaimed).toHaveBeenCalledWith({
      serverAttemptId: 'attempt-1', clientAttemptId: 'attempt-1', ownerId: 'existing-owner', authPath: 'existing_sign_in',
    });
    expect(authServiceMocks.claimUnclaimedAttempt.mock.calls).toHaveLength(1);
    expect(JSON.stringify(tree.toJSON())).toContain('Starting your Quick Read…');
    expect(JSON.stringify(tree.toJSON())).not.toContain('Your account is ready.');
    act(() => tree.unmount());
  });

  it('claims and resumes at most once when verification callbacks arrive twice', async () => {
    authServiceMocks.getSession.mockResolvedValue({ user: { id: 'existing-owner', is_anonymous: false } });
    const onAttemptClaimed = jest.fn<NonNullable<React.ComponentProps<typeof SignupFlow>['onAttemptClaimed']>>(() => true);
    let tree!: ReturnType<typeof create>;
    await act(async () => {
      tree = create(React.createElement(SignupFlow, {
        attempt,
        autoResumeUpload: true,
        onAttemptClaimed,
        onClose: jest.fn(),
        visible: true,
      }));
      await Promise.resolve();
    });
    act(() => tree.root.findByProps({ accessibilityLabel: 'Sign In' }).props.onPress());
    await act(async () => {
      tree.root.findByProps({ placeholder: 'you@example.com' }).props.onChangeText('owner@example.com');
      tree.root.findByProps({ accessibilityLabel: 'Send email code' }).props.onPress();
      await Promise.resolve();
    });
    act(() => {
      tree.root.findByProps({ placeholder: '12345678' }).props.onChangeText('12345678');
      const verify = tree.root.findByProps({ accessibilityLabel: 'Verify code' }).props.onPress;
      verify();
      verify();
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(authServiceMocks.claimUnclaimedAttempt.mock.calls).toHaveLength(1);
    expect(onAttemptClaimed).toHaveBeenCalledTimes(1);
    act(() => tree.unmount());
  });

  it('shows processing directly after a successful OTP handoff without an account-ready stop', async () => {
    const { tree, onClose } = await renderOtpFlow();
    authServiceMocks.getSession.mockResolvedValue({ user: { id: 'existing-owner', is_anonymous: false } });
    const onAttemptClaimed = jest.fn(async () => true);
    await act(async () => {
      tree.update(React.createElement(SignupFlow, {
        attempt,
        autoResumeUpload: true,
        onAttemptClaimed,
        onClose,
        visible: true,
      }));
    });
    act(() => useAuthFlowStore.getState().setStep('sign_in_otp'));
    act(() => {
      tree.root.findByProps({ placeholder: '12345678' }).props.onChangeText('12345678');
      tree.root.findByProps({ accessibilityLabel: 'Verify code' }).props.onPress();
    });
    await act(async () => { await Promise.resolve(); await Promise.resolve(); });
    expect(onAttemptClaimed).toHaveBeenCalledTimes(1);
    expect(tree.root.findAllByProps({ children: 'Your account is ready.' })).toHaveLength(0);
    expect(tree.root.findAllByProps({ accessibilityLabel: 'Done' })).toHaveLength(0);
    expect(tree.root.findByProps({ testID: 'auth-quick-read-processing' })).toBeTruthy();
    // Parent consumes consent while the native auth modal is still dismissing.
    await act(async () => {
      tree.update(React.createElement(SignupFlow, {
        attempt,
        autoResumeUpload: false,
        onAttemptClaimed,
        onClose,
        visible: true,
      }));
      await Promise.resolve();
    });
    expect(tree.root.findByProps({ testID: 'auth-quick-read-processing' })).toBeTruthy();
    expect(tree.root.findAllByProps({ children: 'Your account is ready.' })).toHaveLength(0);
    expect(onClose).not.toHaveBeenCalled();
    act(() => tree.unmount());
  });

  it('does not let late auth hydration clear an OTP handoff already in progress', async () => {
    let resolveHydration!: (value: unknown) => void;
    authServiceMocks.getSession.mockResolvedValue({ user: { id: 'existing-owner', is_anonymous: false } });
    authServiceMocks.getSession.mockImplementationOnce(() => new Promise((resolve) => { resolveHydration = resolve; }));
    const onAttemptClaimed = jest.fn(async () => true);
    let tree!: ReturnType<typeof create>;
    await act(async () => {
      tree = create(React.createElement(SignupFlow, {
        attempt,
        autoResumeUpload: true,
        onAttemptClaimed,
        onClose: jest.fn(),
        visible: true,
      }));
      await Promise.resolve();
    });
    act(() => tree.root.findByProps({ accessibilityLabel: 'Sign In' }).props.onPress());
    await act(async () => {
      tree.root.findByProps({ placeholder: 'you@example.com' }).props.onChangeText('owner@example.com');
      tree.root.findByProps({ accessibilityLabel: 'Send email code' }).props.onPress();
      await Promise.resolve();
    });
    act(() => {
      tree.root.findByProps({ placeholder: '12345678' }).props.onChangeText('12345678');
      tree.root.findByProps({ accessibilityLabel: 'Verify code' }).props.onPress();
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(onAttemptClaimed).toHaveBeenCalledTimes(1);
    expect(tree.root.findByProps({ testID: 'auth-quick-read-processing' })).toBeTruthy();

    await act(async () => {
      resolveHydration({ user: { id: 'existing-owner', is_anonymous: false } });
      await Promise.resolve();
    });
    expect(tree.root.findByProps({ testID: 'auth-quick-read-processing' })).toBeTruthy();
    expect(tree.root.findAllByProps({ children: 'Your account is ready.' })).toHaveLength(0);
    act(() => tree.unmount());
  });
});

describe('SignupFlow post-verification handoff', () => {
  beforeEach(() => {
    authServiceMocks.getSession.mockResolvedValue({ user: { id: 'owner-one', is_anonymous: false } });
    act(() => {
      useAuthFlowStore.getState().reset();
    });
  });

  async function openCodeStep(props: Record<string, unknown>) {
    let tree!: ReturnType<typeof create>;
    await act(async () => {
      tree = create(React.createElement(SignupFlow, { onClose: jest.fn(), visible: true, ...props } as never));
      await Promise.resolve();
    });
    await act(async () => { useAuthFlowStore.getState().setEmail('owner@example.com'); useAuthFlowStore.getState().setStep('sign_in_otp'); });
    return tree;
  }

  it('verifies automatically once a full code is entered and does not wait for a button press', async () => {
    const tree = await openCodeStep({ attempt: null });
    const verify = (jest.requireMock('./auth-service') as { verifyEmailSignIn: { mock: { calls: unknown[][] } } }).verifyEmailSignIn;
    const before = verify.mock.calls.length;
    await act(async () => { tree.root.findByProps({ placeholder: '12345678' }).props.onChangeText('1234567'); });
    expect(verify.mock.calls.length).toBe(before);
    await act(async () => { tree.root.findByProps({ placeholder: '12345678' }).props.onChangeText('1234 5678'); await Promise.resolve(); });
    expect(verify.mock.calls.at(-1)).toEqual(['owner@example.com', '12345678']);
    act(() => tree.unmount());
  });

  it('closes straight back to the app after a plain sign-in, with no account-ready screen', async () => {
    const onClose = jest.fn();
    const tree = await openCodeStep({ attempt: null, onClose });
    await act(async () => { tree.root.findByProps({ placeholder: '12345678' }).props.onChangeText('12345678'); await Promise.resolve(); await Promise.resolve(); });
    expect(onClose).toHaveBeenCalledTimes(1);
    act(() => tree.unmount());
  });
});
