import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { StatusBar } from 'expo-status-bar';
import { SymbolView } from 'expo-symbols';
import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';

import { SignupFlow } from '@/features/auth/SignupFlow';
import { useAuthFlowStore } from '@/features/auth/auth-flow-store';
import { clearUnclaimedAttempt, getUnclaimedAttempt, saveAndVerifyUnclaimedAttempt, type UnclaimedAttempt } from '@/features/auth/auth-recovery';
import { canResumeQuickReadAfterAuth, clearPendingQuickReadIntent, getPendingQuickReadIntent, savePendingQuickReadIntent } from '@/features/auth/post-auth-quick-read-intent';
import { findRecoverableQuickReadTake } from '@/features/auth/post-auth-quick-read-recovery';
import { canBeginPracticeFix } from '@/features/quick-read/practice-fix';
import { claimChallengeAttempt, claimUnclaimedAttempt, getOwnedAttemptId, getSession } from '@/features/auth/auth-service';
import { isSupabaseConfigured, supabase } from '@/features/auth/auth-client';
import { useCompletionBell } from '@/features/completion/completion-sound';
import { CompletionMark } from '@/features/completion/CompletionMark';
import { CompletionBloomTransition } from '@/features/transitions/CompletionBloomTransition';
import {
  prepareAnonymousMicFlowSession,
  createMicFlowSnapshotCoordinator,
  getMicFlowOwnerId,
  recordMicFlowCompletion,
  type MicFlowCompletion,
  type MicFlowRecordingIdentity,
  type MicFlowSnapshot,
} from '@/features/mic-flow/mic-flow-service';
import { MicFlowCard } from '@/features/mic-flow/MicFlowCard';
import { trackEvent } from '@/features/analytics/analytics';
import { ChallengeRecoveryAction, ChallengeShareAction } from '@/features/challenge/ChallengeShareAction';
import { ChallengeTransitionView } from '@/features/challenge/ChallengeTransitionView';
import {
  clearChallengeAttemptSession,
  getChallengeAttemptSession,
  markChallengeAcceptanceRecorded,
  saveChallengeAttemptSession,
  shouldPreserveChallengeAttemptOnBackground,
  shouldRecordChallengeAcceptance,
} from '@/features/challenge/challenge-attempt-session';
import { createPersistAndShareChallenge, isChallengeShareEligible } from '@/features/challenge/challenge-share-action';
import { findActiveChallengeForAttempt, resolveChallenge, rotateChallengeLink, type OwnerChallenge } from '@/features/challenge/challenge-service';
import {
  challengePreparationError,
  isChallengeDestinationCommitted,
  shouldStartChallengePreparation,
  type ChallengePreparationState,
  type ChallengeTransitionStage,
} from '@/features/challenge/challenge-transition';
import { getChallengeShareLink, saveChallengeShareLink, type ChallengeShareLinkRecord } from '@/features/challenge/challenge-share-storage';
import {
  clearPendingChallenge,
  confirmPendingChallenge,
  getPendingChallenge,
  savePendingChallenge,
} from '@/features/challenge/challenge-routing';
import { PlusPaywall } from '@/features/billing/PlusPaywall';
import { SkillPacksStore } from '@/features/billing/SkillPacksStore';
import { bindRevenueCatSession } from '@/features/billing/revenuecat-session';
import { getPlusDisplayEligibility } from '@/features/billing/plus-display';
import { getOwnedSkillPackIds } from '@/features/billing/skill-pack-service';
import { SKILL_PACKS, type SkillPackId, type SkillPackPracticeContent } from '@/features/topics/skill-packs';
import { AgeGate } from '@/features/first-use/AgeGate';
import {
  dockModeForPhase,
  firstScreenAfterSplash,
  PREPARATION_COUNTDOWN_MS,
  SPLASH_DURATION_MS,
  formatCountdownNumber,
  formatSpeakingTime,
  phaseForRecordingState,
  recoveryPresentationForState,
  recordingStartDecision,
  type FirstUsePhase,
} from '@/features/first-use/first-use-flow';
import { hasAcceptedAgeGate, hasSeenWelcome, saveAgeGateAcceptance, saveWelcomeSeen } from '@/features/first-use/first-run-storage';
import { SplashReveal } from '@/features/first-use/SplashReveal';
import { useReducedMotion } from '@/features/first-use/use-reduced-motion';
import { WelcomeScreen } from '@/features/first-use/WelcomeScreen';
import { useSolariTransition } from '@/features/transitions/SolariTransitionOverlay';
import { screenSnapshotRootRef } from '@/features/transitions/screen-snapshot-root';
import { QuickReadFlow } from '@/features/quick-read/QuickReadFlow';
import { QuickReadPreviewHarness } from '@/features/quick-read/QuickReadPreviewHarness';
import { SettingsSheet } from '@/features/settings/SettingsSheet';
import {
  bindServerAttemptForSelectedTake,
  consumeTakeIdentity,
  createConsumedTakeIdentity,
  createPendingTakeIdentity,
  createTakeIdentity,
  getServerAttemptIdForTake,
  prepareIdentityForRecording,
  type ServerAttemptBinding,
  type TakeIdentity,
  type TakeIdentityLifecycle,
} from '@/features/quick-read/attempt-identity';
import { createPracticeFixTake, PRACTICE_FIX_DURATION_SECONDS } from '@/features/quick-read/practice-fix-journey';
import { createTakeTwoTake } from '@/features/quick-read/take-two-journey';
import { useLocalAudioRecorder } from '@/features/recording/use-local-audio-recorder';
import { HoldToCancel } from '@/features/recording/HoldToCancel';
import { RecordingIndicator, normalizeMeteringLevel } from '@/features/recording/RecordingIndicator';
import { StageWaveform } from '@/features/recording/StageWaveform';
import { PostRecordWaveformPlayer } from '@/features/recording/PostRecordWaveformPlayer';
import { downsampleLevels } from '@/features/recording/take-waveform';
import { USE_AUTH_HANDOFF_V2, USE_STAGE_MODE_V2 } from '@/config/feature-flags';
import { DOCK_FOOTPRINT_HEIGHT, MorphingDropDock } from '@/features/recording/MorphingDropDock';
import {
  clearLocalCompletedTake,
  LOCAL_COMPLETED_TAKE_VERSION,
  type LocalCompletedTake,
} from '@/features/recording/local-completed-take';
import { useOwnerSavedTakes } from '@/features/recording/owner-saved-takes';
import { TakeSelector, type TakeSelectorModel } from '@/features/quick-read/TakeSelector';
import {
  deleteSavedDrop,
  getSavedDrops,
  linkTakeTwoSavedDrop,
  saveAndVerifySavedDrop,
  SavedDropLimitError,
  type SavedDrop,
} from '@/features/recording/saved-drops';
import { canShowRetainedTakeCard, createRetainedTakeHydrator } from '@/features/recording/retained-take-hydration';
import {
  deriveActiveElapsedMs,
  isInterruptibleState,
  isRecordingState,
  type RecordingDuration,
} from '@/features/recording/recording-machine';
import { useRecordingStore } from '@/features/recording/recording-store';
import { detectWebRecordingMimeType } from '@/features/recording/web-recording-format';
import { getTopicById, selectNextPackTopic, selectNextTopic, type SpeakingTopic } from '@/features/topics/topic-catalog';
import { SolariBoard } from '@/features/solari/SolariBoard';
import { ActionButton } from '@/ui/ActionButton';
import { AppHeader } from '@/ui/AppHeader';
import { AppShell } from '@/ui/AppShell';
import { DurationPicker } from '@/ui/DurationPicker';
import { PromptCard } from '@/ui/PromptCard';
import { StudioDigitTimer } from '@/ui/StudioDigitTimer';
import { colors, radii, shadows, spacing, typography } from '@/ui/theme';
import { shareDropCard } from '@/features/share/share-service';

type ExperiencePhase = FirstUsePhase | 'interrupted' | 'error';

type AuthQuickReadHandoff = {
  authPath: 'anonymous_conversion' | 'existing_sign_in' | null;
  clientAttemptId: string;
  audioUri: string;
  generation: number;
  idempotencyKey: string;
  ownerId: string;
  serverAttemptId: string;
};

const COMPLETION_HEADLINES = ['Great Job!'] as const;

/**
 * Dev-only escape hatch for `QuickReadPreviewHarness` — `scripts/ui-preview`'s
 * replacement, same convention ("not a route": same `/` path, a query param
 * flips what renders). Checked before any of `DropMicMainScreen`'s own ~100
 * hooks run, so the two branches never interleave their hook calls across a
 * single component instance.
 */
export default function AudioProofScreen() {
  const { preview } = useLocalSearchParams<{ preview?: string }>();
  if (__DEV__ && preview === 'quickread') {
    return <QuickReadPreviewHarness />;
  }
  return <DropMicMainScreen />;
}

/** The last seconds of a take, when Stage Mode's timer shifts to the live accent as a pacing cue. */
const STAGE_PACING_CUE_MS = 5000;

function DropMicMainScreen() {
  const audio = useLocalAudioRecorder(useIsFocused());
  const { auth, challenge, challengeConfirmed } = useLocalSearchParams<{ auth?: string; challenge?: string; challengeConfirmed?: string }>();
  const router = useRouter();
  const reducedMotion = useReducedMotion();
  // Approved for capture: this component's own four screen branches (splash,
  // challenge-prep, welcome, the main app shell) are all plain app-chrome/
  // navigation screens in the app's main view tree — see SolariTransitionOverlay's
  // own doc comment for the full approval contract.
  const { triggerTransition, Overlay: solariTransitionOverlay } = useSolariTransition(reducedMotion, true);
  const recordingState = useRecordingStore((store) => store.state);
  const selectedDurationSeconds = useRecordingStore((store) => store.selectedDurationSeconds);
  const startedAtMs = useRecordingStore((store) => store.startedAtMs);
  const completedAtMs = useRecordingStore((store) => store.completedAtMs);
  const recordingUri = useRecordingStore((store) => store.recordingUri);
  const recordingError = useRecordingStore((store) => store.error);
  const recordingFailureKind = useRecordingStore((store) => store.failureKind);
  const cleanupPending = useRecordingStore((store) => store.cleanupPending);
  const elapsedMs = useRecordingStore((store) => store.elapsedMs);
  const nowMs = useRecordingStore((store) => store.nowMs);
  const dispatch = useRecordingStore((store) => store.dispatch);
  const setNow = useRecordingStore((store) => store.setNow);
  const [phase, setPhase] = useState<ExperiencePhase>('splash');
  // Every screen-level phase change goes through the same Solari curtain —
  // `triggerTransition`'s own contract (the callback only fires at the curtain's
  // midpoint, and always fires — see SolariTransitionOverlay) means this never
  // adds a path where a navigation could be skipped or double-fired; it only
  // delays the real `setPhase` call behind the same animation Welcome's own
  // first transition already uses. Reduced Motion (inside `triggerTransition`
  // itself) calls back immediately, so this is a no-op wrapper in that case.
  const changePhase = useCallback((next: ExperiencePhase) => {
    triggerTransition(() => setPhase(next));
  }, [triggerTransition]);
  const [ageGateAccepted, setAgeGateAccepted] = useState<boolean | null>(null);
  const [welcomeSeen, setWelcomeSeen] = useState<boolean | null>(null);
  const [welcomeStartError, setWelcomeStartError] = useState<string | null>(null);
  const welcomeStartInFlight = useRef(false);
  const [splashElapsed, setSplashElapsed] = useState(false);
  const [topic, setTopic] = useState<SpeakingTopic>(() => selectNextTopic(null));
  const [revealKey, setRevealKey] = useState(0);
  const [countdownStartedAtMs, setCountdownStartedAtMs] = useState<number | null>(null);
  const [countdownNowMs, setCountdownNowMs] = useState(0);
  const [actionError, setActionError] = useState<string | null>(null);
  const [recoveryAttempt, setRecoveryAttempt] = useState<UnclaimedAttempt | null>(null);
  const [serverAttemptBinding, setServerAttemptBinding] = useState<ServerAttemptBinding | null>(null);
  const [isAuthFlowVisible, setIsAuthFlowVisible] = useState(auth === 'complete');
  const [authFlowMode, setAuthFlowMode] = useState<'conversion' | 'sign-in'>('conversion');
  const [isQuickReadVisible, setIsQuickReadVisible] = useState(false);
  const [quickReadAutoStart, setQuickReadAutoStart] = useState(false);
  const [postAuthUploadConsent, setPostAuthUploadConsent] = useState(false);
  const [postAuthUploadStatus, setPostAuthUploadStatus] = useState<'pending' | 'started' | 'failed'>('pending');
  const [recoveryStarting, setRecoveryStarting] = useState(false);
  const [practiceFixCue, setPracticeFixCue] = useState<string | null>(null);
  const [isSettingsVisible, setIsSettingsVisible] = useState(false);
  const settingsButtonRef = useRef<View>(null);
  const [settingsOrigin, setSettingsOrigin] = useState<{ height: number; width: number; x: number; y: number } | null>(null);
  const [isPlusPaywallVisible, setIsPlusPaywallVisible] = useState(false);
  const [isSkillPacksStoreVisible, setIsSkillPacksStoreVisible] = useState(false);
  const [ownedPackIds, setOwnedPackIds] = useState<SkillPackId[]>([]);
  const [activePackId, setActivePackId] = useState<SkillPackId | null>(null);
  const [activePackContent, setActivePackContent] = useState<SkillPackPracticeContent | null>(null);
  const [plusEnabled, setPlusEnabled] = useState(false);
  const [challengeAttempt, setChallengeAttempt] = useState(false);
  const [activeChallengeToken, setActiveChallengeToken] = useState<string | null>(null);
  const [authenticatedUserId, setAuthenticatedUserId] = useState<string | null>(null);
  // Owner-scoped saved-take selection and playback live in the recording data layer.
  const ownerTakesPlayer = useMemo(
    () => ({ play: audio.play, stopPlayback: audio.stopPlayback, isPlaying: audio.isPlaybackPlaying }),
    [audio.isPlaybackPlaying, audio.play, audio.stopPlayback],
  );
  const ownerTakes = useOwnerSavedTakes(authenticatedUserId, ownerTakesPlayer);
  const refreshOwnerTakes = ownerTakes.refresh;
  const [isStarting, setIsStarting] = useState(false);
  const [takeIdentity, setTakeIdentity] = useState<TakeIdentity>(() => createTakeIdentity());
  const serverAttemptId = getServerAttemptIdForTake(serverAttemptBinding, takeIdentity.clientAttemptId);
  const [takeTwoBaselineRunId, setTakeTwoBaselineRunId] = useState<string | null>(null);
  const [micFlowStatus, setMicFlowStatus] = useState<'idle' | 'pending' | 'protected' | 'unprotected' | 'save_decision_required'>('idle');
  const [micFlowSnapshot, setMicFlowSnapshot] = useState<MicFlowSnapshot | null>(null);
  const [micFlowSnapshotLoading, setMicFlowSnapshotLoading] = useState(false);
  const [micFlowSavePromptVisible, setMicFlowSavePromptVisible] = useState(false);
  const [retainedCompletedTake, setRetainedCompletedTake] = useState<SavedDrop | null>(null);
  const [retainedTakeOwnerId, setRetainedTakeOwnerId] = useState<string | null>(null);
  const [completedTakeHidden, setCompletedTakeHidden] = useState(false);
  const [retainedTakeHydrating, setRetainedTakeHydrating] = useState(true);
  const [requiresNewDropAfterDevLogin, setRequiresNewDropAfterDevLogin] = useState(false);
  const [challengeShareLink, setChallengeShareLink] = useState<ChallengeShareLinkRecord | null>(null);
  const [ownerChallenge, setOwnerChallenge] = useState<OwnerChallenge | null>(null);
  const [challengeLinkReadyForClientAttempt, setChallengeLinkReadyForClientAttempt] = useState<string | null>(null);
  const [challengeLinkActionInFlight, setChallengeLinkActionInFlight] = useState(false);
  const [challengePreparation, setChallengePreparation] = useState<ChallengePreparationState>(() => (
    challengeConfirmed === '1' && challenge
      ? { stage: 'root_transition_started', status: 'preparing' }
      : { status: 'idle' }
  ));
  const challengeHandledRef = useRef<string | null>(null);
  const challengeResolvingRef = useRef<string | null>(null);
  const challengePreparationGenerationRef = useRef(0);
  const challengeAcceptanceTelemetryRef = useRef<string | null>(null);
  const billingOwnerIdRef = useRef<string | null>(null);
  const playCompletionBell = useCompletionBell();
  const stopInFlight = useRef(false);
  const completionInFlight = useRef(false);
  const cleanupInFlight = useRef(false);
  const startInFlight = useRef(false);
  const authIntentGenerationRef = useRef(0);
  const authResumeInFlightRef = useRef(false);
  const authQuickReadHandoffRef = useRef<AuthQuickReadHandoff | null>(null);
  const authQuickReadDismissInFlightRef = useRef(false);
  const quickReadHandoffStartedRef = useRef(false);
  const recoveryStartInFlight = useRef(false);
  const operationGeneration = useRef(0);
  const countdownTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const takeIdentityLifecycleRef = useRef<TakeIdentityLifecycle>(createPendingTakeIdentity(takeIdentity));
  const takeTwoBaselineDropRef = useRef<SavedDrop | null>(null);
  const currentAuthOwnerRef = useRef<string | null>(null);
  const authEventSeenRef = useRef(false);
  const retainedTakeHydratorRef = useRef(createRetainedTakeHydrator(
    (ownerId) => getSavedDrops(ownerId),
    (ownerId, take, hydrating) => {
      setRetainedTakeOwnerId(ownerId);
      setRetainedCompletedTake(take);
      setRetainedTakeHydrating(hydrating);
    },
  ));
  const takeTwoStartInFlight = useRef(false);
  const practiceFixStartInFlight = useRef(false);
  const micFlowCompletionRef = useRef<string | null>(null);
  const micFlowIdentityRef = useRef<MicFlowRecordingIdentity | null>(null);
  const recordingOwnerIdRef = useRef<string | null>(null);
  const micFlowIdentityGenerationRef = useRef(0);
  const pendingMicFlowCompletionRef = useRef<{ input: MicFlowCompletion; identity: MicFlowRecordingIdentity; generation: number } | null>(null);
  const micFlowDecisionInFlight = useRef(false);
  const micFlowSnapshotRequestRef = useRef(0);
  const challengeLinkHydrationRef = useRef(0);
  const micFlowSnapshotCoordinatorRef = useRef(createMicFlowSnapshotCoordinator());
  const discardTransientRecordingRef = useRef(audio.discardTransientRecording);

  const invalidateAuthQuickReadHandoff = useCallback((clearIntent = true) => {
    authIntentGenerationRef.current += 1;
    authQuickReadHandoffRef.current = null;
    authQuickReadDismissInFlightRef.current = false;
    quickReadHandoffStartedRef.current = false;
    setQuickReadAutoStart(false);
    setPostAuthUploadStatus('pending');
    setPostAuthUploadConsent(false);
    if (clearIntent) {
      void clearPendingQuickReadIntent();
    }
  }, []);

  const elapsed = useMemo(
    () => deriveActiveElapsedMs(elapsedMs, startedAtMs, nowMs, selectedDurationSeconds * 1000),
    [elapsedMs, nowMs, selectedDurationSeconds, startedAtMs],
  );
  const remainingMs = Math.max(0, selectedDurationSeconds * 1000 - elapsed);
  const statePhase = phaseForRecordingState(recordingState);
  const hasHiddenCompletedTake = recordingState === 'completed' && completedTakeHidden && Boolean(recordingUri);
  const recoveryPresentation = recoveryPresentationForState({
    hasAuthRecovery: Boolean(recoveryAttempt),
    hasHiddenCompletedTake,
    hasRetainedCompletedTake: Boolean(retainedCompletedTake),
  });
  const firstUsePhase = phase === 'splash' && splashElapsed && ageGateAccepted !== null && welcomeSeen !== null
    ? firstScreenAfterSplash(ageGateAccepted, welcomeSeen)
    : phase;
  const displayedPhase: ExperiencePhase =
    (statePhase === 'completion' && completedTakeHidden ? firstUsePhase : statePhase) ??
    (recordingState === 'interrupted'
      ? 'interrupted'
      : recordingState === 'error'
        ? 'error'
        : firstUsePhase);
  // Codex's own phase derivation decides the dock's mode too — see dockModeForPhase.
  // 'completion' additionally requires a real recordingUri, mirroring the exact
  // guard CompletionView's own render condition already uses, so the floating
  // "Get a Quick Read" bar never appears with no completion screen behind it.
  const dockMode = displayedPhase === 'completion' && !recordingUri ? null : dockModeForPhase(displayedPhase);
  const retainedChallengeMetadata = useMemo(() => {
    const retainedTopic = retainedCompletedTake ? getTopicById(retainedCompletedTake.topicId) : null;
    const category = retainedCompletedTake?.category ?? retainedTopic?.category;
    const promptMatches = retainedCompletedTake && (retainedTopic
      ? retainedTopic.prompt === retainedCompletedTake.prompt
      : Boolean(retainedCompletedTake.category));
    return retainedCompletedTake && category && promptMatches
      ? {
        category,
        durationSeconds: retainedCompletedTake.selectedDurationSeconds,
        prompt: retainedCompletedTake.prompt,
      }
      : null;
  }, [retainedCompletedTake]);
  const challengeShareEligible = isChallengeShareEligible({
    authenticatedUserId,
    category: retainedChallengeMetadata?.category ?? null,
    durationSeconds: retainedChallengeMetadata?.durationSeconds ?? null,
    localUriMatches: Boolean(retainedCompletedTake && recordingUri === retainedCompletedTake.localUri),
    persisted: Boolean(retainedCompletedTake),
    prompt: retainedChallengeMetadata?.prompt ?? null,
    recordingCompleted: recordingState === 'completed',
    recordingUri,
    savedDropOwnerId: retainedCompletedTake?.ownerId ?? null,
  });
  const retainedSavedDropEligible = isChallengeShareEligible({
    authenticatedUserId,
    category: retainedChallengeMetadata?.category ?? null,
    durationSeconds: retainedChallengeMetadata?.durationSeconds ?? null,
    localUriMatches: Boolean(retainedCompletedTake),
    persisted: Boolean(retainedCompletedTake),
    prompt: retainedChallengeMetadata?.prompt ?? null,
    recordingCompleted: true,
    recordingUri: retainedCompletedTake?.localUri ?? null,
    savedDropOwnerId: retainedCompletedTake?.ownerId ?? null,
  });
  const challengeLinkReady = Boolean(
    authenticatedUserId &&
    retainedCompletedTake &&
    retainedCompletedTake.ownerId === authenticatedUserId &&
    challengeLinkReadyForClientAttempt === retainedCompletedTake.clientAttemptId,
  );
  const challengeLinkHydrating = Boolean(authenticatedUserId && retainedCompletedTake && retainedCompletedTake.ownerId === authenticatedUserId) && !challengeLinkReady;
  const activeChallengeShareLink = challengeLinkReady ? challengeShareLink : null;
  const activeOwnerChallenge = challengeLinkReady ? ownerChallenge : null;
  const quickReadOwnsSettings = isQuickReadVisible;
  const settingsHidden = quickReadOwnsSettings || isAuthFlowVisible || isSettingsVisible || micFlowSavePromptVisible || isSkillPacksStoreVisible || isPlusPaywallVisible;
  const showSideFlow = false;

  const currentAttempt = useMemo<UnclaimedAttempt | null>(() => {
    if (recordingState !== 'completed' || completedAtMs === null) {
      return null;
    }
    return {
      audioRetained: false,
      clientAttemptId: takeIdentity.clientAttemptId,
      completedAt: new Date(completedAtMs).toISOString(),
      completedDurationSeconds: Math.round(elapsedMs / 1000),
      selectedDurationSeconds,
      topicId: topic.id,
    };
  }, [completedAtMs, elapsedMs, recordingState, selectedDurationSeconds, takeIdentity.clientAttemptId, topic.id]);

  // Real metering levels heard while this take recorded, kept only on this
  // device and only in memory, to draw the post-record player's waveform.
  const takeLevelsRef = useRef<number[]>([]);
  const [takeWaveform, setTakeWaveform] = useState<{ bars: number[]; takeId: string } | null>(null);
  useEffect(() => {
    if (recordingState === 'countdown') {
      takeLevelsRef.current = [];
    } else if (recordingState === 'recording' && audio.displayMetering !== null) {
      takeLevelsRef.current.push(normalizeMeteringLevel(audio.displayMetering) ?? 0);
    }
  }, [audio.displayMetering, recordingState]);
  useEffect(() => {
    if (recordingState !== 'completed') {
      return;
    }
    const bars = downsampleLevels(takeLevelsRef.current);
    takeLevelsRef.current = [];
    if (bars.length > 0) {
      setTakeWaveform({ bars, takeId: takeIdentity.clientAttemptId });
    }
  }, [recordingState, takeIdentity.clientAttemptId]);
  const validateAuthQuickReadHandoff = useCallback(async (handoff: AuthQuickReadHandoff) => {
    const [intent, session] = await Promise.all([getPendingQuickReadIntent(), getSession()]);
    if (
      authQuickReadHandoffRef.current !== handoff ||
      handoff.generation !== authIntentGenerationRef.current ||
      takeIdentityLifecycleRef.current.identity.clientAttemptId !== handoff.clientAttemptId ||
      currentAttempt?.clientAttemptId !== handoff.clientAttemptId ||
      recordingUri !== handoff.audioUri ||
      useRecordingStore.getState().state !== 'completed' ||
      session?.user?.id !== handoff.ownerId ||
      handoff.idempotencyKey !== takeIdentityLifecycleRef.current.identity.quickReadIdempotencyKey
    ) {
      return false;
    }
    return canResumeQuickReadAfterAuth({
      intent,
      currentIdentity: takeIdentityLifecycleRef.current.identity,
      currentAttemptId: currentAttempt?.clientAttemptId ?? null,
      recordingCompleted: true,
      localAudioUri: recordingUri,
      claimedAttemptId: handoff.serverAttemptId,
      claimedOwnerId: handoff.ownerId,
      sessionOwnerId: session.user.id,
      authPath: handoff.authPath,
    });
  }, [currentAttempt, recordingUri]);

  useEffect(() => {
    let cancelled = false;
    void hasAcceptedAgeGate().then((accepted) => {
      if (!cancelled) {
        setAgeGateAccepted(accepted);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void hasSeenWelcome().then((seen) => {
      if (!cancelled) {
        setWelcomeSeen(seen);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const requestId = ++challengeLinkHydrationRef.current;
    let cancelled = false;
    if (!authenticatedUserId || !retainedCompletedTake || retainedCompletedTake.ownerId !== authenticatedUserId) {
      return () => {
        cancelled = true;
      };
    }

    void (async () => {
      try {
        if (retainedCompletedTake.clientAttemptId !== takeIdentity.clientAttemptId) {
          return;
        }
        const attemptId = getServerAttemptIdForTake(serverAttemptBinding, retainedCompletedTake.clientAttemptId)
          ?? await getOwnedAttemptId(retainedCompletedTake.clientAttemptId);
        if (cancelled || requestId !== challengeLinkHydrationRef.current || retainedCompletedTake.clientAttemptId !== takeIdentity.clientAttemptId) {
          return;
        }
        if (!attemptId) {
          setChallengeLinkReadyForClientAttempt(retainedCompletedTake.clientAttemptId);
          return;
        }
        if (!getServerAttemptIdForTake(serverAttemptBinding, retainedCompletedTake.clientAttemptId)) {
          setServerAttemptBinding({ clientAttemptId: retainedCompletedTake.clientAttemptId, serverAttemptId: attemptId });
        }
        const storedLink = await getChallengeShareLink(authenticatedUserId, attemptId);
        const activeChallenge = storedLink ? null : await findActiveChallengeForAttempt(attemptId);
        if (cancelled || requestId !== challengeLinkHydrationRef.current) {
          return;
        }
        setChallengeShareLink(storedLink);
        setOwnerChallenge(activeChallenge);
        setChallengeLinkReadyForClientAttempt(retainedCompletedTake.clientAttemptId);
      } catch (error) {
        if (!cancelled && requestId === challengeLinkHydrationRef.current) {
          setActionError(error instanceof Error ? error.message : 'The existing challenge could not be verified.');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authenticatedUserId, retainedCompletedTake, serverAttemptBinding, takeIdentity.clientAttemptId]);

  useEffect(() => {
    let cancelled = false;
    void getSession().then((session) => {
      if (!cancelled) {
        setAuthenticatedUserId(session?.user && !session.user.is_anonymous ? session.user.id : null);
      }
    }).catch(() => {
      if (!cancelled) {
        setAuthenticatedUserId(null);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setSplashElapsed(true), reducedMotion ? 0 : SPLASH_DURATION_MS);
    return () => clearTimeout(timer);
  }, [reducedMotion]);

  const refreshRecoveryAttempt = useCallback(async () => {
    setRecoveryAttempt(await getUnclaimedAttempt());
  }, []);

  const refreshMicFlowSnapshot = useCallback(async (options?: { force?: boolean; ownerId?: string | null }) => {
    const requestId = ++micFlowSnapshotRequestRef.current;
    setMicFlowSnapshotLoading(true);
    const ownerId = options && Object.prototype.hasOwnProperty.call(options, 'ownerId')
      ? options.ownerId ?? null
      : await getMicFlowOwnerId();
    if (!ownerId) {
      micFlowSnapshotCoordinatorRef.current.invalidate();
      if (requestId === micFlowSnapshotRequestRef.current) {
        setMicFlowSnapshot(null);
        setMicFlowSnapshotLoading(false);
      }
      return;
    }
    const snapshot = await micFlowSnapshotCoordinatorRef.current.refresh(ownerId, { force: options?.force });
    if (requestId !== micFlowSnapshotRequestRef.current) {
      return;
    }
    setMicFlowSnapshot(snapshot);
    setMicFlowSnapshotLoading(false);
  }, []);

  const ignoreSolariComplete = useCallback(() => undefined, []);

  const handleMicFlowAuthTransition = useCallback((session: Awaited<ReturnType<typeof getSession>>) => {
    const nextOwnerId = session?.user?.id ?? null;
    const stagedHandoff = authQuickReadHandoffRef.current;
    if (stagedHandoff && stagedHandoff.ownerId !== nextOwnerId) {
      invalidateAuthQuickReadHandoff(false);
    }
    authEventSeenRef.current = true;
    currentAuthOwnerRef.current = session?.user && !session.user.is_anonymous ? session.user.id : null;
    if (retainedTakeHydratorRef.current.ownerId !== nextOwnerId || !retainedTakeHydratorRef.current.initialized) {
      retainedTakeHydratorRef.current.transition(nextOwnerId);
      takeTwoBaselineDropRef.current = null;
    }
    const captured = micFlowIdentityRef.current;
    micFlowIdentityGenerationRef.current += 1;
    micFlowIdentityRef.current = null;
    if (recordingOwnerIdRef.current && recordingOwnerIdRef.current !== nextOwnerId) {
      recordingOwnerIdRef.current = null;
    }
    pendingMicFlowCompletionRef.current = null;
    micFlowSnapshotCoordinatorRef.current.transition(nextOwnerId);
    micFlowSnapshotRequestRef.current += 1;
    setMicFlowSnapshot(null);
    setMicFlowSnapshotLoading(Boolean(nextOwnerId));
    if (captured && captured.userId !== nextOwnerId) {
      setMicFlowStatus('unprotected');
    }
  }, [invalidateAuthQuickReadHandoff]);

  useEffect(() => {
    void getUnclaimedAttempt().then(setRecoveryAttempt);
  }, [refreshRecoveryAttempt]);

  useEffect(() => {
    let cancelled = false;
    const hydrator = retainedTakeHydratorRef.current;
    void getMicFlowOwnerId().then((ownerId) => {
      if (!cancelled && !authEventSeenRef.current) hydrator.transition(ownerId);
    }).catch(() => {
      if (!cancelled && !authEventSeenRef.current) hydrator.transition(null);
    });
    return () => {
      cancelled = true;
      hydrator.invalidate();
    };
  }, []);

  useEffect(() => {
    void Promise.all([getPlusDisplayEligibility(), getOwnedSkillPackIds()]).then(([plus, packs]) => {
      setPlusEnabled(plus);
      setOwnedPackIds(packs);
    });
  }, []);

  useEffect(() => {
    void trackEvent('app_opened');
  }, []);

  useEffect(() => {
    void trackEvent('prompt_viewed', { dedupeKey: `prompt:${topic.id}` });
  }, [topic.id]);

  useEffect(() => {
    return bindRevenueCatSession();
  }, []);

  useEffect(() => {
    discardTransientRecordingRef.current = audio.discardTransientRecording;
  }, [audio.discardTransientRecording]);

  useEffect(() => {
    const refreshTimer = setTimeout(() => void refreshMicFlowSnapshot(), 0);
    return () => clearTimeout(refreshTimer);
  }, [refreshMicFlowSnapshot]);

  useEffect(() => {
    return () => {
      micFlowIdentityGenerationRef.current += 1;
      micFlowIdentityRef.current = null;
      recordingOwnerIdRef.current = null;
      pendingMicFlowCompletionRef.current = null;
      micFlowSnapshotRequestRef.current += 1;
    };
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      return;
    }
    let billingRefresh: ReturnType<typeof setTimeout> | null = null;
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      handleMicFlowAuthTransition(session);
      const nextOwnerId = session?.user && !session.user.is_anonymous ? session.user.id : null;
      setAuthenticatedUserId(nextOwnerId);
      if (billingOwnerIdRef.current !== nextOwnerId) {
        billingOwnerIdRef.current = nextOwnerId;
        setOwnedPackIds([]);
        setActivePackId(null);
        setActivePackContent(null);
      }
      if (billingRefresh) clearTimeout(billingRefresh);
      billingRefresh = setTimeout(() => {
        void Promise.all([getPlusDisplayEligibility(), getOwnedSkillPackIds()]).then(([plus, packs]) => {
          setPlusEnabled(plus);
          setOwnedPackIds(packs);
        });
      }, 0);
      if (session?.user) {
        void refreshMicFlowSnapshot({ ownerId: session.user.id });
      } else {
        setMicFlowSnapshotLoading(false);
      }
    });
    return () => {
      if (billingRefresh) clearTimeout(billingRefresh);
      data.subscription.unsubscribe();
    };
  }, [handleMicFlowAuthTransition, refreshMicFlowSnapshot]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState !== 'active' && authQuickReadHandoffRef.current && !quickReadHandoffStartedRef.current) {
        invalidateAuthQuickReadHandoff(false);
        setIsAuthFlowVisible(false);
      }
      if (nextState === 'active') {
        void refreshMicFlowSnapshot();
      }
    });
    return () => subscription.remove();
  }, [invalidateAuthQuickReadHandoff, refreshMicFlowSnapshot]);

  const submitMicFlowCompletion = useCallback(async (useSave: boolean | null) => {
    const pending = pendingMicFlowCompletionRef.current;
    if (!pending || micFlowDecisionInFlight.current) {
      return;
    }
    micFlowDecisionInFlight.current = true;
    setMicFlowStatus('pending');
    try {
      const result = await recordMicFlowCompletion({ ...pending.input, useSave }, pending.identity);
      if (
        pending.generation !== micFlowIdentityGenerationRef.current ||
        takeIdentityLifecycleRef.current.identity.clientAttemptId !== pending.input.completionId ||
        micFlowIdentityRef.current?.userId !== pending.identity.userId
      ) {
        return;
      }
      if (result.status === 'save_decision_required') {
        setMicFlowStatus('save_decision_required');
        setMicFlowSavePromptVisible(true);
      } else if (result.status === 'credited' || result.status === 'already_credited' || result.status === 'same_day') {
        setMicFlowStatus('protected');
        setMicFlowSavePromptVisible(false);
        void refreshMicFlowSnapshot({ force: true, ownerId: pending.identity.userId });
      } else if (result.status === 'unavailable' && (result.reason === 'not_configured' || result.reason === 'unowned' || result.reason === 'stale_identity')) {
        setMicFlowStatus('unprotected');
        setMicFlowSavePromptVisible(false);
      } else if (result.status === 'unavailable' && useSave !== null) {
        setMicFlowStatus('save_decision_required');
        setMicFlowSavePromptVisible(true);
      } else {
        setMicFlowStatus('idle');
      }
    } catch {
      setMicFlowStatus('unprotected');
      setMicFlowSavePromptVisible(false);
    } finally {
      micFlowDecisionInFlight.current = false;
    }
  }, [refreshMicFlowSnapshot]);

  const exposeVerifiedCompletion = useCallback((attempt: UnclaimedAttempt) => {
    if (micFlowCompletionRef.current === attempt.clientAttemptId) {
      return;
    }
    micFlowCompletionRef.current = attempt.clientAttemptId;
    const identity = micFlowIdentityRef.current;
    if (!identity) {
      setMicFlowStatus('unprotected');
      return;
    }
    const input: MicFlowCompletion = {
      completionId: attempt.clientAttemptId,
      mode: challengeAttempt ? 'challenge_response' : 'cold_take',
      topicId: attempt.topicId,
      selectedDurationSeconds: attempt.selectedDurationSeconds,
      completedDurationSeconds: attempt.completedDurationSeconds,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    };
    const generation = micFlowIdentityGenerationRef.current;
    pendingMicFlowCompletionRef.current = { input, identity, generation };
    void submitMicFlowCompletion(null);
  }, [challengeAttempt, submitMicFlowCompletion]);

  const persistFinalizedAttempt = useCallback(async (completedAtMsForAttempt: number, activeElapsedMs: number) => {
    const attempt: UnclaimedAttempt = {
      audioRetained: false,
      clientAttemptId: takeIdentityLifecycleRef.current.identity.clientAttemptId,
      completedAt: new Date(completedAtMsForAttempt).toISOString(),
      completedDurationSeconds: Math.round(activeElapsedMs / 1000),
      selectedDurationSeconds,
      topicId: topic.id,
    };
    const savedAttempt = await saveAndVerifyUnclaimedAttempt(attempt);
    setRecoveryAttempt(savedAttempt);
    return savedAttempt;
  }, [selectedDurationSeconds, topic.id]);

  const persistLocalCompletedTake = useCallback(async (
    uri: string,
    completedAtMsForAttempt: number,
    activeElapsedMs: number,
  ) => {
    const ownerId = recordingOwnerIdRef.current ?? micFlowIdentityRef.current?.userId ?? await getMicFlowOwnerId();
    if (!ownerId) {
      setRetainedCompletedTake(null);
      throw new Error('A local owner is required before this recording can be saved.');
    }
    const retainedTake: SavedDrop = {
      version: LOCAL_COMPLETED_TAKE_VERSION,
      savedDropId: takeIdentityLifecycleRef.current.identity.clientAttemptId,
      clientAttemptId: takeIdentityLifecycleRef.current.identity.clientAttemptId,
      completedAt: new Date(completedAtMsForAttempt).toISOString(),
      completedDurationSeconds: Math.round(activeElapsedMs / 1000),
      localUri: uri,
      ownerId,
      prompt: topic.prompt,
      category: topic.category,
      quickReadIdempotencyKey: takeIdentityLifecycleRef.current.identity.quickReadIdempotencyKey,
      selectedDurationSeconds,
      topicId: topic.id,
    };
    const linkedTake = takeTwoBaselineRunId
      ? takeTwoBaselineDropRef.current && linkTakeTwoSavedDrop(takeTwoBaselineDropRef.current, retainedTake)
      : retainedTake;
    if (!linkedTake) throw new Error('The saved first take no longer matches this Take Two. Your recording remains available.');
    try {
      const verifiedTake = await saveAndVerifySavedDrop(linkedTake, { plus: await getPlusDisplayEligibility() });
      setRetainedCompletedTake(verifiedTake);
      void refreshOwnerTakes();
      return verifiedTake;
    } catch (error) {
      if (error instanceof SavedDropLimitError) {
        await trackEvent('saved_drop_limit_reached', { dedupeKey: `saved-limit:${linkedTake.ownerId}:${new Date().toISOString().slice(0, 10)}` });
        setActionError('You already have three Saved Drops, the Free plan limit. Upgrade to Plus to keep this one, or discard it and choose another prompt.');
      }
      throw error;
    }
  }, [refreshOwnerTakes, selectedDurationSeconds, takeTwoBaselineRunId, topic.category, topic.id, topic.prompt]);

  const beginNewTake = useCallback((comparisonBaselineRunId: string | null = null, nextTakeIdentity = createTakeIdentity()) => {
    invalidateAuthQuickReadHandoff();
    setPracticeFixCue(null);
    micFlowIdentityGenerationRef.current += 1;
    micFlowIdentityRef.current = null;
    pendingMicFlowCompletionRef.current = null;
    micFlowCompletionRef.current = null;
    recordingOwnerIdRef.current = null;
    takeIdentityLifecycleRef.current = createPendingTakeIdentity(nextTakeIdentity);
    setTakeIdentity(nextTakeIdentity);
    setChallengeAttempt(false);
    setServerAttemptBinding(null);
    setTakeTwoBaselineRunId(comparisonBaselineRunId);
    if (!comparisonBaselineRunId) takeTwoBaselineDropRef.current = null;
    setIsQuickReadVisible(false);
    setMicFlowStatus('idle');
    setMicFlowSavePromptVisible(false);
  }, [invalidateAuthQuickReadHandoff]);

  const reportChallengeTransitionStage = useCallback((stage: ChallengeTransitionStage) => {
    if (__DEV__) {
      console.info(`[DropMic] challenge transition: ${stage}`);
    }
  }, []);

  const prepareChallenge = useCallback(async (token: string, recordAcceptance: boolean) => {
    if (!shouldStartChallengePreparation(token, challengeHandledRef.current, challengeResolvingRef.current)) {
      return;
    }
    const generation = challengePreparationGenerationRef.current + 1;
    challengePreparationGenerationRef.current = generation;
    challengeResolvingRef.current = token;
    setChallengePreparation({ stage: 'challenge_resolution_started', status: 'preparing' });
    reportChallengeTransitionStage('challenge_resolution_started');
    try {
      const resolved = await resolveChallenge(token);
      if (challengePreparationGenerationRef.current !== generation) {
        return;
      }
      reportChallengeTransitionStage('challenge_resolution_succeeded');
      if (recordAcceptance) {
        const confirmed = await confirmPendingChallenge(token);
        if (!confirmed) {
          await savePendingChallenge({ source: 'micdrop', token }, 'confirmed');
        }
        reportChallengeTransitionStage('pending_state_saved');
      }
      if (challengePreparationGenerationRef.current !== generation) {
        return;
      }
      challengeHandledRef.current = token;
      challengeResolvingRef.current = null;
      const restoredSession = await getChallengeAttemptSession(token);
      const nextIdentity = restoredSession?.identity ?? createTakeIdentity();
      beginNewTake(null, nextIdentity);
      setActiveChallengeToken(token);
      setChallengeAttempt(true);
      const nextTopic = {
        category: restoredSession?.category ?? resolved.category ?? 'Challenge',
        id: 'challenge',
        prompt: restoredSession?.prompt ?? resolved.prompt,
      };
      setActivePackId(null);
      setActivePackContent(null);
      setTopic(nextTopic);
      const nextDuration = restoredSession?.durationSeconds ?? resolved.durationSeconds;
      dispatch({ type: 'SELECT_DURATION', duration: nextDuration });
      await saveChallengeAttemptSession({
        acceptanceRecorded: restoredSession?.acceptanceRecorded ?? false,
        category: nextTopic.category,
        durationSeconds: nextDuration,
        identity: nextIdentity,
        prompt: nextTopic.prompt,
        token,
      });
      setPhase('topic_reveal');
      setChallengePreparation({ status: 'ready' });
    } catch (reason) {
      if (challengePreparationGenerationRef.current !== generation) {
        return;
      }
      challengeResolvingRef.current = null;
      setChallengePreparation({ message: challengePreparationError(reason), stage: 'transition_failed', status: 'error' });
      reportChallengeTransitionStage('transition_failed');
    }
  }, [beginNewTake, dispatch, reportChallengeTransitionStage]);

  useEffect(() => {
    if (challengeConfirmed !== '1' || !challenge || !splashElapsed || ageGateAccepted === null) {
      return;
    }
    void Promise.resolve().then(() => prepareChallenge(challenge, true));
  }, [ageGateAccepted, challenge, challengeConfirmed, prepareChallenge, splashElapsed]);

  useEffect(() => {
    if (challenge || !splashElapsed || ageGateAccepted === null) {
      return;
    }
    let cancelled = false;
    void getPendingChallenge().then((pending) => {
      if (!cancelled && pending?.state === 'confirmed') {
        void prepareChallenge(pending.token, false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [ageGateAccepted, challenge, prepareChallenge, splashElapsed]);

  useEffect(() => {
    const transitionToken = challenge ?? activeChallengeToken;
    if (!transitionToken || !isChallengeDestinationCommitted(challengePreparation, displayedPhase)) {
      return;
    }
    if (challengeAcceptanceTelemetryRef.current === transitionToken) {
      return;
    }
    challengeAcceptanceTelemetryRef.current = transitionToken;
    void trackEvent('challenge_link_opened');
    void (async () => {
      const session = await getChallengeAttemptSession(transitionToken);
      if (!shouldRecordChallengeAcceptance(challengeConfirmed === '1', session?.acceptanceRecorded ?? false)) {
        return;
      }
      const marked = session ? await markChallengeAcceptanceRecorded(transitionToken) : true;
      if (marked) {
        void trackEvent('challenge_accepted');
      }
    })();
    reportChallengeTransitionStage('destination_committed');
  }, [activeChallengeToken, challenge, challengeConfirmed, challengePreparation, displayedPhase, reportChallengeTransitionStage]);

  const dismissChallengePreparation = useCallback(() => {
    challengePreparationGenerationRef.current += 1;
    challengeResolvingRef.current = null;
    void clearPendingChallenge();
    void clearChallengeAttemptSession();
    setChallengePreparation({ status: 'idle' });
    router.replace('/');
  }, [router]);

  const showRetainedCompletedTake = useCallback((take: LocalCompletedTake) => {
    const catalogTopic = getTopicById(take.topicId);
    setTopic(catalogTopic && catalogTopic.prompt === take.prompt
      ? catalogTopic
      : { category: take.category ?? 'Recovered', id: take.topicId, prompt: take.prompt });
    const restoredIdentity = {
      clientAttemptId: take.clientAttemptId,
      quickReadIdempotencyKey: take.quickReadIdempotencyKey,
    };
    takeIdentityLifecycleRef.current = createConsumedTakeIdentity(restoredIdentity);
    setTakeIdentity(restoredIdentity);
    setServerAttemptBinding(null);
    setTakeTwoBaselineRunId(null);
    setPracticeFixCue(null);
    setIsQuickReadVisible(false);
    micFlowCompletionRef.current = take.clientAttemptId;
    recordingOwnerIdRef.current = take.ownerId;
    audio.retainFinalizedRecording(take.localUri);
    dispatch({
      type: 'RESTORE_COMPLETED',
      completedAtMs: Date.parse(take.completedAt),
      elapsedMs: take.completedDurationSeconds * 1000,
      selectedDurationSeconds: take.selectedDurationSeconds,
      uri: take.localUri,
    });
    setCompletedTakeHidden(false);
  }, [audio, dispatch]);

  const resumeRecoveredQuickRead = useCallback(async () => {
    if (recoveryStartInFlight.current) {
      return;
    }
    recoveryStartInFlight.current = true;
    setRecoveryStarting(true);
    try {
      const [attempt, intent] = await Promise.all([getUnclaimedAttempt(), getPendingQuickReadIntent()]);
      if (!attempt) {
        setPostAuthUploadConsent(false);
        setActionError('This saved Drop is no longer waiting for account setup. Choose Upload again from a completed Drop.');
        return;
      }
      setRecoveryAttempt(attempt);
      let recoverableTake: SavedDrop | null = null;
      if (intent?.preAuthOwnerId) {
        const drops = await getSavedDrops(intent.preAuthOwnerId);
        recoverableTake = findRecoverableQuickReadTake({ attempt, intent, drops });
      }
      authIntentGenerationRef.current += 1;
      if (recoverableTake) {
        showRetainedCompletedTake(recoverableTake);
        setPostAuthUploadConsent(true);
      } else {
        setPostAuthUploadConsent(false);
        setActionError(intent
          ? 'The saved Quick Read approval could not be verified. Sign in to keep this Drop, then choose Upload again.'
          : 'The earlier Quick Read approval expired. Sign in to keep this Drop, then choose Upload again.');
      }
      setAuthFlowMode('conversion');
      setIsSettingsVisible(false);
      setIsAuthFlowVisible(true);
    } catch {
      setPostAuthUploadConsent(false);
      setActionError('The saved Drop could not be verified. Sign in to keep it, then choose Upload again.');
      setAuthFlowMode('conversion');
      setIsSettingsVisible(false);
      setIsAuthFlowVisible(true);
    } finally {
      recoveryStartInFlight.current = false;
      setRecoveryStarting(false);
    }
  }, [showRetainedCompletedTake]);

  const clearCountdown = useCallback(() => {
    if (countdownTimer.current) {
      clearTimeout(countdownTimer.current);
      countdownTimer.current = null;
    }
    setCountdownStartedAtMs(null);
  }, []);

  const stopRecording = useCallback(async () => {
    if (stopInFlight.current || !isRecordingState(recordingState)) {
      return;
    }

    stopInFlight.current = true;
    dispatch({ type: 'STOP_REQUESTED' });
    try {
      await audio.pause();
    } catch (pauseError) {
      dispatch({
        type: 'FAILURE',
        message: pauseError instanceof Error ? pauseError.message : 'Unable to pause recording.',
      });
    } finally {
      stopInFlight.current = false;
    }
  }, [audio, dispatch, recordingState]);

  const resumeRecording = useCallback(async () => {
    if (stopInFlight.current || recordingState !== 'paused') {
      return;
    }
    stopInFlight.current = true;
    dispatch({ type: 'RESUME_REQUESTED' });
    try {
      await audio.resume();
    } catch (resumeError) {
      dispatch({
        type: 'FAILURE',
        message: resumeError instanceof Error ? resumeError.message : 'Unable to resume recording.',
      });
    } finally {
      stopInFlight.current = false;
    }
  }, [audio, dispatch, recordingState]);

  const completeRecording = useCallback(async () => {
    const currentState = useRecordingStore.getState();
    if (
      completionInFlight.current ||
      (currentState.state !== 'recording' && currentState.state !== 'paused' && currentState.state !== 'completing')
    ) {
      return;
    }

    const operationId = ++operationGeneration.current;
    completionInFlight.current = true;
    if (currentState.state !== 'completing') {
      dispatch({ type: 'COMPLETE_REQUESTED' });
    }
    try {
      const activeElapsedMs = useRecordingStore.getState().elapsedMs;
      const uri = useRecordingStore.getState().recordingUri ?? await audio.finalize();
      if (operationId !== operationGeneration.current || useRecordingStore.getState().state !== 'completing') {
        return;
      }
      if (uri) {
        dispatch({ type: 'FINALIZED', uri });
        const completedAtMsForAttempt = Date.now();
        await persistLocalCompletedTake(uri, completedAtMsForAttempt, activeElapsedMs);
        const savedAttempt = await persistFinalizedAttempt(completedAtMsForAttempt, activeElapsedMs);
        if (challengeAttempt) {
          if (!activeChallengeToken) {
            throw new Error('The challenge response could not be identified safely.');
          }
          await claimChallengeAttempt(savedAttempt, activeChallengeToken);
        }
        if (operationId !== operationGeneration.current || useRecordingStore.getState().state !== 'completing') {
          return;
        }
        audio.retainFinalizedRecording(uri);
        setCompletedTakeHidden(false);
        dispatch({ type: 'PERSISTENCE_CONFIRMED', completedAtMs: completedAtMsForAttempt });
        playCompletionBell(savedAttempt.clientAttemptId);
        exposeVerifiedCompletion(savedAttempt);
        void trackEvent('recording_completed', { dedupeKey: `recording-completed:${savedAttempt.clientAttemptId}` });
        if (challengeAttempt) {
          void trackEvent('challenge_recording_completed', { dedupeKey: `challenge-recording-completed:${savedAttempt.clientAttemptId}` });
          void clearPendingChallenge();
          void clearChallengeAttemptSession();
          setActiveChallengeToken(null);
          setChallengeAttempt(false);
        }
      } else {
        dispatch({ type: 'FAILURE', message: 'The recording did not produce a local file.' });
      }
    } catch (completionError) {
      const message = completionError instanceof Error ? completionError.message : 'Unable to complete recording.';
      if (useRecordingStore.getState().recordingUri) {
        dispatch({ type: 'PERSISTENCE_FAILED', message });
      } else {
        dispatch({ type: 'FAILURE', message });
      }
    } finally {
      completionInFlight.current = false;
    }
  }, [activeChallengeToken, audio, challengeAttempt, dispatch, exposeVerifiedCompletion, persistFinalizedAttempt, persistLocalCompletedTake, playCompletionBell]);

  const cancelActiveRecording = useCallback(async () => {
    const currentState = useRecordingStore.getState();
    if (cleanupInFlight.current || (currentState.state !== 'paused' && currentState.state !== 'cancelling')) {
      return;
    }

    const operationId = ++operationGeneration.current;
    cleanupInFlight.current = true;
    dispatch({ type: 'CANCEL_CONFIRMED' });
    try {
      await audio.discardTransientRecording();
      if (operationId !== operationGeneration.current || useRecordingStore.getState().state !== 'cancelling') {
        return;
      }
      dispatch({ type: 'CLEANUP_SUCCEEDED' });
      if (challengeAttempt) {
        void clearPendingChallenge();
        void clearChallengeAttemptSession();
        setActiveChallengeToken(null);
        setChallengeAttempt(false);
      }
      beginNewTake(takeTwoBaselineRunId);
      setPhase('duration_selection');
      setActionError(null);
    } catch (cleanupError) {
      dispatch({
        type: 'CLEANUP_FAILED',
        message: cleanupError instanceof Error ? cleanupError.message : 'Unable to delete the temporary recording.',
      });
    } finally {
      cleanupInFlight.current = false;
    }
  }, [audio, beginNewTake, challengeAttempt, dispatch, takeTwoBaselineRunId]);

  const deleteRetainedCompletedTake = useCallback(async (uri: string | null = recordingUri) => {
    if (uri) {
      await audio.deleteRecording(uri);
    } else if (retainedCompletedTake?.localUri) {
      await audio.deleteRecording(retainedCompletedTake.localUri);
    }
    const ownerId = retainedCompletedTake?.ownerId ?? recordingOwnerIdRef.current;
    if (ownerId) {
      await deleteSavedDrop(retainedCompletedTake?.savedDropId ?? takeIdentityLifecycleRef.current.identity.clientAttemptId, ownerId);
    }
    await clearLocalCompletedTake();
    await clearUnclaimedAttempt();
    setRecoveryAttempt(null);
    setRetainedCompletedTake(null);
    setCompletedTakeHidden(false);
  }, [audio, recordingUri, retainedCompletedTake]);

  const closeCompletedTake = useCallback(async () => {
    try {
      await audio.stopPlayback();
      // Same reasoning as Welcome/Age Gate's own triggerTransition calls:
      // flipping these synchronously would swap the screen away one render
      // early, bypassing the tile curtain — defer them to its midpoint.
      // `DELETE_RECORDING` belongs in this same deferred group: it resets
      // `recordingState` away from 'completed', which `displayedPhase`
      // derives from directly — dispatching it here, before the transition,
      // let the completion screen swap away uncurtained for one render
      // before the curtain itself then played and settled back to the same
      // destination, reading as a visible double switch.
      triggerTransition(() => {
        if (useRecordingStore.getState().state === 'completed') {
          dispatch({ type: 'DELETE_RECORDING' });
        }
        setCompletedTakeHidden(true);
        setPhase('topic_reveal');
        setActionError(null);
      });
    } catch (playbackCleanupError) {
      setActionError(
        playbackCleanupError instanceof Error
          ? playbackCleanupError.message
          : 'Unable to stop saved take playback. Your saved take is still available.',
      );
    }
  }, [audio, dispatch, triggerTransition]);

  const retrySaveFinalizedAttempt = useCallback(async () => {
    const state = useRecordingStore.getState();
    if (completionInFlight.current || state.failureKind !== 'persistence' || !state.recordingUri) {
      return;
    }
    const operationId = ++operationGeneration.current;
    completionInFlight.current = true;
    dispatch({ type: 'RETRY_SAVE' });
    try {
      const completedAtMsForAttempt = Date.now();
      await persistLocalCompletedTake(state.recordingUri, completedAtMsForAttempt, state.elapsedMs);
      const savedAttempt = await persistFinalizedAttempt(completedAtMsForAttempt, state.elapsedMs);
      if (challengeAttempt) {
        if (!activeChallengeToken) {
          throw new Error('The challenge response could not be identified safely.');
        }
        await claimChallengeAttempt(savedAttempt, activeChallengeToken);
      }
      if (operationId !== operationGeneration.current || useRecordingStore.getState().state !== 'completing') {
        return;
      }
      audio.retainFinalizedRecording(state.recordingUri);
      setCompletedTakeHidden(false);
      dispatch({ type: 'PERSISTENCE_CONFIRMED', completedAtMs: completedAtMsForAttempt });
      playCompletionBell(savedAttempt.clientAttemptId);
      exposeVerifiedCompletion(savedAttempt);
      void trackEvent('recording_completed', { dedupeKey: `recording-completed:${savedAttempt.clientAttemptId}` });
      if (challengeAttempt) {
        void trackEvent('challenge_recording_completed', { dedupeKey: `challenge-recording-completed:${savedAttempt.clientAttemptId}` });
        void clearPendingChallenge();
        void clearChallengeAttemptSession();
        setActiveChallengeToken(null);
        setChallengeAttempt(false);
      }
      setActionError(null);
    } catch (saveError) {
      dispatch({
        type: 'PERSISTENCE_FAILED',
        message: saveError instanceof Error ? saveError.message : 'Unable to save the completed recording.',
      });
    } finally {
      completionInFlight.current = false;
    }
  }, [activeChallengeToken, audio, challengeAttempt, dispatch, exposeVerifiedCompletion, persistFinalizedAttempt, persistLocalCompletedTake, playCompletionBell]);

  const retryCleanupRecording = useCallback(async () => {
    const state = useRecordingStore.getState();
    if (cleanupInFlight.current || state.failureKind !== 'cleanup') {
      return;
    }
    const operationId = ++operationGeneration.current;
    cleanupInFlight.current = true;
    dispatch({ type: 'RETRY_CLEANUP' });
    try {
      await audio.discardTransientRecording();
      if (operationId !== operationGeneration.current || useRecordingStore.getState().state !== 'cancelling') {
        return;
      }
      dispatch({ type: 'CLEANUP_SUCCEEDED' });
      beginNewTake(takeTwoBaselineRunId);
      setPhase('duration_selection');
      setActionError(null);
    } catch (cleanupError) {
      dispatch({
        type: 'CLEANUP_FAILED',
        message: cleanupError instanceof Error ? cleanupError.message : 'Unable to delete the temporary recording.',
      });
    } finally {
      cleanupInFlight.current = false;
    }
  }, [audio, beginNewTake, dispatch, takeTwoBaselineRunId]);

  const interruptRecording = useCallback((reason = 'The recording was interrupted.') => {
    if (cleanupInFlight.current || !isInterruptibleState(useRecordingStore.getState().state)) {
      return;
    }

    const operationId = ++operationGeneration.current;
    cleanupInFlight.current = true;
    const currentState = useRecordingStore.getState().state;
    if (currentState === 'countdown') {
      clearCountdown();
      dispatch({ type: 'RECORDING_INTERRUPTED', reason });
      void audio.discardTransientRecording()
        .then(() => {
          if (operationId === operationGeneration.current && useRecordingStore.getState().state === 'interrupted') {
            dispatch({ type: 'CLEANUP_SUCCEEDED' });
          }
        })
        .catch((cleanupError) => {
          dispatch({
            type: 'CLEANUP_FAILED',
            message: cleanupError instanceof Error ? cleanupError.message : 'Unable to delete the interrupted recording.',
          });
        })
        .finally(() => {
          cleanupInFlight.current = false;
        });
      return;
    }

    dispatch({ type: 'RECORDING_INTERRUPTED', reason });
    void audio
      .discardTransientRecording()
      .then(() => {
        if (operationId === operationGeneration.current && useRecordingStore.getState().state === 'interrupted') {
          dispatch({ type: 'CLEANUP_SUCCEEDED' });
        }
      })
      .catch((cleanupError) => {
        dispatch({
          type: 'CLEANUP_FAILED',
          message: cleanupError instanceof Error ? cleanupError.message : 'Unable to delete the interrupted recording.',
        });
      })
      .finally(() => {
        cleanupInFlight.current = false;
      });
  }, [audio, clearCountdown, dispatch]);

  useEffect(() => {
    if (recordingState !== 'recording') {
      return;
    }

    const interval = setInterval(() => {
      const nextNowMs = Date.now();
      setNow(nextNowMs);
      if (
        startedAtMs !== null &&
        deriveActiveElapsedMs(elapsedMs, startedAtMs, nextNowMs, selectedDurationSeconds * 1000) >=
          selectedDurationSeconds * 1000
      ) {
        void completeRecording();
      }
    }, 100);

    return () => clearInterval(interval);
  }, [completeRecording, elapsedMs, recordingState, selectedDurationSeconds, setNow, startedAtMs]);

  useEffect(() => {
    if (audio.mediaServicesDidReset && isInterruptibleState(recordingState)) {
      const interruptionTimer = setTimeout(() => interruptRecording(), 0);
      return () => clearTimeout(interruptionTimer);
    }
    return undefined;
  }, [audio.mediaServicesDidReset, interruptRecording, recordingState]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState !== 'active' && shouldPreserveChallengeAttemptOnBackground(challengeAttempt, recordingState)) {
        void stopRecording();
      } else if (nextState !== 'active' && isInterruptibleState(recordingState)) {
        interruptRecording('The app left the foreground before the Drop finished.');
      }
    });

    return () => subscription.remove();
  }, [challengeAttempt, interruptRecording, recordingState, stopRecording]);

  useEffect(() => {
    if (displayedPhase !== 'countdown' || countdownStartedAtMs === null) {
      return;
    }

    const interval = setInterval(() => setCountdownNowMs(Date.now()), 100);
    return () => clearInterval(interval);
  }, [countdownStartedAtMs, displayedPhase]);

  useEffect(() => () => {
    operationGeneration.current += 1;
    if (countdownTimer.current) {
      clearTimeout(countdownTimer.current);
      countdownTimer.current = null;
    }
    if (isInterruptibleState(useRecordingStore.getState().state)) {
      void discardTransientRecordingRef.current().catch(() => undefined);
      useRecordingStore.getState().dispatch({ type: 'RECORDING_INTERRUPTED', reason: 'The recording screen closed before the Drop finished.' });
    }
  }, []);

  // A saved take from an earlier session never blocks starting a new one: it
  // stays fully intact and recoverable (resume it from its own "Resume Saved
  // Drop" card), so there's nothing here for the person to confirm — this
  // always resolves as "keep it" (recordingStartDecision's 'start', never
  // 'confirm-retained-take-replacement'), matching recordingStartDecision's
  // own `replaceRetainedTake: true` meaning "the ambiguity is already
  // resolved," not "delete it."
  const beginRecording = useCallback(async () => {
    if (startInFlight.current || recordingState === 'recording' || displayedPhase !== 'duration_selection') {
      return;
    }

    const hasRetainedTake = Boolean(retainedCompletedTake || (recordingState === 'completed' && recordingUri));
    const startDecision = recordingStartDecision({
      hasRetainedTake,
      replaceRetainedTake: true,
      retainedTakeHydrating,
    });
    if (startDecision === 'wait-for-retained-take-hydration') {
      setActionError('Checking for a saved take before starting.');
      return;
    }

    const preparedIdentity = prepareIdentityForRecording(takeIdentityLifecycleRef.current);
    if (preparedIdentity.rotated) {
      beginNewTake(takeTwoBaselineRunId, preparedIdentity.lifecycle.identity);
    }

    const operationId = ++operationGeneration.current;
    startInFlight.current = true;
    setIsStarting(true);
    setActionError(null);
    void trackEvent('recording_started', { dedupeKey: `recording-started:${takeIdentityLifecycleRef.current.identity.clientAttemptId}` });
    if (hasRetainedTake) {
      void audio.stopPlayback().catch(() => undefined);
      if (recordingState === 'completed') {
        dispatch({ type: 'DELETE_RECORDING' });
      }
      setCompletedTakeHidden(false);
    }
    ++micFlowIdentityGenerationRef.current;
    micFlowIdentityRef.current = null;
    pendingMicFlowCompletionRef.current = null;
    const ownerPreparation = await prepareAnonymousMicFlowSession({
      isCurrent: () => operationId === operationGeneration.current,
    });
    if (operationId !== operationGeneration.current) {
      setIsStarting(false);
      startInFlight.current = false;
      return;
    }
    if (!ownerPreparation || ownerPreparation.status !== 'ready') {
      setActionError('Could not prepare your local recording owner. Check your connection and try again.');
      setIsStarting(false);
      startInFlight.current = false;
      return;
    }
    const identity = ownerPreparation.identity;
    recordingOwnerIdRef.current = identity.userId;
    const currentOwnerId = await getMicFlowOwnerId();
    if (operationId !== operationGeneration.current) {
      setIsStarting(false);
      startInFlight.current = false;
      return;
    }
    if (currentOwnerId !== identity.userId) {
      recordingOwnerIdRef.current = null;
      setActionError('Could not verify your local recording owner. Check your connection and try again.');
      setIsStarting(false);
      startInFlight.current = false;
      return;
    }
    micFlowIdentityRef.current = identity;
    dispatch({ type: 'REQUEST_PERMISSION' });

    try {
      const granted = await audio.requestPermission();
      if (operationId !== operationGeneration.current) {
        return;
      }
      dispatch({ type: granted ? 'PERMISSION_GRANTED' : 'PERMISSION_DENIED' });
      if (!granted) {
        setIsStarting(false);
        startInFlight.current = false;
        return;
      }

      takeIdentityLifecycleRef.current = consumeTakeIdentity(takeIdentityLifecycleRef.current);
      dispatch({ type: 'BEGIN_COUNTDOWN' });
      const countdownStart = Date.now();
      setCountdownStartedAtMs(countdownStart);
      setCountdownNowMs(countdownStart);
      await audio.prepare();

      if (operationId !== operationGeneration.current || useRecordingStore.getState().state !== 'countdown') {
        void audio.discardTransientRecording().catch(() => undefined);
        setIsStarting(false);
        startInFlight.current = false;
        return;
      }

      countdownTimer.current = setTimeout(() => {
        countdownTimer.current = null;
        if (operationId !== operationGeneration.current) {
          return;
        }
        void audio
          .start()
          .then(() => {
            if (operationId === operationGeneration.current && useRecordingStore.getState().state === 'countdown') {
              setRequiresNewDropAfterDevLogin(false);
              dispatch({ type: 'COUNTDOWN_COMPLETE' });
            } else {
              void audio.discardTransientRecording().catch(() => undefined);
            }
          })
          .catch((startError) => {
            if (operationId === operationGeneration.current && useRecordingStore.getState().state === 'countdown') {
              clearCountdown();
              dispatch({
                type: 'FAILURE',
                message: startError instanceof Error ? startError.message : 'Unable to start recording.',
              });
            }
          });
      }, PREPARATION_COUNTDOWN_MS);
    } catch (startError) {
      if (operationId !== operationGeneration.current) {
        return;
      }
      clearCountdown();
      dispatch({
        type: 'FAILURE',
        message: startError instanceof Error ? startError.message : 'Unable to prepare recording.',
      });
      setActionError(startError instanceof Error ? startError.message : 'Unable to prepare recording.');
    } finally {
      setIsStarting(false);
      startInFlight.current = false;
    }
  }, [
    audio,
    beginNewTake,
    clearCountdown,
    dispatch,
    displayedPhase,
    recordingState,
    recordingUri,
    retainedCompletedTake,
    retainedTakeHydrating,
    takeTwoBaselineRunId,
  ]);

  const chooseNewTopic = useCallback(() => {
    try {
      if (activeChallengeToken) {
        void clearPendingChallenge();
        void clearChallengeAttemptSession();
        setActiveChallengeToken(null);
        setChallengeAttempt(false);
      }
      micFlowIdentityGenerationRef.current += 1;
      micFlowIdentityRef.current = null;
      pendingMicFlowCompletionRef.current = null;
      micFlowCompletionRef.current = null;
      setTopic((currentTopic) => activePackContent && activePackId === activePackContent.id
        ? selectNextPackTopic(activePackContent, currentTopic.id, Date.now() + revealKey + 1)
        : selectNextTopic(currentTopic.id));
      setRevealKey((currentKey) => currentKey + 1);
      setTakeTwoBaselineRunId(null);
      setActionError(null);
      setPhase('topic_reveal');
    } catch {
      setActionError(null);
      setPhase('topic_reveal');
    }
  }, [activeChallengeToken, activePackContent, activePackId, revealKey]);

  const practicePackTopic = useCallback((content: SkillPackPracticeContent, selectedTopic: SpeakingTopic) => {
    billingOwnerIdRef.current = authenticatedUserId;
    setActivePackId(content.id);
    setActivePackContent(content);
    setTopic({ ...selectedTopic, packId: content.id });
    setRevealKey((currentKey) => currentKey + 1);
    setActionError(null);
    setPhase('topic_reveal');
    setIsSkillPacksStoreVisible(false);
  }, [authenticatedUserId]);

  const chooseFreeTopic = useCallback(() => {
    setActivePackId(null);
    setActivePackContent(null);
    setTopic((currentTopic) => selectNextTopic(currentTopic.id));
    setRevealKey((currentKey) => currentKey + 1);
    setPhase('topic_reveal');
  }, []);

  const beginTakeTwo = useCallback((baselineRunId: string) => {
    if (!baselineRunId || takeTwoStartInFlight.current) {
      return;
    }
    const baseline = retainedCompletedTake;
    if (
      !baseline ||
      baseline.clientAttemptId !== takeIdentityLifecycleRef.current.identity.clientAttemptId ||
      baseline.ownerId !== retainedTakeHydratorRef.current.ownerId
    ) {
      setActionError('The saved first take is not ready. Return to its Saved Drop before starting Take Two.');
      return;
    }
    takeTwoStartInFlight.current = true;
    operationGeneration.current += 1;
    takeTwoBaselineDropRef.current = baseline;
    const nextTake = createTakeTwoTake({
      baselineRunId,
      duration: selectedDurationSeconds,
      topicId: topic.id,
    });
    beginNewTake(baselineRunId, nextTake.identity);
    dispatch({ type: 'DELETE_RECORDING' });
    setActionError(null);
    setPhase('duration_selection');
    takeTwoStartInFlight.current = false;
  }, [beginNewTake, dispatch, retainedCompletedTake, selectedDurationSeconds, topic.id]);

  // Free users only (Plus keeps scored Take Two). A separate, unscored 30s
  // recording of the same prompt — never linked as a Take Two baseline, so it
  // never triggers compareTakeTwo, an automatic upload, or a Quick Read spend.
  // Reuses beginNewTake/persistLocalCompletedTake verbatim so the existing
  // saved-take limit and owner/take identity guards apply unchanged.
  const beginPracticeFix = useCallback((cue: string, sourceTakeId?: string) => {
    const trimmedCue = cue.trim();
    if (!trimmedCue || practiceFixStartInFlight.current) {
      return;
    }
    if (sourceTakeId && !canBeginPracticeFix({
      currentTakeId: takeIdentityLifecycleRef.current.identity.clientAttemptId,
      requestTakeId: sourceTakeId,
    })) {
      setActionError('This result is no longer the active take. Return to its Saved Drop to practice this fix.');
      return;
    }
    practiceFixStartInFlight.current = true;
    operationGeneration.current += 1;
    const nextTake = createPracticeFixTake({ cue: trimmedCue, topicId: topic.id });
    setIsQuickReadVisible(false);
    beginNewTake(null, nextTake.identity);
    setPracticeFixCue(trimmedCue);
    dispatch({ type: 'DELETE_RECORDING' });
    dispatch({ type: 'SELECT_DURATION', duration: PRACTICE_FIX_DURATION_SECONDS });
    setActionError(null);
    setPhase('duration_selection');
    practiceFixStartInFlight.current = false;
  }, [beginNewTake, dispatch, topic.id]);

  const retryAttempt = useCallback(async () => {
    try {
      operationGeneration.current += 1;
      const cueBeforeRetry = practiceFixCue;
      await deleteRetainedCompletedTake(recordingUri);
      if (challengeAttempt) {
        await clearPendingChallenge();
        await clearChallengeAttemptSession();
        setActiveChallengeToken(null);
        setChallengeAttempt(false);
      }
      beginNewTake(takeTwoBaselineRunId);
      if (cueBeforeRetry) {
        setPracticeFixCue(cueBeforeRetry);
        dispatch({ type: 'SELECT_DURATION', duration: PRACTICE_FIX_DURATION_SECONDS });
      }
      dispatch({ type: 'RETRY' });
      setActionError(null);
      if (takeTwoBaselineRunId || cueBeforeRetry) {
        setPhase('duration_selection');
      } else {
        chooseNewTopic();
      }
    } catch (retryError) {
      setActionError(retryError instanceof Error ? retryError.message : 'Unable to retry recording.');
      if (useRecordingStore.getState().state !== 'error') {
        dispatch({
          type: 'FAILURE',
          message: retryError instanceof Error ? retryError.message : 'Unable to retry recording.',
        });
      }
    }
  }, [beginNewTake, challengeAttempt, chooseNewTopic, deleteRetainedCompletedTake, dispatch, practiceFixCue, recordingUri, takeTwoBaselineRunId]);

  const deleteAttempt = useCallback(async () => {
    try {
      operationGeneration.current += 1;
      await deleteRetainedCompletedTake(recordingUri);
      beginNewTake();
      dispatch({ type: 'DELETE_RECORDING' });
      chooseNewTopic();
    } catch (deleteError) {
      setActionError(deleteError instanceof Error ? deleteError.message : 'Unable to delete recording.');
      dispatch({
        type: 'FAILURE',
        message: deleteError instanceof Error ? deleteError.message : 'Unable to delete recording.',
      });
    }
  }, [beginNewTake, chooseNewTopic, deleteRetainedCompletedTake, dispatch, recordingUri]);

  const openQuickRead = useCallback(async () => {
    if (requiresNewDropAfterDevLogin) {
      setActionError('Create a new Drop before starting a Quick Read.');
      return false;
    }
    if (micFlowSavePromptVisible) {
      setActionError('Choose whether to use a Mic Save before starting Quick Read.');
      return false;
    }
    try {
      const requestedTakeId = takeIdentityLifecycleRef.current.identity.clientAttemptId;
      const session = await getSession();
      if (takeIdentityLifecycleRef.current.identity.clientAttemptId !== requestedTakeId) {
        return false;
      }
      if (!session?.user || session.user.is_anonymous) {
        if (!currentAttempt || currentAttempt.clientAttemptId !== requestedTakeId || !recordingUri) {
          setActionError('The completed take is not ready for Quick Read.');
          return false;
        }
        await savePendingQuickReadIntent(takeIdentityLifecycleRef.current.identity, recordingUri, session?.user?.id ?? null);
        if (takeIdentityLifecycleRef.current.identity.clientAttemptId !== requestedTakeId) {
          await clearPendingQuickReadIntent();
          return false;
        }
        authIntentGenerationRef.current += 1;
        setPostAuthUploadConsent(true);
        setPostAuthUploadStatus('pending');
        setAuthFlowMode('conversion');
        setIsSettingsVisible(false);
        setIsAuthFlowVisible(true);
        return false;
      }
      if (!currentAttempt || currentAttempt.clientAttemptId !== requestedTakeId) {
        setActionError('The completed take identity is still being prepared. Wait a moment, then try Quick Read again.');
        return false;
      }
      const attemptId = serverAttemptId ?? (await claimUnclaimedAttempt(currentAttempt));
      if (takeIdentityLifecycleRef.current.identity.clientAttemptId !== requestedTakeId) {
        return false;
      }
      if (typeof attemptId !== 'string') {
        setActionError('Finish account setup before starting a Quick Read.');
        setAuthFlowMode('conversion');
        setIsSettingsVisible(false);
        setIsAuthFlowVisible(true);
        return false;
      }
      setIsAuthFlowVisible(false);
      setIsSettingsVisible(false);
      setServerAttemptBinding({ clientAttemptId: requestedTakeId, serverAttemptId: attemptId });
      setQuickReadAutoStart(true);
      setIsQuickReadVisible(true);
      return true;
    } catch (openError) {
      setActionError(openError instanceof Error ? openError.message : 'Sign in before starting a Quick Read.');
      setAuthFlowMode('conversion');
      setIsSettingsVisible(false);
      setIsAuthFlowVisible(true);
      return false;
    }
  }, [currentAttempt, micFlowSavePromptVisible, recordingUri, requiresNewDropAfterDevLogin, serverAttemptId]);

  const resumeQuickReadAfterClaim = useCallback(async (claim: { serverAttemptId: string; clientAttemptId: string; ownerId: string; authPath: 'anonymous_conversion' | 'existing_sign_in' | null }) => {
    if (authResumeInFlightRef.current) return false;
    authResumeInFlightRef.current = true;
    const generation = authIntentGenerationRef.current;
    try {
      const [intent, session] = await Promise.all([getPendingQuickReadIntent(), getSession()]);
      if (generation !== authIntentGenerationRef.current) return false;
      const identity = takeIdentityLifecycleRef.current.identity;
      if (!canResumeQuickReadAfterAuth({
        intent,
        currentIdentity: identity,
        currentAttemptId: currentAttempt?.clientAttemptId ?? null,
        recordingCompleted: useRecordingStore.getState().state === 'completed',
        localAudioUri: recordingUri,
        claimedAttemptId: claim.serverAttemptId,
        claimedOwnerId: claim.ownerId,
        sessionOwnerId: session?.user && !session.user.is_anonymous ? session.user.id : null,
        authPath: claim.authPath,
      }) || claim.clientAttemptId !== intent?.clientAttemptId) return false;
      if (!recordingUri) return false;
      if (generation !== authIntentGenerationRef.current || takeIdentityLifecycleRef.current.identity.clientAttemptId !== claim.clientAttemptId) return false;
      setServerAttemptBinding({ clientAttemptId: claim.clientAttemptId, serverAttemptId: claim.serverAttemptId });
      authQuickReadHandoffRef.current = {
        authPath: claim.authPath,
        clientAttemptId: claim.clientAttemptId,
        audioUri: recordingUri,
        generation,
        idempotencyKey: identity.quickReadIdempotencyKey,
        ownerId: claim.ownerId,
        serverAttemptId: claim.serverAttemptId,
      };
      quickReadHandoffStartedRef.current = false;
      setPostAuthUploadStatus('pending');
      setPostAuthUploadConsent(false);
      setIsAuthFlowVisible(false);
      return true;
    } catch {
      setActionError('Your account is ready, but Quick Read could not resume automatically. Your saved Drop is still available.');
      return false;
    } finally {
      authResumeInFlightRef.current = false;
    }
  }, [currentAttempt, recordingUri]);

  const presentQuickReadAfterAuthDismiss = useCallback(async () => {
    const handoff = authQuickReadHandoffRef.current;
    if (!handoff || authQuickReadDismissInFlightRef.current || quickReadHandoffStartedRef.current) {
      return;
    }
    if (AppState.currentState !== 'active') {
      invalidateAuthQuickReadHandoff(false);
      return;
    }
    authQuickReadDismissInFlightRef.current = true;
    try {
      if (!await validateAuthQuickReadHandoff(handoff)) {
        if (authQuickReadHandoffRef.current !== handoff) {
          return;
        }
        authQuickReadHandoffRef.current = null;
        setPostAuthUploadStatus('failed');
        setActionError('Your saved Drop changed before Quick Read could open. Choose Upload again to start a new handoff.');
        void clearPendingQuickReadIntent();
        return;
      }
      setQuickReadAutoStart(false);
      setIsQuickReadVisible(true);
    } catch {
      if (authQuickReadHandoffRef.current !== handoff) {
        return;
      }
      authQuickReadHandoffRef.current = null;
      setPostAuthUploadStatus('failed');
      setActionError('Quick Read could not open automatically. Your saved Drop is still available; choose Upload again.');
      void clearPendingQuickReadIntent();
    }
  }, [invalidateAuthQuickReadHandoff, validateAuthQuickReadHandoff]);

  const startQuickReadAfterNativeShow = useCallback(async () => {
    const handoff = authQuickReadHandoffRef.current;
    if (!handoff || quickReadHandoffStartedRef.current) {
      return;
    }
    quickReadHandoffStartedRef.current = true;
    try {
      if (!await validateAuthQuickReadHandoff(handoff)) {
        if (authQuickReadHandoffRef.current !== handoff) {
          return;
        }
        authQuickReadHandoffRef.current = null;
        setQuickReadAutoStart(false);
        setIsQuickReadVisible(false);
        setPostAuthUploadStatus('failed');
        setActionError('Your saved Drop changed before Quick Read could start. Choose Upload again to try again.');
        void clearPendingQuickReadIntent();
        return;
      }
      await clearPendingQuickReadIntent();
      if (authQuickReadHandoffRef.current !== handoff) {
        return;
      }
      if (AppState.currentState !== 'active') {
        authQuickReadHandoffRef.current = null;
        setQuickReadAutoStart(false);
        setIsQuickReadVisible(false);
        setPostAuthUploadStatus('pending');
        return;
      }
      authQuickReadHandoffRef.current = null;
      setPostAuthUploadStatus('started');
      setQuickReadAutoStart(true);
    } catch {
      if (authQuickReadHandoffRef.current !== handoff) {
        return;
      }
      authQuickReadHandoffRef.current = null;
      setQuickReadAutoStart(false);
      setIsQuickReadVisible(false);
      setPostAuthUploadStatus('failed');
      setActionError('Quick Read could not start automatically. Your saved Drop is still available; choose Upload again.');
      void clearPendingQuickReadIntent();
    }
  }, [validateAuthQuickReadHandoff]);

  // Lifted out of CompletionView so the "Upload & get my Quick Read" primary action
  // can live in the floating MorphingDropDock's review content instead — same guard,
  // same label swap, same underlying openQuickRead() call, just relocated.
  const [quickReadStarting, setQuickReadStarting] = useState(false);
  const startQuickReadFromCompletion = useCallback(async () => {
    if (quickReadStarting) {
      return;
    }
    setQuickReadStarting(true);
    try {
      await openQuickRead();
    } finally {
      setQuickReadStarting(false);
    }
  }, [openQuickRead, quickReadStarting]);

  const shareSavedDrop = useCallback(async () => {
    if (!challengeShareEligible || !retainedCompletedTake || !retainedChallengeMetadata || !authenticatedUserId) {
      return;
    }
    if (activeChallengeShareLink) {
      await shareDropCard({ prompt: retainedChallengeMetadata.prompt, challengeUrl: activeChallengeShareLink.url });
      return;
    }
    const requestTakeId = retainedCompletedTake.clientAttemptId;
    const attemptId = getServerAttemptIdForTake(serverAttemptBinding, requestTakeId)
      ?? await getOwnedAttemptId(requestTakeId) ?? (
      currentAttempt?.clientAttemptId === requestTakeId ? await claimUnclaimedAttempt(currentAttempt) : null
    );
    if (takeIdentityLifecycleRef.current.identity.clientAttemptId !== requestTakeId) {
      return;
    }
    if (typeof attemptId !== 'string') {
      throw new Error('The saved Drop is not ready for challenge sharing.');
    }
    setServerAttemptBinding({ clientAttemptId: requestTakeId, serverAttemptId: attemptId });
    const challenge = await createPersistAndShareChallenge({
      attemptId,
      category: retainedChallengeMetadata.category,
      durationSeconds: retainedChallengeMetadata.durationSeconds,
      prompt: retainedChallengeMetadata.prompt,
    }, authenticatedUserId);
    const persistedLink: ChallengeShareLinkRecord = {
      version: 1,
      ownerId: authenticatedUserId,
      attemptId,
      challengeId: challenge.challengeId as string,
      url: challenge.url,
      expiresAt: challenge.expiresAt,
    };
    setChallengeShareLink(persistedLink);
    setOwnerChallenge({
      id: persistedLink.challengeId,
      attemptId,
      prompt: retainedChallengeMetadata.prompt,
      category: retainedChallengeMetadata.category,
      durationSeconds: retainedChallengeMetadata.durationSeconds,
      expiresAt: challenge.expiresAt,
    });
  }, [activeChallengeShareLink, authenticatedUserId, challengeShareEligible, currentAttempt, retainedChallengeMetadata, retainedCompletedTake, serverAttemptBinding]);

  const shareExistingChallenge = useCallback(async () => {
    if (!activeChallengeShareLink || !retainedChallengeMetadata) {
      return;
    }
    await shareDropCard({ prompt: retainedChallengeMetadata.prompt, challengeUrl: activeChallengeShareLink.url });
  }, [activeChallengeShareLink, retainedChallengeMetadata]);

  const regenerateChallengeLink = useCallback(async () => {
    if (challengeLinkActionInFlight || !authenticatedUserId || !retainedCompletedTake || !retainedChallengeMetadata) {
      return;
    }
    setChallengeLinkActionInFlight(true);
    try {
      const attemptId = getServerAttemptIdForTake(serverAttemptBinding, retainedCompletedTake.clientAttemptId)
        ?? await getOwnedAttemptId(retainedCompletedTake.clientAttemptId);
      if (!attemptId) {
        throw new Error('The saved Drop is not ready for challenge-link recovery.');
      }
      setServerAttemptBinding({ clientAttemptId: retainedCompletedTake.clientAttemptId, serverAttemptId: attemptId });
      const challenge = await rotateChallengeLink(attemptId);
      const persistedLink: ChallengeShareLinkRecord = {
        version: 1,
        ownerId: authenticatedUserId,
        attemptId,
        challengeId: challenge.challengeId,
        url: challenge.url,
        expiresAt: challenge.expiresAt,
      };
      await saveChallengeShareLink(persistedLink);
      setChallengeShareLink(persistedLink);
      setOwnerChallenge({
        id: challenge.challengeId,
        attemptId,
        prompt: challenge.prompt,
        category: challenge.category,
        durationSeconds: challenge.durationSeconds,
        expiresAt: challenge.expiresAt,
      });
      await shareDropCard({ prompt: challenge.prompt, challengeUrl: challenge.url });
    } finally {
      setChallengeLinkActionInFlight(false);
    }
  }, [authenticatedUserId, challengeLinkActionInFlight, retainedChallengeMetadata, retainedCompletedTake, serverAttemptBinding]);

  const handleDeveloperLogin = useCallback(() => {
    setRequiresNewDropAfterDevLogin(true);
    if (useRecordingStore.getState().state === 'completed') {
      void closeCompletedTake();
    }
  }, [closeCompletedTake]);

  // Only an explicitly linked Take Two pair is offered; pairing is never inferred from prompt text.
  const takeSelector: TakeSelectorModel | null = ownerTakes.pairedTakes.length === 2 ? {
    takes: ownerTakes.pairedTakes,
    hydrating: ownerTakes.hydrating,
    selectedTakeId: ownerTakes.selectedTakeId,
    playback: ownerTakes.playback,
    onSelect: (id) => { void ownerTakes.selectTake(id); },
    onPlay: (id) => { void ownerTakes.playTake(id); },
    onStop: () => { void ownerTakes.stopPlayback(); },
  } : null;

  const retainedTakeCard = recoveryPresentation === 'retained-take' &&
    canShowRetainedTakeCard(retainedCompletedTake, retainedTakeOwnerId) ? (
    <RetainedTakeCard
      takeSelector={takeSelector && !isQuickReadVisible ? <TakeSelector model={takeSelector} /> : null}
      challengeAction={(
        retainedSavedDropEligible && !challengeLinkHydrating && activeChallengeShareLink ? (
          <ChallengeShareAction eligible mode="reuse" onError={setActionError} onShare={shareExistingChallenge} />
        ) : retainedSavedDropEligible && !challengeLinkHydrating && activeOwnerChallenge ? (
          <ChallengeRecoveryAction disabled={challengeLinkActionInFlight} onError={setActionError} onRecover={regenerateChallengeLink} />
        ) : null
      )}
      onResume={() => {
        if (hasHiddenCompletedTake) {
          setCompletedTakeHidden(false);
        } else if (retainedCompletedTake) {
          showRetainedCompletedTake(retainedCompletedTake);
        }
      }}
    />
  ) : null;

  if (challengePreparation.status === 'preparing' || challengePreparation.status === 'error') {
    return (
      <View collapsable={false} ref={screenSnapshotRootRef} style={styles.screenSnapshotRoot}>
        <ChallengeTransitionView onDismiss={dismissChallengePreparation} state={challengePreparation} />
      </View>
    );
  }

  // Built once here (not inline in the dock's own JSX below) so the exact same
  // real handlers/guards each phase's own screen already uses are reused verbatim,
  // not re-derived — matching "keep the existing recording machine authoritative."
  const recordingDockContent = dockMode === 'recording' ? (
    <RecordingDockContent
      isCompleting={recordingState === 'completing'}
      isPaused={recordingState === 'paused' || recordingState === 'cancelling'}
      onStop={() => void stopRecording()}
    />
  ) : null;
  const reviewDockContent = dockMode === 'review' ? (
    practiceFixCue ? (
      <ActionButton label="Done — this practice take isn't scored" onPress={() => void closeCompletedTake()} secondary />
    ) : (
      <ActionButton disabled={quickReadStarting} label={quickReadStarting ? 'Starting Quick Read…' : 'Get My Quick Read'} onPress={() => void startQuickReadFromCompletion()} />
    )
  ) : null;
  const ctaDockContent = dockMode === 'cta' ? (
    displayedPhase === 'topic_reveal' ? (
      <ActionButton
        accessibilityHint="Opens recording preparation for this prompt"
        electricBorderAccent
        flashAccent
        label="Let’s Go!"
        onPress={() => changePhase('duration_selection')}
        reducedMotion={reducedMotion}
        testID="prompt-continue"
      />
    ) : (
      <ActionButton
        accessibilityHint="Starts microphone preparation and the countdown"
        disabled={isStarting}
        electricBorderAccent
        flashAccent
        label={isStarting ? 'Preparing your Drop…' : 'Start'}
        onPress={() => void beginRecording()}
        reducedMotion={reducedMotion}
      />
    )
  ) : null;

  if (displayedPhase === 'splash') {
    return (
      <View collapsable={false} ref={screenSnapshotRootRef} style={styles.screenSnapshotRoot}>
        <SplashReveal reducedMotion={reducedMotion} />
      </View>
    );
  }

  if (displayedPhase === 'welcome') {
    return (
      <>
        <View collapsable={false} ref={screenSnapshotRootRef} style={styles.screenSnapshotRoot}>
          <WelcomeScreen
            errorMessage={welcomeStartError}
            onStart={() => {
              if (welcomeStartInFlight.current) {
                return;
              }
              welcomeStartInFlight.current = true;
              setWelcomeStartError(null);
              void (async () => {
                try {
                  await saveWelcomeSeen();
                } catch (saveError) {
                  welcomeStartInFlight.current = false;
                  setWelcomeStartError(
                    saveError instanceof Error ? saveError.message : 'Unable to save your progress. Try again.',
                  );
                  return;
                }
                // Setting welcomeSeen alone (synchronously, outside the transition)
                // would already flip firstUsePhase/displayedPhase away from Welcome
                // one render early, bypassing the curtain — both setters must be
                // deferred to the same midpoint callback, exactly like Age Gate's own.
                triggerTransition(() => {
                  setWelcomeSeen(true);
                  setPhase(firstScreenAfterSplash(ageGateAccepted ?? false, true));
                });
                welcomeStartInFlight.current = false;
              })();
            }}
          />
        </View>
        {solariTransitionOverlay}
      </>
    );
  }

  return (
    <>
      <View collapsable={false} ref={screenSnapshotRootRef} style={styles.screenSnapshotRoot}>
      <AppShell
        backgroundColor={USE_STAGE_MODE_V2 && displayedPhase === 'recording' ? colors.stage : undefined}
        header={displayedPhase === 'completion' || (USE_STAGE_MODE_V2 && (displayedPhase === 'recording' || displayedPhase === 'countdown')) ? null : (
          <AppHeader
            onBack={displayedPhase === 'duration_selection' ? () => changePhase('topic_reveal') : undefined}
            onSettings={() => {
              if (quickReadOwnsSettings) {
                return;
              }
              // Measured while the button is still mounted (the imminent
              // `setIsSettingsVisible(true)` hides it, via `settingsHidden`,
              // on the very next render) — the async bridge callback still
              // resolves with its real position, exactly like
              // QuickReadFlow's own score-card expand measurement.
              settingsButtonRef.current?.measureInWindow((x, y, width, height) => {
                if (width > 0 && height > 0) {
                  setSettingsOrigin({ height, width, x, y });
                }
              });
              setIsAuthFlowVisible(false);
              setIsQuickReadVisible(false);
              setIsSettingsVisible(true);
            }}
            ref={settingsButtonRef}
            settingsHidden={settingsHidden}
          />
        )}>
        {(layout) => (
          <>
          {displayedPhase === 'age_gate' && (
            <AgeGate
              onAccept={async () => {
                await saveAgeGateAcceptance();
                // Setting ageGateAccepted alone (synchronously, outside the
                // transition) would already flip firstUsePhase/displayedPhase
                // away from Age Gate one render early, bypassing the curtain —
                // both setters must be deferred to the same midpoint callback.
                triggerTransition(() => {
                  setAgeGateAccepted(true);
                  setPhase('topic_reveal');
                });
              }}
            />
          )}

          {displayedPhase !== 'age_gate' && (
            <View style={[styles.experienceGrid, showSideFlow && layout.useTwoColumns && displayedPhase !== 'topic_reveal' && styles.experienceGridWide]}>
              <View style={[styles.primaryColumn, layout.isTablet && styles.tabletColumn]} testID="primary-region">
                {recoveryPresentation === 'auth-recovery' && displayedPhase !== 'completion' && (
                  <View style={styles.recoveryBanner}>
                    <Text style={styles.recoveryBannerText}>You have a completed local take ready to claim.</Text>
                    <ActionButton
                      disabled={recoveryStarting}
                      label={recoveryStarting ? 'Preparing Quick Read setup…' : 'Resume Quick Read setup'}
                      onPress={() => { void resumeRecoveredQuickRead(); }}
                      secondary
                    />
                  </View>
                )}

                {displayedPhase === 'topic_reveal' && (
                  <TopicReveal
                    density={layout.solariDensity}
                    durationSeconds={selectedDurationSeconds}
                    activePackTitle={activePackId ? SKILL_PACKS.find((pack) => pack.id === activePackId)?.title ?? null : null}
                    difficulty={activePackId ? topic.difficulty ?? null : null}
                    onExplorePacks={activeChallengeToken ? undefined : () => setIsSkillPacksStoreVisible(true)}
                    onComplete={ignoreSolariComplete}
                    onNewDrop={chooseNewTopic}
                    onFreePrompt={activePackId ? chooseFreeTopic : undefined}
                    prompt={topic.prompt}
                    reducedMotion={reducedMotion}
                    revealKey={revealKey}
                    flowCard={(
                      <View style={styles.flowStack} testID="flow-region">
                        {/* Home shows Flow only once a server-confirmed snapshot exists —
                            never a "pending"/"unavailable" placeholder, and never a
                            fabricated "Day 0" from a loading or error fallback. */}
                        {micFlowSnapshot && <MicFlowCard loading={false} reducedMotion={reducedMotion} snapshot={micFlowSnapshot} />}
                        {retainedTakeCard}
                      </View>
                    )}
                  />
                )}

                {displayedPhase === 'duration_selection' && (
                  <DurationSelection
                    actionError={actionError ?? (recordingState === 'permission_denied' ? 'Microphone access is needed for your take.' : recordingError)}
                    locked={Boolean(takeTwoBaselineRunId) || Boolean(practiceFixCue)}
                    lockedNote={takeTwoBaselineRunId
                      ? 'TAKE TWO · SAME PROMPT AND CLOCK'
                      : practiceFixCue
                        ? 'PRACTICE THIS FIX · UNSCORED, SAME PROMPT'
                        : null}
                    practiceCue={practiceFixCue}
                    onPermissionRetry={beginRecording}
                    onUpgrade={() => setIsPlusPaywallVisible(true)}
                    prompt={topic.prompt}
                    reducedMotion={reducedMotion}
                    selectedDuration={selectedDurationSeconds}
                    plusEnabled={plusEnabled}
                    setDuration={(duration) => {
                      if (!takeTwoBaselineRunId && !practiceFixCue) {
                        dispatch({ type: 'SELECT_DURATION', duration });
                      }
                    }}
                    showPermissionRetry={recordingState === 'permission_denied' || Boolean(recordingError)}
                    stackedDurations={layout.stackControls}
                    supportCard={retainedTakeCard ? (
                      <View style={styles.flowStack} testID="flow-region">
                        {retainedTakeCard}
                      </View>
                    ) : null}
                  />
                )}

                {displayedPhase === 'countdown' && countdownStartedAtMs !== null && (
          <CountdownView
            countdownNumber={formatCountdownNumber(countdownStartedAtMs, countdownNowMs)}
            onCancel={() => {
              clearCountdown();
              dispatch({ type: 'CANCEL' });
              setPhase('duration_selection');
            }}
            prompt={topic.prompt}
            reducedMotion={reducedMotion}
          />
                )}

                {displayedPhase === 'recording' && (
          <RecordingView
            cleanupPending={cleanupPending || cleanupInFlight.current}
            isCompleting={recordingState === 'completing'}
            isPaused={recordingState === 'paused' || recordingState === 'cancelling'}
            meteringDb={audio.displayMetering}
            onCancel={() => void cancelActiveRecording()}
            onHoldRelease={() => dispatch({ type: 'CANCEL_HOLD_RELEASED' })}
            onHoldStart={() => dispatch({ type: 'CANCEL_HOLD_STARTED' })}
            onResume={() => void resumeRecording()}
            prompt={topic.prompt}
            reducedMotion={reducedMotion}
            remainingMs={remainingMs}
          />
                )}

                {displayedPhase === 'interrupted' && (
          <StatusPanel
            actionLabel="Choose another prompt"
            body="The take stopped safely. Nothing left this device."
            onAction={() => void retryAttempt()}
            prompt={topic.prompt}
            title="A pause, not a problem."
          />
                )}

                {displayedPhase === 'error' && (
          <StatusPanel
            actionLabel={
              recordingFailureKind === 'persistence'
                ? 'Retry Save'
                : recordingFailureKind === 'cleanup'
                  ? 'Retry Cleanup'
                  : 'Choose a new prompt'
            }
            body={actionError ?? recordingError ?? 'The take failed safely. Your local state is still intact.'}
            onAction={() => {
              if (recordingFailureKind === 'persistence') {
                void retrySaveFinalizedAttempt();
              } else if (recordingFailureKind === 'cleanup') {
                void retryCleanupRecording();
              } else {
                void retryAttempt();
              }
            }}
            secondaryActionLabel={recordingFailureKind === 'persistence' ? 'Discard this take & choose a new prompt' : undefined}
            onSecondaryAction={recordingFailureKind === 'persistence' ? () => void retryAttempt() : undefined}
            prompt={topic.prompt}
            title={recordingFailureKind === 'persistence' ? 'This Drop hasn’t been saved yet.' : 'Let’s try that again.'}
          />
                )}

                {displayedPhase === 'completion' && recordingUri && (
          <CompletionView
            flowCard={(
              <View style={styles.flowColumnStacked} testID="flow-region">
                <MicFlowCard loading={micFlowSnapshotLoading} reducedMotion={reducedMotion} snapshot={micFlowSnapshot} />
              </View>
            )}
            headline={COMPLETION_HEADLINES[0]}
            isPlaybackPlaying={audio.isPlaybackPlaying}
            playbackDurationSeconds={audio.playbackDurationSeconds || (currentAttempt?.completedDurationSeconds ?? 0)}
            playbackPositionSeconds={audio.playbackPositionSeconds}
            waveformBars={takeWaveform?.takeId === takeIdentity.clientAttemptId ? takeWaveform.bars : null}
            micFlowSavePromptVisible={micFlowSavePromptVisible}
            micFlowStatus={micFlowStatus}
            onMicFlowSaveDecision={(useSave) => void submitMicFlowCompletion(useSave)}
            onDelete={() => void deleteAttempt()}
            onDismiss={() => void closeCompletedTake()}
            onPause={() => void audio.pausePlayback().catch(() => undefined)}
            onPlay={() => {
              // Resumes from where a paused take stopped; a finished (or never
              // started) take plays from the beginning.
              const position = audio.playbackPositionSeconds;
              const duration = audio.playbackDurationSeconds;
              const resumeAt = duration > 0 && position > 0.5 && position < duration - 0.5 ? position : 0;
              void audio.play(recordingUri, resumeAt).catch((playError) => {
                setActionError(playError instanceof Error ? playError.message : 'Unable to play recording.');
                dispatch({ type: 'FAILURE', message: playError instanceof Error ? playError.message : 'Unable to play recording.' });
              });
            }}
            onSeek={(seconds) => {
              // Releasing on the waveform moves the playhead of the take that is
              // playing, or starts playback from that point when it is stopped.
              if (audio.isPlaybackPlaying) {
                void audio.seekPlayback(seconds);
              } else {
                void audio.play(recordingUri, seconds).catch((playError) => {
                  setActionError(playError instanceof Error ? playError.message : 'Unable to play recording.');
                });
              }
            }}
            onShare={shareSavedDrop}
            onShareError={setActionError}
            onRetry={() => void retryAttempt()}
            prompt={topic.prompt}
            recordingUri={recordingUri}
            reducedMotion={reducedMotion}
            shareChallengeEligible={challengeShareEligible && !challengeLinkHydrating && (!activeOwnerChallenge || Boolean(activeChallengeShareLink))}
            shareChallengeMode={activeChallengeShareLink ? 'reuse' : 'create'}
          />
                )}
              </View>

              {showSideFlow && micFlowSnapshot && displayedPhase !== 'topic_reveal' && displayedPhase !== 'duration_selection' && displayedPhase !== 'recording' && displayedPhase !== 'countdown' && displayedPhase !== 'completion' && (
                <View
                  style={[styles.flowColumn, !layout.useTwoColumns && styles.flowColumnStacked]}
                  testID="flow-region">
                  <MicFlowCard loading={false} reducedMotion={reducedMotion} snapshot={micFlowSnapshot} />
                </View>
              )}
            </View>
          )}
          </>
        )}
      </AppShell>
      <SignupFlow
        attempt={currentAttempt ?? recoveryAttempt}
        autoResumeUpload={postAuthUploadConsent}
        autoResumeStatus={postAuthUploadStatus}
        mode={authFlowMode}
        onAttemptClaimed={({ serverAttemptId: claimedAttemptId, clientAttemptId, ownerId, authPath }) => {
          const binding = bindServerAttemptForSelectedTake({
            requestOwnerId: ownerId,
            currentOwnerId: currentAuthOwnerRef.current,
            requestTakeId: clientAttemptId,
            selectedTakeId: takeIdentityLifecycleRef.current.identity.clientAttemptId,
            serverAttemptId: claimedAttemptId,
          });
          if (binding) setServerAttemptBinding(binding);
          return resumeQuickReadAfterClaim({ serverAttemptId: claimedAttemptId, clientAttemptId, ownerId, authPath });
        }}
        onDeveloperLogin={handleDeveloperLogin}
        onDismiss={() => void presentQuickReadAfterAuthDismiss()}
        onClose={() => {
          invalidateAuthQuickReadHandoff();
          setIsAuthFlowVisible(false);
          void refreshRecoveryAttempt();
        }}
        visible={isAuthFlowVisible}
      />
      <SettingsSheet
        onClose={() => setIsSettingsVisible(false)}
        origin={settingsOrigin}
        onOpenSignIn={() => {
          invalidateAuthQuickReadHandoff();
          setAuthFlowMode('sign-in');
          useAuthFlowStore.getState().setStep('sign_in_email');
          setIsQuickReadVisible(false);
          setIsAuthFlowVisible(true);
        }}
        onSignedOut={() => {
          invalidateAuthQuickReadHandoff();
          handleMicFlowAuthTransition(null);
          setMicFlowSnapshotLoading(false);
          setMicFlowSavePromptVisible(false);
          setMicFlowStatus('unprotected');
          setActionError('Signed out. Your local recording remains on this device.');
        }}
        visible={isSettingsVisible}
      />
      <QuickReadFlow
        autoStart={quickReadAutoStart}
        key={takeIdentity.clientAttemptId}
        attemptId={serverAttemptId}
        audioExtension={quickReadAudioExtension(recordingUri)}
        audioUri={recordingUri}
        category={topic.category}
        idempotencyKey={takeIdentity.quickReadIdempotencyKey}
        onShow={() => void startQuickReadAfterNativeShow()}
        onClose={(options) => {
          if (authQuickReadHandoffRef.current) {
            invalidateAuthQuickReadHandoff();
          }
          setIsQuickReadVisible(false);
          if (ownerTakes.playback.state === 'playing' || ownerTakes.playback.state === 'loading') {
            void ownerTakes.stopPlayback();
          }
          setQuickReadAutoStart(false);
          if (takeTwoBaselineRunId && !options?.preserveTakeTwoBaseline) {
            setTakeTwoBaselineRunId(null);
          }
        }}
        onOpenPlus={() => {
          setIsQuickReadVisible(false);
          setIsPlusPaywallVisible(true);
        }}
        onPracticeFix={beginPracticeFix}
        onTakeTwo={beginTakeTwo}
        prompt={topic.prompt}
        reducedMotion={reducedMotion}
        takeSelector={takeSelector}
        takeTwoBaselineRunId={takeTwoBaselineRunId}
        takeId={takeIdentity.clientAttemptId}
        visible={isQuickReadVisible}
      />
      <PlusPaywall onAccessUpdated={setPlusEnabled} onClose={() => setIsPlusPaywallVisible(false)} visible={isPlusPaywallVisible} />
      <SkillPacksStore
        key={authenticatedUserId ?? 'signed-out'}
        ownedPackIds={ownedPackIds}
        onClose={() => setIsSkillPacksStoreVisible(false)}
        onOwnedPacksUpdated={setOwnedPackIds}
        onPlusAccessUpdated={setPlusEnabled}
        onPractice={practicePackTopic}
        visible={isSkillPacksStoreVisible}
      />
      {dockMode && (
        <MorphingDropDock
          ctaContent={ctaDockContent}
          mode={dockMode}
          recordingContent={recordingDockContent}
          reducedMotionOverride={reducedMotion}
          reviewContent={reviewDockContent}
          visible={!(dockMode === 'recording' && (recordingState === 'paused' || recordingState === 'cancelling'))}
        />
      )}
      </View>
      {solariTransitionOverlay}
      <CompletionBloomTransition
        active={recordingState === 'completing' || recordingState === 'completed'}
        color={colors.ink}
        isReady={recordingState === 'completed'}
        reducedMotion={reducedMotion}
      />
    </>
  );
}

export function ErrorBoundary({ retry }: { retry: () => void }) {
  return (
    <ChallengeTransitionView
      onDismiss={retry}
      state={{
        message: 'DropMic could not display this challenge safely.',
        stage: 'transition_failed',
        status: 'error',
      }}
    />
  );
}

function TopicReveal({
  activePackTitle,
  difficulty,
  density,
  durationSeconds,
  flowCard,
  onComplete,
  onExplorePacks,
  onFreePrompt,
  onNewDrop,
  prompt,
  reducedMotion,
  revealKey,
}: {
  activePackTitle: string | null;
  difficulty: number | null;
  density: 'compact-landscape' | 'phone' | 'tablet';
  durationSeconds: number;
  flowCard: ReactNode;
  onComplete: () => void;
  onExplorePacks?: () => void;
  onFreePrompt?: () => void;
  onNewDrop: () => void;
  prompt: string;
  reducedMotion: boolean;
  revealKey: number;
}) {
  return (
    <View style={styles.section} testID="topic-reveal">
      <Text accessibilityRole="header" maxFontSizeMultiplier={1.5} style={styles.heroTitle}>Today’s Drop</Text>
      {activePackTitle && <Text accessibilityRole="text" style={styles.packPracticeLabel}>{activePackTitle}{difficulty ? ` · Level ${difficulty}` : ''}</Text>}
      {USE_STAGE_MODE_V2 ? (
        <View style={styles.boardHousing}>
          <View style={styles.boardBezelBar}>
            <Text maxFontSizeMultiplier={1.3} style={styles.boardBezelLabel}>TODAY’S DROP · {durationSeconds}S</Text>
            <Pressable
              accessibilityHint="Shows a different local prompt"
              accessibilityLabel="New Drop!"
              accessibilityRole="button"
              onPress={onNewDrop}
              style={({ pressed }) => [styles.newDropPill, pressed && styles.newDropPillPressed]}
              testID="new-drop-pill">
              <Text maxFontSizeMultiplier={1.3} style={styles.newDropPillText}>↻ New Drop</Text>
            </Pressable>
          </View>
          <SolariBoard
            density={density === 'tablet' ? 'phone' : density}
            onComplete={onComplete}
            prompt={prompt}
            reducedMotion={reducedMotion}
            revealKey={revealKey}
          />
        </View>
      ) : (
        <>
          <ActionButton
            accessibilityHint="Shows a different local prompt"
            label="New Drop!"
            neonRingAccent
            onPress={onNewDrop}
            reducedMotion={reducedMotion}
            emphasizedBorder
            secondary
          />
          <SolariBoard
            density={density === 'tablet' ? 'phone' : density}
            onComplete={onComplete}
            prompt={prompt}
            reducedMotion={reducedMotion}
            revealKey={revealKey}
          />
        </>
      )}
      {onFreePrompt && <ActionButton label="Choose a free prompt" onPress={onFreePrompt} secondary />}
      {onExplorePacks && (USE_STAGE_MODE_V2 ? (
        <Pressable
          accessibilityLabel="Explore Skill Packs"
          accessibilityRole="button"
          onPress={onExplorePacks}
          style={({ pressed }) => [styles.packsCard, pressed && styles.packsCardPressed]}
          testID="skill-packs-card">
          <View style={styles.packsAccent} />
          <View style={styles.packsCopy}>
            <Text maxFontSizeMultiplier={1.4} style={styles.packsTitle}>Skill Packs</Text>
            <Text maxFontSizeMultiplier={1.4} style={styles.packsSubtitle}>Interviews, pitches & toasts</Text>
          </View>
          <Text style={styles.packsChevron}>›</Text>
        </Pressable>
      ) : (
        <ActionButton emphasizedLabel label="Explore Skill Packs" onPress={onExplorePacks} secondary />
      ))}
      {flowCard}
      {/* The floating MorphingDropDock's "cta" content (the "Let's Go!"
          button) renders as an absolutely-positioned sibling outside this
          screen's scroll view (see the top-level return) — this spacer
          reserves its footprint so the real last content always stays fully
          clear of it. */}
      <View style={{ height: DOCK_FOOTPRINT_HEIGHT }} />
    </View>
  );
}

function DurationSelection({
  actionError,
  locked,
  lockedNote = null,
  practiceCue = null,
  onPermissionRetry,
  onUpgrade,
  prompt,
  reducedMotion,
  selectedDuration,
  plusEnabled,
  setDuration,
  showPermissionRetry,
  stackedDurations,
  supportCard,
}: {
  actionError: string | null;
  locked: boolean;
  /** Overrides the default "TAKE TWO" locked-duration label; null hides it even when locked. */
  lockedNote?: string | null;
  /** Practice Fix only: the one supported improvement cue to practice this take. */
  practiceCue?: string | null;
  onPermissionRetry: () => void;
  onUpgrade: () => void;
  prompt: string;
  reducedMotion: boolean;
  selectedDuration: RecordingDuration;
  plusEnabled: boolean;
  setDuration: (duration: RecordingDuration) => void;
  showPermissionRetry: boolean;
  stackedDurations: boolean;
  supportCard: ReactNode;
}) {
  return (
    <View style={[styles.section, styles.durationSection]} testID="duration-selection">
      <Text accessibilityRole="header" style={styles.sectionTitle}>Today’s Drop</Text>
      <PromptCard large prompt={prompt} />
      {locked && lockedNote && <Text style={styles.lockedTakeNote}>{lockedNote}</Text>}
      {practiceCue && (
        <View accessibilityLabel="Practice cue" style={styles.practiceCueCard} testID="practice-fix-cue">
          <Text style={styles.practiceCueText}>{practiceCue}</Text>
        </View>
      )}
      <DurationPicker disabled={locked} large onChange={setDuration} onUpgrade={onUpgrade} plusEnabled={plusEnabled} reducedMotion={reducedMotion} selected={selectedDuration} stacked={stackedDurations} />
      {actionError && (
        <View style={styles.inlineNotice}>
          <Text style={styles.inlineNoticeText}>{actionError}</Text>
          {showPermissionRetry && <ActionButton label="Try microphone permission again" onPress={onPermissionRetry} secondary />}
        </View>
      )}
      {supportCard}
      {/* The floating MorphingDropDock's "cta" content (the "Start" button)
          renders as an absolutely-positioned sibling outside this screen's
          scroll view (see the top-level return) — this spacer reserves its
          footprint so the real last content always stays fully clear of it. */}
      <View style={{ height: DOCK_FOOTPRINT_HEIGHT }} />
    </View>
  );
}

function RetainedTakeCard({ challengeAction, onResume, takeSelector }: { challengeAction: ReactNode; onResume: () => void; takeSelector?: ReactNode }) {
  return (
    <View
      accessibilityLabel="Saved take card"
      style={styles.retainedFileStack}
      testID="retained-take-card">
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={styles.retainedFileBack} />
      <View style={styles.retainedFileFront}>
        <View>
          <Text style={styles.retainedFileKicker}>SAVED DROP</Text>
        </View>
        <ActionButton
          accessibilityHint="Reopens the saved local recording"
          label="Resume Saved Drop"
          onPress={onResume}
          secondary
        />
        {challengeAction}
        {takeSelector}
      </View>
    </View>
  );
}

function CountdownView({
  countdownNumber,
  onCancel,
  prompt,
  reducedMotion,
}: {
  countdownNumber: number;
  onCancel: () => void;
  prompt: string;
  reducedMotion: boolean;
}) {
  return (
    <View style={styles.centerSection}>
      <Text style={styles.eyebrow}>GET SET</Text>
      <StudioDigitTimer
        color={colors.coral}
        fontSize={138}
        fontWeight="700"
        reducedMotion={reducedMotion}
        value={countdownNumber}
      />
      <Text accessibilityRole="header" style={styles.sectionTitle}>Find your first sentence.</Text>
      <Text style={styles.centerPrompt}>{prompt}</Text>
      <ActionButton label="Cancel countdown" onPress={onCancel} secondary />
    </View>
  );
}

function RecordingView({
  cleanupPending,
  isCompleting,
  isPaused,
  meteringDb,
  onCancel,
  onHoldRelease,
  onHoldStart,
  onResume,
  prompt,
  reducedMotion,
  remainingMs,
}: {
  cleanupPending: boolean;
  isCompleting: boolean;
  isPaused: boolean;
  meteringDb: number | null;
  onCancel: () => void;
  onHoldRelease: () => void;
  onHoldStart: () => void;
  onResume: () => void;
  prompt: string;
  reducedMotion: boolean;
  remainingMs: number;
}) {
  const indicatorPhase = isPaused ? 'paused' : isCompleting ? 'completing' : 'recording';
  const finalSeconds = remainingMs <= STAGE_PACING_CUE_MS && !isPaused && !isCompleting;
  useEffect(() => {
    if (USE_STAGE_MODE_V2 && finalSeconds) {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    }
  }, [finalSeconds]);

  if (USE_STAGE_MODE_V2) {
    return (
      <View style={styles.stageSection}>
        <StatusBar style="light" />
        <View style={styles.onAirPill}>
          <View style={[styles.onAirDot, isPaused && styles.onAirDotPaused]} />
          <Text style={styles.onAirText}>{isPaused ? 'PAUSED' : 'ON AIR'}</Text>
        </View>
        <Text accessibilityRole="text" style={styles.stagePrompt}>{prompt}</Text>
        <StudioDigitTimer
          color={finalSeconds ? colors.live : colors.stageText}
          fontSize={78}
          fontWeight="700"
          reducedMotion={reducedMotion}
          showReflection={false}
          value={formatSpeakingTime(remainingMs)}
        />
        <StageWaveform live={indicatorPhase === 'recording' && !reducedMotion} meteringDb={meteringDb} />
        {isPaused && (
          <View
            accessibilityLabel="Paused recording controls"
            style={[styles.actionStack, styles.pausedControlColumn]}
            testID="paused-control-column">
            <ActionButton
              accessibilityHint="Continues recording into the same local audio file"
              disabled={cleanupPending}
              label="Resume"
              large
              onDarkSurface
              onPress={onResume}
            />
            <HoldToCancel
              disabled={cleanupPending}
              onCancel={onCancel}
              onDarkSurface
              onHoldRelease={onHoldRelease}
              onHoldStart={onHoldStart}
              reducedMotion={reducedMotion}
            />
          </View>
        )}
      </View>
    );
  }

  return (
    <View style={styles.centerSection}>
      <RecordingIndicator meteringDb={meteringDb} phase={indicatorPhase} reducedMotion={reducedMotion} />
      <Text style={styles.eyebrow}>{isPaused ? 'PAUSED' : 'RECORDING'}</Text>
      <StudioDigitTimer
        color={colors.inkStrong}
        fontSize={78}
        fontWeight="700"
        reducedMotion={reducedMotion}
        value={formatSpeakingTime(remainingMs)}
      />
      <PromptCard prompt={prompt} />
      {/* The plain "Stop" button (not paused) now lives in the floating
          MorphingDropDock's recording content instead — see RecordingDockContent
          below. The paused Resume/HoldToCancel cluster stays here, inline, unmoved:
          the dock's fixed 72pt height (with overflow:hidden) can't be verified to
          fit that taller cluster without visual testing, and the integration
          request named "Stop" specifically, not pause/resume/hold-cancel. */}
      {isPaused && (
        <View
          accessibilityLabel="Paused recording controls"
          style={[styles.actionStack, styles.pausedControlColumn]}
          testID="paused-control-column">
          <ActionButton
            accessibilityHint="Continues recording into the same local audio file"
            disabled={cleanupPending}
            label="Resume"
            large
            onPress={onResume}
          />
          <HoldToCancel
            disabled={cleanupPending}
            onCancel={onCancel}
            onHoldRelease={onHoldRelease}
            onHoldStart={onHoldStart}
            reducedMotion={reducedMotion}
          />
        </View>
      )}
    </View>
  );
}

/**
 * The plain "Stop" button that used to render inline at the bottom of
 * RecordingView when not paused — relocated into the floating MorphingDropDock's
 * recording content, same handler, same disabled/label logic, same accessibility
 * hint, just anchored in the dock instead. Renders nothing while paused (the real
 * Resume/HoldToCancel cluster stays inline in RecordingView — see above).
 */
function RecordingDockContent({ isCompleting, isPaused, onStop }: {
  isCompleting: boolean;
  isPaused: boolean;
  onStop: () => void;
}) {
  if (isPaused) {
    return null;
  }
  return (
    <ActionButton
      accessibilityHint="Pauses this recording without finalizing it"
      disabled={isCompleting}
      label={isCompleting ? 'Saving Drop…' : 'Stop'}
      onDarkSurface={USE_STAGE_MODE_V2}
      onPress={onStop}
    />
  );
}

function CompletionView({
  flowCard,
  headline,
  isPlaybackPlaying,
  playbackDurationSeconds,
  playbackPositionSeconds,
  waveformBars,
  micFlowSavePromptVisible,
  micFlowStatus,
  onMicFlowSaveDecision,
  onDelete,
  onDismiss,
  onPause,
  onPlay,
  onSeek,
  onShare,
  onShareError,
  onRetry,
  prompt,
  recordingUri,
  reducedMotion,
  shareChallengeEligible,
  shareChallengeMode,
}: {
  flowCard: ReactNode;
  headline: string;
  isPlaybackPlaying: boolean;
  playbackDurationSeconds: number;
  playbackPositionSeconds: number;
  waveformBars: readonly number[] | null;
  micFlowSavePromptVisible: boolean;
  micFlowStatus: 'idle' | 'pending' | 'protected' | 'unprotected' | 'save_decision_required';
  onMicFlowSaveDecision: (useSave: boolean) => void;
  onDelete: () => void;
  onDismiss: () => void;
  onPause: () => void;
  onPlay: () => void;
  onSeek: (seconds: number) => void;
  onShare: () => Promise<void>;
  onShareError: (message: string) => void;
  onRetry: () => void;
  prompt: string;
  recordingUri: string;
  reducedMotion: boolean;
  shareChallengeEligible: boolean;
  shareChallengeMode: 'create' | 'reuse';
}) {
  const [deleteConfirmationVisible, setDeleteConfirmationVisible] = useState(false);

  return (
    <>
      <View style={styles.section}>
        <View style={styles.completionHeaderRow}>
          {USE_AUTH_HANDOFF_V2 ? (
            <Pressable
              accessibilityHint="Asks before deleting this recording"
              accessibilityLabel="Delete this Drop"
              accessibilityRole="button"
              onPress={() => setDeleteConfirmationVisible(true)}
              style={styles.completionCloseButton}
              testID="delete-drop-icon">
              <SymbolView fallback={<Text style={styles.deleteIconFallback}>Delete</Text>} name="trash" size={20} tintColor={colors.muted} />
            </Pressable>
          ) : <View />}
          <Pressable
            accessibilityHint="Returns to Today’s Drop and keeps this recording for later."
            accessibilityLabel="Close completed take"
            accessibilityRole="button"
            onPress={onDismiss}
            style={styles.completionCloseButton}
            testID="close-completed-take">
            <Text maxFontSizeMultiplier={1.5} style={styles.completionCloseText}>×</Text>
          </Pressable>
        </View>
        <CompletionMark reducedMotion={reducedMotion} />
        <Text accessibilityRole="header" style={styles.heroTitle}>{headline}</Text>
        <Text style={styles.completionBody}>Drop Saved</Text>
        <Text accessibilityElementsHidden style={styles.recordingMetadata} testID="recording-uri">{recordingUri}</Text>
        <PromptCard prompt={prompt} />
        <View style={styles.actionStack}>
          {/* The primary "Upload & get my Quick Read" action now lives in the floating
              MorphingDropDock's review content (rendered once, near the top-level
              return), so it stays anchored in the same place idle/recording used. */}
          <ChallengeShareAction eligible={shareChallengeEligible} mode={shareChallengeMode} onError={onShareError} onShare={onShare} />
          {USE_AUTH_HANDOFF_V2 ? (
            <PostRecordWaveformPlayer
              bars={waveformBars}
              durationSeconds={playbackDurationSeconds}
              isPlaying={isPlaybackPlaying}
              onPause={onPause}
              onPlay={onPlay}
              onSeek={onSeek}
              positionSeconds={playbackPositionSeconds}
            />
          ) : (
            <ActionButton label={isPlaybackPlaying ? 'Pause' : 'Play Drop'} onPress={isPlaybackPlaying ? onPause : onPlay} secondary />
          )}
          {!deleteConfirmationVisible ? (
            USE_AUTH_HANDOFF_V2 ? (
              <ActionButton label="Retry Drop" onPress={onRetry} secondary />
            ) : (
              <View style={styles.secondaryRow}>
                <ActionButton compact label="Retry Drop" onPress={onRetry} secondary />
                <ActionButton compact label="Delete Drop" onPress={() => setDeleteConfirmationVisible(true)} secondary />
              </View>
            )
          ) : (
            <View accessibilityLabel="Delete Drop confirmation" style={styles.deleteConfirmation}>
              <Text accessibilityRole="header" style={styles.deleteConfirmationTitle}>Delete this Drop?</Text>
              <View style={styles.secondaryRow}>
                <ActionButton compact label="Keep Drop" onPress={() => setDeleteConfirmationVisible(false)} secondary />
                <ActionButton compact label="Delete Drop" onPress={onDelete} />
              </View>
            </View>
          )}
        </View>
        {flowCard}
        {/* The floating MorphingDropDock renders as an absolutely-positioned
            sibling outside this screen's scroll view (see the top-level
            return), so it never reserves its own space in the normal
            layout flow. This screen's own content is tall enough to reach
            the bottom of the viewport, where the dock would otherwise
            visually sit on top of it — this spacer reserves the dock's own
            footprint, plus extra clearance (shorter devices/content mixes
            can still land "Retry Drop"/"Delete Drop" right at that edge)
            so the real last content always stays fully clear of it. */}
        <View style={{ height: DOCK_FOOTPRINT_HEIGHT + spacing.lg + 88 }} />
      </View>
      <MicFlowSavePrompt
        disabled={micFlowStatus === 'pending'}
        onDecision={onMicFlowSaveDecision}
        visible={micFlowSavePromptVisible}
      />
    </>
  );
}

function MicFlowSavePrompt({
  disabled,
  onDecision,
  visible,
}: {
  disabled: boolean;
  onDecision: (useSave: boolean) => void;
  visible: boolean;
}) {
  return (
    <Modal accessibilityViewIsModal animationType="slide" onRequestClose={() => undefined} transparent visible={visible}>
      <View style={styles.savePromptBackdrop}>
        <View accessibilityLabel="Mic Save decision" style={styles.savePromptSheet}>
          <Text style={styles.eyebrow}>MIC SAVE</Text>
          <Text accessibilityRole="header" style={styles.savePromptTitle}>You missed yesterday.</Text>
          <Text style={styles.savePromptBody}>Use a Mic Save to protect your Flow?</Text>
          <ActionButton disabled={disabled} label={disabled ? 'Protecting your Flow…' : 'Use Mic Save'} large onPress={() => onDecision(true)} />
          <ActionButton disabled={disabled} label="Continue without Save" onPress={() => onDecision(false)} secondary />
        </View>
      </View>
    </Modal>
  );
}

function StatusPanel({
  actionLabel,
  body,
  onAction,
  onSecondaryAction,
  prompt,
  secondaryActionLabel,
  title,
}: {
  actionLabel: string;
  body: string;
  onAction: () => void;
  onSecondaryAction?: () => void;
  prompt: string;
  secondaryActionLabel?: string;
  title: string;
}) {
  return (
    <View style={styles.centerSection}>
      <Text accessibilityRole="header" style={styles.sectionTitle}>{title}</Text>
      <Text style={styles.centerPrompt}>{prompt}</Text>
      <Text style={styles.errorText}>{body}</Text>
      <ActionButton label={actionLabel} large onPress={onAction} />
      {secondaryActionLabel && onSecondaryAction && <ActionButton label={secondaryActionLabel} onPress={onSecondaryAction} secondary />}
    </View>
  );
}

function quickReadAudioExtension(uri: string | null): 'm4a' | 'mp4' | 'webm' | 'wav' | 'ogg' {
  const extension = uri?.split('?')[0].split('.').pop()?.toLowerCase();
  if (extension === 'm4a' || extension === 'mp4' || extension === 'webm' || extension === 'wav' || extension === 'ogg') {
    return extension;
  }
  return detectWebRecordingMimeType()?.includes('mp4') ? 'mp4' : 'webm';
}

const styles = StyleSheet.create({
  // Wraps whichever of this component's mutually-exclusive screen branches is
  // currently mounted, so `screenSnapshotRootRef` always points at "the real
  // screen on screen right now" for SolariTransitionOverlay to snapshot —
  // see screen-snapshot-root.ts.
  screenSnapshotRoot: { flex: 1 },
  experienceGrid: { gap: spacing.xxl },
  experienceGridWide: { alignItems: 'flex-start', flexDirection: 'row', gap: spacing.xxxl },
  primaryColumn: { flex: 1, gap: spacing.xxl, minWidth: 0 },
  // On iPad the main column is a centered, phone-proportioned strip rather than a stretched canvas.
  tabletColumn: { alignSelf: 'center', maxWidth: 560, width: '100%' },
  flowColumn: { flexShrink: 0, width: 340 },
  flowColumnStacked: { width: '100%' },
  flowStack: { gap: spacing.md, width: '100%' },
  section: { gap: spacing.xl },
  // With the floating idle dock gone from this screen, its content would
  // otherwise cluster at the top with empty space below — fill:1 + a
  // generous, evenly-distributed gap brings each element further down the
  // screen instead, matching the enlarged PromptCard/DurationPicker/CTA above.
  durationSection: { flex: 1, gap: spacing.xxl, justifyContent: 'space-around' },
  centerSection: { alignItems: 'center', gap: spacing.xl, justifyContent: 'center', paddingVertical: spacing.xxxl },
  eyebrow: { color: colors.coral, ...typography.eyebrow },
  deleteIconFallback: { color: colors.muted, fontSize: 13, fontWeight: '700' },
  stageSection: { alignItems: 'center', gap: spacing.xl, justifyContent: 'center', paddingVertical: spacing.xxl },
  stagePrompt: { color: colors.stageText, fontFamily: typography.displayFamily, fontSize: 22, lineHeight: 28, textAlign: 'center' },
  onAirPill: { alignItems: 'center', backgroundColor: 'rgba(248,245,238,0.1)', borderRadius: radii.pill, flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  onAirDot: { backgroundColor: colors.live, borderRadius: 4, height: 8, width: 8 },
  onAirDotPaused: { backgroundColor: 'rgba(248,245,238,0.45)' },
  onAirText: { color: colors.stageText, ...typography.eyebrow },
  boardHousing: { backgroundColor: colors.boardChassis, borderRadius: 14, overflow: 'hidden' },
  boardBezelBar: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: spacing.md, paddingTop: spacing.sm },
  boardBezelLabel: { color: '#94A3B8', flexShrink: 1, ...typography.eyebrow },
  newDropPill: { alignItems: 'center', backgroundColor: '#1E273B', borderColor: 'rgba(255,255,255,0.12)', borderRadius: radii.pill, borderWidth: 1, justifyContent: 'center', minHeight: 36, paddingHorizontal: spacing.md },
  newDropPillPressed: { opacity: 0.7 },
  newDropPillText: { color: '#E2E8F0', fontSize: 12, fontWeight: '700' },
  packsCard: { alignItems: 'center', backgroundColor: colors.surface, borderColor: colors.border, borderRadius: 16, borderWidth: 1, flexDirection: 'row', gap: spacing.md, minHeight: 64, paddingHorizontal: spacing.lg, ...shadows.card },
  packsCardPressed: { opacity: 0.8 },
  packsAccent: { backgroundColor: colors.flow, borderRadius: 3, height: 32, width: 5 },
  packsCopy: { flex: 1 },
  packsTitle: { color: colors.ink, fontFamily: typography.displayFamily, fontSize: 18, fontWeight: '700' },
  packsSubtitle: { color: colors.muted, fontSize: 13, marginTop: 2 },
  packsChevron: { color: colors.muted, fontSize: 28 },
  heroTitle: { color: colors.inkStrong, fontFamily: typography.displayFamily, letterSpacing: -1, ...typography.displayLarge },
  packPracticeLabel: { color: colors.coral, fontSize: 13, fontWeight: '900', letterSpacing: 0.7, textTransform: 'uppercase' },
  sectionTitle: { color: colors.inkStrong, fontFamily: typography.displayFamily, ...typography.displayMedium },
  lockedTakeNote: { color: colors.coral, ...typography.eyebrow },
  practiceCueCard: { backgroundColor: colors.surfaceMuted, borderRadius: radii.md, padding: spacing.md },
  practiceCueText: { color: colors.ink, fontSize: 15, lineHeight: 21 },
  inlineNotice: { backgroundColor: colors.dangerSoft, borderRadius: radii.md, gap: spacing.md, padding: spacing.lg },
  inlineNoticeText: { color: colors.danger, fontSize: 14, lineHeight: 21 },
  retainedFileStack: { paddingTop: spacing.sm, position: 'relative' },
  retainedFileBack: { backgroundColor: colors.surfaceMuted, borderColor: colors.border, borderRadius: radii.md, borderWidth: 1, height: 74, left: spacing.md, position: 'absolute', right: spacing.md, top: 0, transform: [{ rotate: '-1.5deg' }] },
  retainedFileFront: { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radii.md, borderWidth: 1, gap: spacing.md, padding: spacing.lg },
  retainedFileKicker: { color: colors.coral, ...typography.eyebrow },
  centerPrompt: { color: colors.muted, fontFamily: typography.displayFamily, fontSize: 21, lineHeight: 29, maxWidth: 560, textAlign: 'center' },
  completionHeaderRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  completionCloseButton: { alignItems: 'center', borderRadius: radii.pill, justifyContent: 'center', minHeight: 48, minWidth: 48 },
  completionCloseText: { color: colors.ink, fontSize: 34, fontWeight: '300', lineHeight: 38 },
  completionBody: { color: colors.muted, ...typography.body },
  completionMeta: { color: colors.muted, fontSize: 13 },
  actionStack: { gap: spacing.md },
  deleteConfirmation: { backgroundColor: colors.dangerSoft, borderRadius: radii.md, gap: spacing.md, padding: spacing.lg },
  deleteConfirmationTitle: { color: colors.inkStrong, ...typography.title },
  pausedControlColumn: { alignItems: 'stretch', maxWidth: 360, minWidth: 260, width: '100%' },
  secondaryRow: { flexDirection: 'row', gap: spacing.md },
  errorText: { color: colors.danger, fontSize: 15, lineHeight: 23, textAlign: 'center' },
  recordingMetadata: { height: 0, opacity: 0, width: 0 },
  recoveryBanner: { backgroundColor: colors.surfaceMuted, borderRadius: radii.md, gap: spacing.md, padding: spacing.lg },
  recoveryBannerText: { color: colors.ink, fontSize: 14, lineHeight: 20 },
  savePromptBackdrop: { backgroundColor: 'rgba(8, 31, 51, 0.58)', flex: 1, justifyContent: 'flex-end' },
  savePromptSheet: { backgroundColor: colors.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, gap: spacing.lg, padding: spacing.xxl, paddingBottom: spacing.jumbo },
  savePromptTitle: { color: colors.inkStrong, fontFamily: typography.displayFamily, ...typography.displayMedium },
  savePromptBody: { color: colors.muted, fontSize: 17, lineHeight: 25 },
});
