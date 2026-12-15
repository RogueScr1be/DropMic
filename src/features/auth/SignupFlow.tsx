import { useEffect, useRef, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import * as AppleAuthentication from 'expo-apple-authentication';
import * as Haptics from 'expo-haptics';

import { colors } from '@/ui/theme';

import { useAuthFlowStore } from './auth-flow-store';
import { authFlowResumeStep, getPendingAuth } from './auth-recovery';
import {
  AuthServiceError,
  beginAppleSignIn,
  beginEmailConversion,
  beginEmailSignIn,
  claimUnclaimedAttempt,
  getSession,
  isAppleSignInAvailable,
  isDevTestLoginEnabled,
  signInWithDevTestAccount,
  verifyEmailConversion,
  verifyEmailSignIn,
} from './auth-service';
import { EMAIL_OTP_LENGTH, isOtpComplete, sanitizeOtpInput } from './otp-input';
import type { UnclaimedAttempt } from './auth-recovery';

export function SignupFlow({
  attempt,
  autoResumeUpload = false,
  mode = 'conversion',
  onAttemptClaimed,
  onClose,
  onDeveloperLogin,
  visible,
}: {
  attempt: UnclaimedAttempt | null;
  autoResumeUpload?: boolean;
  mode?: 'conversion' | 'sign-in';
  onAttemptClaimed?: (claim: { serverAttemptId: string; clientAttemptId: string; ownerId: string }) => void;
  onClose: () => void;
  onDeveloperLogin?: () => void;
  visible: boolean;
}) {
  const step = useAuthFlowStore((state) => state.step);
  const activeStep = step === 'closed' ? 'explanation' : step;
  const email = useAuthFlowStore((state) => state.email);
  const setStep = useAuthFlowStore((state) => state.setStep);
  const setEmail = useAuthFlowStore((state) => state.setEmail);
  const reset = useAuthFlowStore((state) => state.reset);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [appleSignInAvailable, setAppleSignInAvailable] = useState(false);
  const [devLoginOpen, setDevLoginOpen] = useState(false);
  const [devEmail, setDevEmail] = useState('');
  const [devPassword, setDevPassword] = useState('');
  const devLoginInFlight = useRef(false);
  const isPostRecordingConversion = Boolean(attempt);
  const claimedAttemptRef = useRef<string | null>(null);
  const claimStartedForCompletionRef = useRef(false);

  useEffect(() => {
    if (!visible) claimStartedForCompletionRef.current = false;
  }, [visible]);

  useEffect(() => {
    if (!visible || Platform.OS !== 'ios') {
      return;
    }
    let cancelled = false;
    void isAppleSignInAvailable().then((available) => {
      if (!cancelled) setAppleSignInAvailable(available);
    });
    return () => {
      cancelled = true;
    };
  }, [visible]);

  useEffect(() => {
    if (!visible) {
      return;
    }
    let cancelled = false;
    void (async () => {
      const session = await getSession().catch(() => null);
      const pendingAuth = await getPendingAuth();
      if (cancelled) {
        return;
      }
      const nextStep = authFlowResumeStep(session, pendingAuth);
      if (nextStep === 'otp' || nextStep === 'sign_in_otp') {
        setEmail(pendingAuth?.email ?? '');
      }
      setStep(nextStep === 'explanation' && mode === 'sign-in' ? 'sign_in_email' : nextStep);
    })();
    return () => {
      cancelled = true;
    };
  }, [mode, setEmail, setStep, visible]);

  const close = () => {
    claimStartedForCompletionRef.current = false;
    reset();
    setError(null);
    setDevLoginOpen(false);
    setDevEmail('');
    setDevPassword('');
    onClose();
  };

  useEffect(() => () => {
    setDevEmail('');
    setDevPassword('');
  }, []);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (actionError) {
      setError(actionError instanceof AuthServiceError ? actionError.message : 'Account setup failed. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const sendCode = () =>
    void run(async () => {
      if (activeStep === 'sign_in_email') {
        await beginEmailSignIn(email);
        setStep('sign_in_otp');
      } else {
        await beginEmailConversion(email);
        setStep('otp');
      }
    });

  const verifyCode = (code: string = otp) =>
    void run(async () => {
      if (activeStep === 'sign_in_otp') {
        await verifyEmailSignIn(email, code);
      } else {
        await verifyEmailConversion(email, code);
      }
      setOtp('');
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      await finishSetup();
      // A sign-in that has nothing left to hand off (no take to claim and
      // upload) just returns to the app — no intermediate "account ready"
      // screen with Sign out / Delete account buttons.
      if (!attempt) close();
    });

  const handleAppleSignIn = () =>
    void run(async () => {
      const session = await beginAppleSignIn();
      // `null` means the user dismissed Apple's own sheet — not an error,
      // and nothing in this screen's state needs to change for it.
      if (!session) return;
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      await finishSetup();
      if (!attempt) close();
    });

  const handleOtpChange = (raw: string) => {
    const next = sanitizeOtpInput(raw);
    setOtp(next);
    // Auto-verifies the moment a full code is typed or pasted (iOS one-time-code
    // autofill lands here too); never while a request is already running.
    if (isOtpComplete(next) && !busy) verifyCode(next);
  };

  const submitDevLogin = async () => {
    if (busy || devLoginInFlight.current) {
      return;
    }
    devLoginInFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      await signInWithDevTestAccount(devEmail, devPassword);
      setDevEmail('');
      setDevPassword('');
      onDeveloperLogin?.();
      close();
    } catch (loginError) {
      setError(loginError instanceof AuthServiceError ? loginError.message : 'Development test login failed.');
    } finally {
      setDevPassword('');
      setBusy(false);
      devLoginInFlight.current = false;
    }
  };

  const [otp, setOtp] = useState('');

  const finishSetup = async () => {
    if (claimStartedForCompletionRef.current) return;
    const requestedAttempt = attempt;
    if (!requestedAttempt) {
      setStep('complete');
      return;
    }
    if (claimedAttemptRef.current === requestedAttempt.clientAttemptId) {
      setStep('complete');
      return;
    }
    claimStartedForCompletionRef.current = true;
    try {
      const session = await getSession();
      if (!session?.user) throw new AuthServiceError('Your session expired. Your local take is still recoverable.');
      const requestOwnerId = session.user.id;
      const claimedAttemptId = await claimUnclaimedAttempt(requestedAttempt);
      if (typeof claimedAttemptId === 'string') {
        claimedAttemptRef.current = requestedAttempt.clientAttemptId;
        onAttemptClaimed?.({ serverAttemptId: claimedAttemptId, clientAttemptId: requestedAttempt.clientAttemptId, ownerId: requestOwnerId });
      }
      setStep('complete');
    } catch (error) {
      claimStartedForCompletionRef.current = false;
      throw error;
    }
  };

  useEffect(() => {
    if (!visible || activeStep !== 'complete' || !attempt || claimedAttemptRef.current === attempt.clientAttemptId) {
      return;
    }
    void run(finishSetup);
    // finishSetup intentionally captures the current visible attempt and callbacks.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeStep, attempt, visible]);

  return (
    <Modal accessibilityViewIsModal animationType="slide" onRequestClose={close} transparent visible={visible}>
      <View style={styles.backdrop}>
        <ScrollView contentContainerStyle={styles.scrollContent} style={styles.sheet}>
          <View style={styles.headerRow}>
            <Text style={styles.kicker}>DROPMIC</Text>
            <Pressable accessibilityLabel="Close account setup" accessibilityRole="button" onPress={close} style={styles.closeButton}>
              <Text style={styles.closeText}>Close</Text>
            </Pressable>
          </View>

          {activeStep === 'explanation' && (
            <>
              <Text accessibilityRole="header" style={styles.title}>{isPostRecordingConversion ? 'Join DropMic' : 'Returning to DropMic?'}</Text>
              <Text style={styles.body}>
                {isPostRecordingConversion
                  ? autoResumeUpload
                    ? 'You asked to upload this saved Drop for Quick Read. After your code is verified, the upload starts automatically. Your recording stays on this device if setup fails.'
                    : 'Practice speaking with a saved Drop. Ready for your first Quick Read?'
                  : 'Sign in before recording so new Drops attach to your existing account.'}
              </Text>
              {appleSignInAvailable && (
                <>
                  <AppleAuthentication.AppleAuthenticationButton
                    accessibilityLabel="Sign in with Apple"
                    accessibilityRole="button"
                    buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
                    buttonType={AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN}
                    cornerRadius={12}
                    onPress={handleAppleSignIn}
                    style={styles.appleButton}
                  />
                  <Text style={styles.orDivider}>or</Text>
                </>
              )}
              <FlowButton disabled={busy} label={isPostRecordingConversion ? 'Sign Up' : 'Create a new account'} onPress={() => setStep('email')} />
              <FlowButton disabled={busy} label="Sign In" onPress={() => setStep('sign_in_email')} secondary />
            </>
          )}

          {(activeStep === 'email' || activeStep === 'sign_in_email') && (
            <>
              <Text accessibilityRole="header" style={styles.title}>{activeStep === 'email' ? 'Where should we send the code?' : 'Welcome back.'}</Text>
              <Text style={styles.body}>{activeStep === 'email' ? 'We use a one-time code. No password required.' : 'Enter the email on your DropMic account.'}</Text>
              <TextInput autoCapitalize="none" autoComplete="email" autoCorrect={false} keyboardType="email-address" onChangeText={setEmail} placeholder="you@example.com" style={styles.input} textContentType="emailAddress" value={email} />
              <FlowButton disabled={busy} label={busy ? 'Sending code…' : 'Send email code'} onPress={sendCode} />
              <FlowButton label="Back" onPress={() => setStep('explanation')} secondary />
            </>
          )}

          {(activeStep === 'otp' || activeStep === 'sign_in_otp') && (
            <>
              {!devLoginOpen ? (
                <>
                  <Text accessibilityRole="header" style={styles.title}>Enter your code.</Text>
                  <Text style={styles.body}>We sent a one-time code to {email}. Your local take stays recoverable if the code expires.</Text>
                  <TextInput autoCapitalize="none" autoComplete="one-time-code" autoCorrect={false} keyboardType="number-pad" maxLength={EMAIL_OTP_LENGTH + 2} onChangeText={handleOtpChange} placeholder={'12345678'.slice(0, EMAIL_OTP_LENGTH)} style={styles.input} textContentType="oneTimeCode" value={otp} />
                  <FlowButton disabled={busy || !isOtpComplete(otp)} label={busy ? 'Checking code…' : 'Verify code'} onPress={() => verifyCode()} />
                  {isDevTestLoginEnabled() && <FlowButton label="Use Dev Test Account" onPress={() => setDevLoginOpen(true)} secondary />}
                  <FlowButton label="Back" onPress={() => setStep(activeStep === 'otp' ? 'email' : 'sign_in_email')} secondary />
                </>
              ) : (
                <>
                  <Text accessibilityRole="header" style={styles.title}>Development test account.</Text>
                  <Text style={styles.body}>Development only — unavailable in Release builds.</Text>
                  <TextInput accessibilityLabel="Development test account email" autoCapitalize="none" autoComplete="email" autoCorrect={false} keyboardType="email-address" onChangeText={setDevEmail} placeholder="Email" style={styles.input} value={devEmail} />
                  <TextInput accessibilityLabel="Development test account password" autoCapitalize="none" autoCorrect={false} onChangeText={setDevPassword} placeholder="Password" secureTextEntry style={styles.input} value={devPassword} />
                  <FlowButton disabled={busy || devEmail.trim().length === 0 || devPassword.length === 0} label={busy ? 'Signing in…' : 'Sign In for Testing'} onPress={() => void submitDevLogin()} />
                  <FlowButton label="Back to Code" onPress={() => { setDevLoginOpen(false); setDevEmail(''); setDevPassword(''); setError(null); }} secondary />
                </>
              )}
            </>
          )}

          {activeStep === 'complete' && (
            attempt && autoResumeUpload ? (
              <>
                <Text accessibilityLiveRegion="polite" accessibilityRole="header" style={styles.title}>Starting your Quick Read…</Text>
                <Text style={styles.body}>Your saved recording stays on this device while it uploads.</Text>
              </>
            ) : (
              <>
                <Text accessibilityRole="header" style={styles.title}>You&apos;re signed in.</Text>
                <Text style={styles.body}>{attempt
                  ? 'This take is attached to your account. Your recording remains on this device until you approve the Quick Read upload.'
                  : 'New recordings can attach to this sign-in.'}</Text>
                <FlowButton label="Done" onPress={close} />
              </>
            )
          )}

          {error && <Text accessibilityLiveRegion="polite" style={styles.error}>{error}</Text>}
        </ScrollView>
      </View>
    </Modal>
  );
}

function FlowButton({ disabled = false, label, onPress, secondary = false }: { disabled?: boolean; label: string; onPress: () => void; secondary?: boolean }) {
  return (
    <Pressable accessibilityLabel={label} accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={[styles.button, secondary && styles.secondaryButton, disabled && styles.disabled]}>
      <Text style={[styles.buttonText, secondary && styles.secondaryButtonText]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  backdrop: { backgroundColor: 'rgba(24, 51, 45, 0.58)', flex: 1, justifyContent: 'flex-end' },
  sheet: { backgroundColor: '#fffaf2', borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: '92%' },
  scrollContent: { gap: 16, padding: 24, paddingBottom: 42 },
  headerRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  kicker: { color: '#e4572e', fontSize: 11, fontWeight: '900', letterSpacing: 2 },
  closeButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 },
  closeText: { color: '#526c63', fontSize: 14, fontWeight: '700' },
  title: { color: '#18332d', fontFamily: 'Georgia', fontSize: 32, fontWeight: '700', lineHeight: 38 },
  body: { color: '#526c63', fontSize: 16, lineHeight: 24 },
  input: { backgroundColor: '#f4ebdd', borderColor: '#c4b5a2', borderRadius: 12, borderWidth: 1, color: '#18332d', fontSize: 16, minHeight: 54, paddingHorizontal: 16 },
  button: { alignItems: 'center', backgroundColor: colors.ink, borderRadius: 12, justifyContent: 'center', minHeight: 54, paddingHorizontal: 16 },
  secondaryButton: { backgroundColor: 'transparent', borderColor: '#b9aa98', borderWidth: 1 },
  buttonText: { color: '#fffaf2', fontSize: 15, fontWeight: '900' },
  secondaryButtonText: { color: '#18332d' },
  disabled: { opacity: 0.45 },
  appleButton: { height: 54, width: '100%' },
  orDivider: { color: '#8a9690', fontSize: 13, fontWeight: '700', textAlign: 'center' },
  error: { backgroundColor: '#f8d8ca', borderRadius: 10, color: '#8c321e', fontSize: 14, lineHeight: 20, padding: 12 },
});
