import type { DockMode } from '@/features/recording/MorphingDropDock';
import type { RecordingState } from '@/features/recording/recording-machine';

export type FirstUsePhase =
  | 'splash'
  | 'welcome'
  | 'age_gate'
  | 'topic_reveal'
  | 'duration_selection'
  | 'countdown'
  | 'recording'
  | 'completion';

export const SPLASH_DURATION_MS = 900;
export const PREPARATION_COUNTDOWN_MS = 1_800;

/** The Welcome hero is a one-time, first-launch screen — shown once, like the age gate, never again once `welcomeSeen` is true. */
export function firstScreenAfterSplash(ageGateAccepted: boolean, welcomeSeen: boolean): FirstUsePhase {
  if (!welcomeSeen) {
    return 'welcome';
  }
  return ageGateAccepted ? 'topic_reveal' : 'age_gate';
}

export function formatSpeakingTime(milliseconds: number) {
  const seconds = Math.max(0, Math.floor(milliseconds / 1_000));
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

export function formatCountdownNumber(startedAtMs: number, nowMs: number) {
  const elapsed = Math.max(0, nowMs - startedAtMs);
  return Math.max(1, Math.ceil((PREPARATION_COUNTDOWN_MS - elapsed) / 600));
}

export function phaseForRecordingState(state: RecordingState): FirstUsePhase | null {
  if (state === 'countdown') {
    return 'countdown';
  }
  if (state === 'recording' || state === 'paused' || state === 'completing' || state === 'cancelling') {
    return 'recording';
  }
  if (state === 'completed') {
    return 'completion';
  }
  return null;
}

/**
 * Maps the already-derived display phase to a `MorphingDropDock` mode — reusing this
 * file's own `phaseForRecordingState`/`FirstUsePhase` derivation rather than deriving
 * dock state independently. `null` means the dock isn't shown on that phase at all
 * (age gate, countdown, Welcome, interrupted, error): those screens either have
 * their own full-screen flow or aren't part of the recording→review→CTA
 * progression the dock represents. Topic reveal and duration selection each have
 * exactly one primary action (Continue/Start) and now use the dock's `'cta'` mode
 * for it as a fixed floating bottom button, so the rest of each screen's content
 * can scroll underneath it rather than that button taking up in-flow space —
 * `DockMode`'s `'idle'` value is still unreachable from here (no screen wants the
 * small circular shape), but stays on the type for MorphingDropDock's own
 * general-purpose contract (and its own tests covering all modes).
 */
export function dockModeForPhase(phase: FirstUsePhase | 'interrupted' | 'error'): DockMode | null {
  if (phase === 'recording') {
    return 'recording';
  }
  if (phase === 'completion') {
    return 'review';
  }
  if (phase === 'topic_reveal' || phase === 'duration_selection') {
    return 'cta';
  }
  return null;
}

export function createCompletionGate(onComplete: () => void) {
  let completed = false;
  return () => {
    if (completed) {
      return;
    }
    completed = true;
    onComplete();
  };
}

export function shouldPlayClack(soundEnabled: boolean) {
  return soundEnabled;
}

export function shouldAnimateSolari(reducedMotion: boolean) {
  return !reducedMotion;
}

export type RecoveryPresentation = 'retained-take' | 'auth-recovery' | null;

export function recoveryPresentationForState({
  hasAuthRecovery,
  hasHiddenCompletedTake,
  hasRetainedCompletedTake,
}: {
  hasAuthRecovery: boolean;
  hasHiddenCompletedTake: boolean;
  hasRetainedCompletedTake: boolean;
}): RecoveryPresentation {
  if (hasHiddenCompletedTake || hasRetainedCompletedTake) {
    return 'retained-take';
  }
  return hasAuthRecovery ? 'auth-recovery' : null;
}

export type RecordingStartDecision = 'start' | 'wait-for-retained-take-hydration' | 'confirm-retained-take-replacement';

export function recordingStartDecision({
  hasRetainedTake,
  replaceRetainedTake,
  retainedTakeHydrating,
}: {
  hasRetainedTake: boolean;
  replaceRetainedTake: boolean;
  retainedTakeHydrating: boolean;
}): RecordingStartDecision {
  if (retainedTakeHydrating) {
    return 'wait-for-retained-take-hydration';
  }
  if (hasRetainedTake && !replaceRetainedTake) {
    return 'confirm-retained-take-replacement';
  }
  return 'start';
}
