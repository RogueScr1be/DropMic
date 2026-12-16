import { useCallback, useEffect, useRef, useState } from 'react';
import { Linking, Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Reanimated, { Extrapolation, interpolate, runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';

import { isCurrentTake } from './attempt-identity';
import { calculateDropScore } from './drop-score';
import { canOfferPracticeFix } from './practice-fix-journey';
import { hasVerifiedFix, planResultCtas } from './practice-fix';
import { ScoreReveal, type ScoreDimension } from './ScoreReveal';
import { TakeSelector, type TakeSelectorModel } from './TakeSelector';
import { TakeTwoCompare } from './TakeTwoCompare';
import { startQuickRead, type QuickReadProcessingStage } from './quick-read-service';
import { compareTakeTwo } from './take-two-service';
import type { TakeTwoComparison } from '../../../supabase/functions/_shared/take-two';
import { getPlusDisplayEligibility, subscribeToPlusDisplaySession } from '@/features/billing/plus-display';
import { trackEvent } from '@/features/analytics/analytics';
import { createChallenge } from '@/features/challenge/challenge-service';
import { shareDropCard } from '@/features/share/share-service';
import { DropMicLiquidLoader } from '@/ui/DropMicLiquidLoader';
import { colors, radii, spacing, typography } from '@/ui/theme';
import type { QuickReadResult } from '../../../supabase/functions/_shared/quick-read-contract';
import { RUBRIC_ANCHORS, RUBRIC_DIMENSIONS, type RubricDimension } from '../../../supabase/functions/_shared/dropmic-rubric';

type QuickReadStep = 'consent' | 'processing' | 'result' | 'error';

/**
 * A reasonable approximate height for the collapsed Hero card's pre-expand
 * morph origin, used only as a fallback until `measureInWindow` reports the
 * real on-screen rect (see `expandScoreCard` below) — the card's real height
 * is content-driven (it now also shows the full prompt), not fixed.
 */
const HERO_CARD_FALLBACK_HEIGHT = 200;

export function QuickReadFlow({
  attemptId,
  autoStart = false,
  audioExtension,
  audioUri,
  idempotencyKey,
  onClose,
  onShow,
  onOpenPlus,
  onPracticeFix,
  onTakeTwo,
  category,
  prompt,
  reducedMotion = false,
  takeSelector = null,
  takeTwoBaselineRunId = null,
  takeId,
  visible,
  __previewRunner,
  __previewCompare,
}: {
  attemptId: string | null;
  autoStart?: boolean;
  audioExtension: 'm4a' | 'mp4' | 'webm' | 'wav' | 'ogg';
  audioUri: string | null;
  idempotencyKey: string;
  onClose: (options?: { preserveTakeTwoBaseline?: boolean }) => void;
  onShow?: () => void;
  onOpenPlus?: () => void;
  /** Free-only unscored continuation, bound to the result's captured take. */
  onPracticeFix?: (cue: string, sourceTakeId: string) => void;
  onTakeTwo?: (baselineRunId: string) => void;
  /** Prompt category from the topic catalog, shown inside the score ring. */
  category?: string | null;
  prompt?: string;
  reducedMotion?: boolean;
  /** Owner-scoped saved-take playback for the Take Two comparison (view data only). */
  takeSelector?: TakeSelectorModel | null;
  takeTwoBaselineRunId?: string | null;
  takeId: string;
  visible: boolean;
  /**
   * Dev/preview-only substitute for `startQuickRead` — same signature, so the
   * entire rest of this component (loader, stage announcements, result
   * reveal, score card) runs completely unmodified. Never set outside
   * `QuickReadPreviewHarness`; production call sites never pass this.
   */
  __previewRunner?: typeof startQuickRead;
  /**
   * Dev/preview-only substitute for `compareTakeTwo` — same signature as the
   * real service call, so `TakeTwoCompare` renders from whatever comparison
   * it resolves with, completely unmodified. Never set outside
   * `QuickReadPreviewHarness`; production call sites never pass this.
   */
  __previewCompare?: typeof compareTakeTwo;
}) {
  const insets = useSafeAreaInsets();
  const { height: screenHeight, width: screenWidth } = useWindowDimensions();
  const [step, setStep] = useState<QuickReadStep>('consent');
  const [stage, setStage] = useState<QuickReadProcessingStage>('preparing');
  // Flips true the instant the real result has arrived, while `step` stays
  // 'processing' — the SAME loader instance keeps running (not a different
  // step/remount), so its own continuous wave clock carries straight through
  // into the ready surge rather than restarting. `pendingRevealRef` holds
  // the exact stale-request guard captured at the moment the result arrived,
  // so a late reveal-complete callback (e.g. the app was backgrounded mid
  // surge) still respects a newer request/owner/take change in the meantime.
  const [resultReady, setResultReady] = useState(false);
  const pendingRevealRef = useRef<() => void>(() => {});
  // Same pattern as `resultReady`/`pendingRevealRef` above, for the failure
  // path: `step` stays 'processing' long enough for the SAME loader to
  // drain cleanly (rather than hard-cutting to the retry card) before
  // `pendingErrorRevealRef`'s callback — re-checked against staleness —
  // flips `step` to 'error'.
  const [didFail, setDidFail] = useState(false);
  const pendingErrorRevealRef = useRef<() => void>(() => {});
  const [result, setResult] = useState<QuickReadResult | null>(null);
  const [runId, setRunId] = useState<string | null>(null);
  // The score card lives two ways: an always-inline compact card (scrolls
  // with the rest of the result content) and, only while expanding/expanded/
  // collapsing, a true full-screen overlay morphed from that compact card's
  // own measured on-screen rect — see ExpandedScoreOverlay below. A fresh
  // result always starts collapsed, regardless of how a prior one was left.
  const [scoreCardExpanded, setScoreCardExpanded] = useState(false);
  const [scoreOverlayMounted, setScoreOverlayMounted] = useState(false);
  const [scoreCardOrigin, setScoreCardOrigin] = useState<{ height: number; width: number; x: number; y: number }>({ height: HERO_CARD_FALLBACK_HEIGHT, width: screenWidth - spacing.xxl * 2, x: spacing.xxl, y: 0 });
  const scoreExpandProgress = useSharedValue(0);
  const compactScoreCardRef = useRef<View>(null);
  const [comparison, setComparison] = useState<TakeTwoComparison | null>(null);
  const [comparisonError, setComparisonError] = useState<string | null>(null);
  const [plusEligible, setPlusEligible] = useState(false);
  const [plusEligibilityResolved, setPlusEligibilityResolved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [manualRetryUsed, setManualRetryUsed] = useState(false);
  const [manualRetryAvailable, setManualRetryAvailable] = useState(false);
  const [retryStatusUnknown, setRetryStatusUnknown] = useState(false);
  const [stepTakeId, setStepTakeId] = useState(takeId);
  const activeTakeId = useRef(takeId);
  const requestGeneration = useRef(0);
  const runInFlight = useRef(false);
  const autoStartHandled = useRef(false);
  const takeTwoInFlight = useRef(false);
  const practiceFixInFlight = useRef(false);
  const shareInFlight = useRef(false);
  const onCloseRef = useRef(onClose);
  const sessionIdentity = useRef<{ initialized: boolean; userId: string | null }>({ initialized: false, userId: null });
  // Mirrors sessionIdentity.current.initialized as reactive state, purely so
  // the autoStart effect below can re-run once the owner becomes known — a
  // ref alone gives it nothing to react to.
  const [ownerConfirmed, setOwnerConfirmed] = useState(false);
  const [backendAvailable, setBackendAvailable] = useState(true);
  const nativeShownRef = useRef(false);
  const [nativeShowVersion, setNativeShowVersion] = useState(0);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    activeTakeId.current = takeId;
    requestGeneration.current += 1;
    runInFlight.current = false;
    autoStartHandled.current = false;
    takeTwoInFlight.current = false;
    return () => {
      requestGeneration.current += 1;
      runInFlight.current = false;
    };
  }, [takeId]);

  useEffect(() => subscribeToPlusDisplaySession((userId) => {
    if (!sessionIdentity.current.initialized) {
      sessionIdentity.current = { initialized: true, userId };
      setOwnerConfirmed(true);
      return;
    }
    if (sessionIdentity.current.userId === userId) {
      return;
    }
    sessionIdentity.current = { initialized: true, userId };
    requestGeneration.current += 1;
    runInFlight.current = false;
    takeTwoInFlight.current = false;
    setResult(null);
    setRunId(null);
    setStep('consent');
    setPlusEligible(false);
    setPlusEligibilityResolved(false);
    setComparison(null);
    setComparisonError(null);
    onCloseRef.current();
  }, () => setBackendAvailable(false)), []);

  const currentStep = stepTakeId === takeId ? step : 'consent';
  // Cross-dissolves the sheet (consent/error/result) in whenever it's reached
  // from the full-screen loader, instead of a hard cut the instant the liquid
  // surge finishes. Reset to 0 the moment `processing` starts again (e.g. a
  // Take Two's second read), so the very next arrival fades in again too.
  const backdropOpacity = useSharedValue(currentStep === 'processing' ? 0 : 1);
  useEffect(() => {
    if (currentStep === 'processing') {
      backdropOpacity.value = 0;
    } else {
      backdropOpacity.value = reducedMotion ? 1 : withTiming(1, { duration: 260 });
    }
  }, [backdropOpacity, currentStep, reducedMotion]);
  const backdropStyle = useAnimatedStyle(() => ({ opacity: backdropOpacity.value }));
  const currentStage = stepTakeId === takeId ? stage : undefined;
  const currentResultReady = stepTakeId === takeId ? resultReady : false;
  const currentDidFail = stepTakeId === takeId ? didFail : false;
  const currentResult = stepTakeId === takeId ? result : null;
  const currentError = stepTakeId === takeId ? error : null;
  const currentRunId = stepTakeId === takeId ? runId : null;
  const currentComparison = stepTakeId === takeId ? comparison : null;
  const currentComparisonError = stepTakeId === takeId ? comparisonError : null;
  const currentErrorCode = stepTakeId === takeId ? errorCode : null;
  const currentManualRetryUsed = stepTakeId === takeId ? manualRetryUsed : false;
  const currentManualRetryAvailable = stepTakeId === takeId ? manualRetryAvailable : false;
  const currentRetryStatusUnknown = stepTakeId === takeId ? retryStatusUnknown : false;
  // One shared Drop Score per result; the panel and share card both consume it.
  const currentDropScore = currentResult ? calculateDropScore(currentResult) : null;

  // Drives the morph between the inline compact card and the full-screen
  // overlay — purely synchronizing `scoreExpandProgress` with
  // `scoreCardExpanded`. Mounting/unmounting the overlay itself is handled
  // by the plain event handlers below (`expandScoreCard`/`collapseScoreCard`)
  // and, for the animated collapse, the spring's own completion callback —
  // never a synchronous setState call from inside this effect's own body.
  useEffect(() => {
    if (reducedMotion) {
      scoreExpandProgress.value = scoreCardExpanded ? 1 : 0;
      return;
    }
    scoreExpandProgress.value = withSpring(
      scoreCardExpanded ? 1 : 0,
      { damping: 26, mass: 0.9, stiffness: 280 },
      (finished) => {
        if (finished && !scoreCardExpanded) {
          runOnJS(setScoreOverlayMounted)(false);
        }
      },
    );
    // `scoreExpandProgress` is a Reanimated shared value — stable across
    // renders by construction, so it's deliberately left out here (the same
    // convention this file already applies to its refs).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reducedMotion, scoreCardExpanded]);

  const expandScoreCard = () => {
    // Expanding never waits on a successful measurement — on a real device
    // the callback below refines the exact on-screen rect to morph from
    // (almost always well before the spring's own first frame paints), but
    // if a ref is ever unavailable (e.g. a test renderer with no native
    // backing), the card still expands, just from the reasonable fallback
    // rect already in state, rather than never expanding at all.
    setScoreCardExpanded(true);
    setScoreOverlayMounted(true);
    compactScoreCardRef.current?.measureInWindow((x, y, width, height) => {
      if (width > 0 && height > 0) {
        setScoreCardOrigin({ height, width, x, y });
      }
    });
  };

  const collapseScoreCard = () => {
    setScoreCardExpanded(false);
    if (reducedMotion) {
      // No spring to wait for — its own completion callback (above) is what
      // normally clears this once the real collapse animation finishes.
      setScoreOverlayMounted(false);
    }
  };

  const close = (preserveTakeTwoBaseline = Boolean(takeTwoBaselineRunId && (currentStep === 'error' || currentComparisonError))) => {
    requestGeneration.current += 1;
    runInFlight.current = false;
    setStepTakeId(takeId);
    setStep('consent');
    setResult(null);
    setRunId(null);
    setComparison(null);
    setComparisonError(null);
    setError(null);
    setErrorCode(null);
    setManualRetryUsed(false);
    setManualRetryAvailable(false);
    setRetryStatusUnknown(false);
    // run() resets these two at its own start, but close() never did, leaving
    // a failed run's stage/didFail stale under the now-'consent' step.
    setStage('preparing');
    setDidFail(false);
    setPlusEligible(false);
    setPlusEligibilityResolved(false);
    // `scoreExpandProgress` itself isn't set directly here — the effect
    // watching `scoreCardExpanded` already resets it reactively (instantly,
    // since the modal is closing regardless of whether that reset springs
    // or snaps), without needing a second, imperative write from this plain
    // handler to the same Reanimated shared value.
    setScoreCardExpanded(false);
    setScoreOverlayMounted(false);
    onClose({ preserveTakeTwoBaseline });
  };

  const run = useCallback(async (retryFailed = false) => {
    if (runInFlight.current) {
      return;
    }
    if (!backendAvailable) {
      setStepTakeId(takeId);
      setError('Quick Read is not configured yet. Your recording remains on this device.');
      setErrorCode('not_configured');
      setManualRetryAvailable(false);
      setRetryStatusUnknown(false);
      setStep('error');
      return;
    }
    if (!sessionIdentity.current.initialized) {
      // The owner (anonymous or signed-in) must be confirmed before a request
      // starts — starting earlier would capture no owner baseline at all for
      // isStaleRequest() below, leaving that request with zero owner
      // protection for its entire lifetime. A silent no-op here matches the
      // existing runInFlight guard just above; the autoStart effect retries
      // once the owner is confirmed, and a manual tap can simply be repeated.
      return;
    }
    if (!attemptId || !audioUri) {
      setError('The completed take is not ready for Quick Read.');
      setStep('error');
      return;
    }
    const requestTakeId = takeId;
    const requestId = ++requestGeneration.current;
    // Captured once at request start; an owner change mid-request also bumps
    // requestGeneration via the subscribeToPlusDisplaySession effect below, but
    // checking it directly here closes any timing gap between that effect
    // running and a callback firing — a stale callback must never move the
    // visible stage or result, regardless of which guard catches it first.
    const requestOwnerKnown = sessionIdentity.current.initialized;
    const requestOwnerId = sessionIdentity.current.userId;
    const isStaleRequest = () => requestGeneration.current !== requestId
      || !isCurrentTake(requestTakeId, activeTakeId.current)
      || (requestOwnerKnown && sessionIdentity.current.userId !== requestOwnerId);
    runInFlight.current = true;
    setStepTakeId(takeId);
    setResult(null);
    setRunId(null);
    setComparison(null);
    setComparisonError(null);
    setPlusEligible(false);
    setPlusEligibilityResolved(false);
    // Same reasoning as `close()`'s own reset above: the effect watching
    // `scoreCardExpanded` resets `scoreExpandProgress` reactively on its own.
    setScoreCardExpanded(false);
    setScoreOverlayMounted(false);
    setError(null);
    setErrorCode(null);
    setManualRetryAvailable(false);
    setRetryStatusUnknown(false);
    if (!retryFailed) setManualRetryUsed(false);
    setStep('processing');
    setStage('preparing');
    setResultReady(false);
    setDidFail(false);
    void trackEvent('quick_read_requested', { dedupeKey: `quick-read-requested:${requestTakeId}` });
    try {
      const runner = __previewRunner ?? startQuickRead;
      const response = await runner({
        attemptId,
        audioUri,
        audioExtension,
        idempotencyKey,
        retryFailed,
        onStage: (nextStage) => {
          if (!isStaleRequest()) {
            // Bail out on an unchanged stage so a duplicate report never
            // re-triggers the VoiceOver live-region announcement.
            setStage((current) => (current === nextStage ? current : nextStage));
          }
        },
      });
      if (isStaleRequest()) {
        return;
      }
      runInFlight.current = false;
      setResult(response.result);
      setRunId(response.runId);
      if (takeTwoBaselineRunId) {
        try {
          setStage('comparing');
          const compare = __previewCompare ?? compareTakeTwo;
          const takeTwo = await compare({ baselineRunId: takeTwoBaselineRunId, followUpRunId: response.runId });
          if (isStaleRequest()) {
            return;
          }
          setComparison(takeTwo);
          setComparisonError(null);
        } catch (comparisonFailure) {
          if (isStaleRequest()) {
            return;
          }
          const message = comparisonFailure instanceof Error
            ? comparisonFailure.message
            : 'Take Two could not finish. Your Quick Read is saved.';
          setComparisonError(message);
        }
      }
      const eligibilityRequestId = requestGeneration.current;
      void getPlusDisplayEligibility().then((eligible) => {
        if (requestGeneration.current === eligibilityRequestId && isCurrentTake(requestTakeId, activeTakeId.current)) {
          setPlusEligible(eligible);
          setPlusEligibilityResolved(true);
        }
      }).catch(() => {
        if (requestGeneration.current === eligibilityRequestId && isCurrentTake(requestTakeId, activeTakeId.current)) {
          setPlusEligible(false);
          setPlusEligibilityResolved(true);
        }
      });
      // No Solari curtain here: this modal renders in a separate native window
      // (see the <Modal> below), which SolariTransitionOverlay's shared
      // snapshot-target ref cannot see — it would capture whatever is behind the
      // modal, not the modal's own content. `step` stays 'processing' a moment
      // longer: DropMicLiquidLoader's own surge-to-full animation plays first
      // (truthful — the fill only ever claims "done" once it actually is), and
      // only its `onRevealComplete` callback (captured below, re-checked against
      // this exact request) flips `step` to 'result'. ScoreReveal still provides
      // its own self-contained reveal animation from that point on.
      void trackEvent('quick_read_completed', { dedupeKey: `quick-read-completed:${requestTakeId}` });
      if (!isStaleRequest()) {
        pendingRevealRef.current = () => {
          if (!isStaleRequest()) {
            setStep('result');
          }
        };
        setResultReady(true);
      }
    } catch (runError) {
      if (isStaleRequest()) {
        return;
      }
      runInFlight.current = false;
      setError(runError instanceof Error ? runError.message : "Quick Read couldn't finish.");
      const candidateErrorCode = runError && typeof runError === 'object' && 'code' in runError
        ? (runError as { code?: unknown }).code
        : undefined;
      setErrorCode(typeof candidateErrorCode === 'string' ? candidateErrorCode : 'quick_read_failed');
      const retryAvailable = runError && typeof runError === 'object' && 'retryAvailable' in runError
        ? (runError as { retryAvailable?: unknown }).retryAvailable === true
        : false;
      setManualRetryAvailable(retryAvailable);
      const retryMayNeedStatusCheck = runError && typeof runError === 'object' && 'retryStatusUnknown' in runError
        ? (runError as { retryStatusUnknown?: unknown }).retryStatusUnknown === true
        : retryFailed && candidateErrorCode === 'processing';
      setRetryStatusUnknown(retryMayNeedStatusCheck);
      // `step` stays 'processing' a moment longer here too — DropMicLiquidLoader
      // drains cleanly first (see the comment by `pendingErrorRevealRef`'s
      // declaration), and only its `onDrainComplete` flips `step` to 'error'.
      pendingErrorRevealRef.current = () => {
        if (!isStaleRequest()) {
          setStep('error');
        }
      };
      setDidFail(true);
      void trackEvent('quick_read_failed', { dedupeKey: `quick-read-failed:${requestTakeId}` });
    }
  }, [__previewCompare, __previewRunner, audioExtension, attemptId, audioUri, backendAvailable, idempotencyKey, takeId, takeTwoBaselineRunId]);

  useEffect(() => {
    if (!visible) {
      autoStartHandled.current = false;
      nativeShownRef.current = false;
      return;
    }
    if (!autoStart || !nativeShownRef.current || autoStartHandled.current || (!ownerConfirmed && backendAvailable)) {
      return;
    }
    autoStartHandled.current = true;
    void run();
  }, [autoStart, backendAvailable, nativeShowVersion, ownerConfirmed, run, visible]);

  const startTakeTwo = () => {
    if (!currentRunId || !onTakeTwo || takeTwoInFlight.current) {
      return;
    }
    takeTwoInFlight.current = true;
    requestGeneration.current += 1;
    onTakeTwo(currentRunId);
  };

  const startPracticeFix = () => {
    if (!currentResult || !hasVerifiedFix(currentResult.nextDrill) || !onPracticeFix || practiceFixInFlight.current) {
      return;
    }
    practiceFixInFlight.current = true;
    requestGeneration.current += 1;
    onPracticeFix(currentResult.nextDrill, takeId);
  };

  const shareResult = async () => {
    if (!currentResult || !prompt || shareInFlight.current) return;
    shareInFlight.current = true;
    try {
      if (!attemptId) {
        setError('Finish account setup before sharing this challenge.');
        return;
      }
      const challenge = await createChallenge({ attemptId, prompt, durationSeconds: 30 });
      await shareDropCard({
        challengeUrl: challenge.url,
        dropScore: currentDropScore,
        prompt,
      });
    } catch (shareError) {
      setError(shareError instanceof Error ? shareError.message : 'The share card could not be prepared.');
    } finally {
      shareInFlight.current = false;
    }
  };

  return (
    <Modal
      accessibilityViewIsModal
      animationType="slide"
      onRequestClose={() => close()}
      onShow={() => {
        nativeShownRef.current = true;
        setNativeShowVersion((version) => version + 1);
        onShow?.();
      }}
      transparent
      visible={visible}
    >
      {currentStep === 'processing' ? (
        // A genuine full-screen takeover for the liquid loader — no sheet, no
        // white header bar, edge-to-edge including behind the status bar
        // (light content while this is up; reverts the instant it unmounts).
        <View style={styles.processingRoot} testID="quick-read-processing-root">
          <StatusBar style="light" />
          <DropMicLiquidLoader
            didFail={currentDidFail}
            insetsTop={insets.top}
            isReady={currentResultReady}
            onDrainComplete={() => pendingErrorRevealRef.current()}
            onRevealComplete={() => pendingRevealRef.current()}
            reducedMotion={reducedMotion}
            stage={currentStage}
          />
          <Pressable
            accessibilityLabel="Close Quick Read"
            accessibilityRole="button"
            onPress={() => close()}
            style={[styles.processingClose, { top: insets.top + spacing.sm }]}>
            <Text style={styles.processingCloseText}>Close</Text>
          </Pressable>
        </View>
      ) : (
        <Reanimated.View style={[styles.backdrop, backdropStyle]}>
          {/*
            Full-screen expanded score dashboard needs light status-bar text
            against its navy backdrop; the collapsed sheet below it is light
            cream and wants the system default (dark) back the instant it's
            no longer mounted — not just while fully expanded, since it's
            still covering the status bar partway through the collapse too.
          */}
          <StatusBar style={scoreOverlayMounted ? 'light' : 'dark'} />
          <View style={styles.sheet}>
            <View style={[styles.header, { paddingTop: insets.top + spacing.lg }]}>
              <Text style={styles.kicker}>QUICK READ</Text>
              <Pressable accessibilityLabel="Close Quick Read" accessibilityRole="button" onPress={() => close()} style={styles.close}>
                <Text style={styles.closeText}>Close</Text>
              </Pressable>
            </View>
            <View style={styles.resultLayer}>
            <ScrollView contentContainerStyle={styles.content} style={styles.scrollBody}>
              {currentStep === 'consent' && (
                <>
                  <Text accessibilityRole="header" style={styles.title}>Quick Read</Text>
                  <Text style={styles.body}>Upload your Drop for a prompt-aware read of message effectiveness: Clarity, Structure, Specificity, and Concision. This same base score applies to Free and Plus. It does not assess voice, personality, or delivery. Cloud audio is deleted after analysis; your transcript stays private and is kept for up to 30 days.</Text>
                  <FlowButton label="Upload & get my Quick Read" onPress={() => void run()} />
                  <FlowButton label="Not now" onPress={close} secondary />
                </>
              )}

          {currentStep === 'error' && (
            <>
              <Text accessibilityLabel={takeTwoBaselineRunId ? 'Second Quick Read paused safely.' : 'Quick Read paused safely.'} accessibilityRole="header" style={styles.title}>
                {takeTwoBaselineRunId ? 'Second Quick Read paused safely.' : 'Quick Read paused safely.'}
              </Text>
              <Text style={styles.body}>
                {takeTwoBaselineRunId
                  ? currentRetryStatusUnknown
                    ? 'We could not confirm whether the second Quick Read finished. Your second Drop and first read are still saved. Check the same run before doing anything else.'
                    : `Your second Drop is saved, but its Quick Read did not finish. Your first read is still saved. ${currentManualRetryUsed || currentErrorCode === 'retry_not_available' || !currentManualRetryAvailable ? 'This read cannot be retried right now.' : (currentError ?? 'Retry the second read to compare both takes.')}`
                  : currentError ?? "Quick Read couldn't finish."}
              </Text>
              {takeTwoBaselineRunId && currentRetryStatusUnknown && (
                <FlowButton label="Check Quick Read status" onPress={() => void run(true)} />
              )}
              {currentManualRetryAvailable && !currentManualRetryUsed && currentErrorCode !== 'retry_not_available' && (
                <FlowButton
                  label={takeTwoBaselineRunId ? 'Retry second Quick Read' : 'Try Quick Read again'}
                  onPress={() => {
                    setManualRetryUsed(true);
                    setManualRetryAvailable(false);
                    void run(true);
                  }}
                />
              )}
              {takeTwoBaselineRunId && !currentManualRetryAvailable && !currentRetryStatusUnknown && (
                <>
                  <Text style={styles.noticeBody}>This read can’t be retried. Keep both Drops; your first read is still saved.</Text>
                  <Text
                    accessibilityRole="link"
                    onPress={() => { void Linking.openURL('mailto:support@thedropmic.com?subject=Quick%20Read%20help'); }}
                    style={styles.supportLink}
                  >Contact support</Text>
                </>
              )}
              <FlowButton label={takeTwoBaselineRunId ? 'Keep both Drops' : 'Close'} onPress={() => close(Boolean(takeTwoBaselineRunId))} secondary />
            </>
          )}

          {currentStep === 'result' && currentResult && (
            <>
              {/* One Hero card, not two: this used to be a small "tap to inspect"
                  card immediately followed by a second, separate `<ShareCard>`
                  preview — both navy, both repeating the Drop Score. `ShareCard`
                  was already a pure visual preview (the actual share action
                  builds its own text via `shareDropCard`, never capturing this
                  rendered view — see `shareResult` above), so folding its prompt
                  display into this one tappable hero loses nothing functional. */}
              <Pressable
                accessibilityHint="Expands to show the full Clarity, Structure, Specificity, and Concision breakdown"
                accessibilityLabel="Quick Read score summary"
                accessibilityRole="button"
                onPress={expandScoreCard}
                ref={compactScoreCardRef}
                style={styles.heroCard}
                testID="score-card-collapsed">
                <Text style={styles.heroPrompt}>{prompt ?? 'Your Drop'}</Text>
                <View style={styles.heroDivider} />
                <View style={styles.heroScoreRow}>
                  <View style={styles.compactScoreBadge}>
                    <Text style={styles.compactScoreValue}>{currentDropScore ?? '—'}</Text>
                    {currentDropScore !== null && <Text style={styles.compactScoreUnit}>%</Text>}
                  </View>
                  <View style={styles.compactScoreBody}>
                    <Text numberOfLines={1} style={styles.compactScoreCategory}>{category?.trim() || 'Your Drop'}</Text>
                    <Text style={styles.compactScoreCue}>Inspect breakdown ↗</Text>
                  </View>
                </View>
              </Pressable>
              {currentResult.taskMet === false && <Text accessibilityRole="alert" style={styles.taskNotMet}>Task not met. Your dimension feedback is shown without an overall score.</Text>}
              <FeedbackCard label="WHERE YOU SHINE" text={currentResult.strength} />
              <FeedbackCard label="WHERE YOU NEED WORK" text={currentResult.improvement} />
              <FeedbackCard label="DROP DRILL" text={currentResult.nextDrill} />
              {plusEligible && currentResult.rubricEvidence && currentResult.rubricScores && (
                <RubricEvidenceBreakdown evidence={currentResult.rubricEvidence} scores={currentResult.rubricScores} />
              )}
              {plusEligible && currentResult.rubricVersion && !currentResult.rubricEvidence && (
                <FeedbackCard label="PLUS SCORE DETAILS" text="Verified transcript excerpts are unavailable for this read. Your scores and coaching are still available." />
              )}
              {/* One result-screen CTA hierarchy, governed by a single pure function
                  (practice-fix.ts's planResultCtas) so these three cards can never
                  contradict each other. Free gets a direct, free, unscored
                  continuation tied to its own verified fix ("Practice this fix");
                  Plus keeps the existing scored Take Two instead — never both. */}
              {(() => {
                const ctaPlan = planResultCtas({
                  currentRunId,
                  nextDrill: currentResult.nextDrill,
                  hasTakeTwoBaseline: Boolean(takeTwoBaselineRunId),
                  plusEligibilityResolved,
                  plusEligible,
                });
                const practiceFixAvailable = Boolean(onPracticeFix && canOfferPracticeFix({
                  nextDrill: currentResult.nextDrill,
                  plusEligibilityResolved,
                  plusEligible,
                  takeTwoBaselineRunId,
                }));
                return (
                  <>
                    {ctaPlan.showPracticeFix && practiceFixAvailable && onPracticeFix && (
                      <View accessibilityLabel="Practice this fix" style={styles.takeTwoCard} testID="practice-fix-cta">
                        <Text accessibilityRole="header" style={styles.takeTwoTitle}>Practice This Fix</Text>
                        <Text style={styles.takeTwoBody}>A free, unscored 30-second redo on the same prompt, with one cue to try: “{currentResult.nextDrill}”</Text>
                        <FlowButton label="Practice This Fix" onPress={startPracticeFix} />
                      </View>
                    )}
                    {ctaPlan.showPlusUpsell && onOpenPlus && (
                      <View accessibilityLabel="Go deeper with DropMic Plus" style={styles.takeTwoCard} testID="plus-upsell-cta">
                        <Text accessibilityRole="header" style={styles.takeTwoTitle}>Go Deeper with DropMic Plus</Text>
                        <Text style={styles.takeTwoBody}>
                          {!takeTwoBaselineRunId && currentRunId
                            ? 'Unlock your full Quick Read breakdown and Take Two comparisons.'
                            : 'Unlock your full Quick Read breakdown.'}
                        </Text>
                        <FlowButton label="Unlock DropMic Plus" onPress={onOpenPlus} />
                      </View>
                    )}
                    {ctaPlan.showTakeTwo && (
                      <View accessibilityLabel="Take Two invitation" style={styles.takeTwoCard} testID="take-two-cta">
                        <Text accessibilityRole="header" style={styles.takeTwoTitle}>Take Two</Text>
                        <Text style={styles.takeTwoBody}>Try the same prompt again and compare.</Text>
                        <FlowButton label="Take Two" onPress={startTakeTwo} />
                      </View>
                    )}
                  </>
                );
              })()}
              {takeTwoBaselineRunId && (
                <>
                  <TakeTwoComparisonView
                    comparison={currentComparison}
                    error={currentComparisonError}
                    prompt={prompt ?? 'Your original prompt'}
                    reducedMotion={reducedMotion}
                  />
                  {takeSelector && <TakeSelector model={takeSelector} />}
                </>
              )}
              <FlowButton label="Share Result + Challenge" onPress={() => void shareResult()} secondary />
              <FlowButton label="Done" onPress={close} />
            </>
          )}
            </ScrollView>
            </View>
          </View>
          {scoreOverlayMounted && currentResult && (
            <ExpandedScoreOverlay
              category={category ?? null}
              dimensions={{
                clarity: currentResult.clarity,
                structure: currentResult.structure,
                specificity: currentResult.specificity,
                concision: currentResult.concision,
              }}
              dropScore={currentDropScore}
              expandProgress={scoreExpandProgress}
              insetsBottom={insets.bottom}
              insetsTop={insets.top}
              onCollapse={collapseScoreCard}
              origin={scoreCardOrigin}
              reducedMotion={reducedMotion}
              runId={currentRunId}
              screenHeight={screenHeight}
              screenWidth={screenWidth}
            />
          )}
        </Reanimated.View>
      )}
    </Modal>
  );
}

/**
 * The score card's full-screen takeover: a true independent overlay (sibling
 * of the result sheet, not nested inside its ScrollView) whose geometry
 * morphs — via one continuous `expandProgress` shared value, driven by a
 * critically damped spring — from the compact inline card's own measured
 * on-screen rect (`origin`, captured via `measureInWindow` the instant it was
 * tapped) out to `{0, 0, screenWidth, screenHeight}`. The dimension
 * breakdown fades in only once the card is most of the way open, so it never
 * looks like text crammed into a still-small box.
 */
function ExpandedScoreOverlay({
  category,
  dimensions,
  dropScore,
  expandProgress,
  insetsBottom,
  insetsTop,
  onCollapse,
  origin,
  reducedMotion,
  runId,
  screenHeight,
  screenWidth,
}: {
  category: string | null;
  dimensions: Record<ScoreDimension, number>;
  dropScore: number | null;
  expandProgress: SharedValue<number>;
  insetsBottom: number;
  insetsTop: number;
  onCollapse: () => void;
  origin: { height: number; width: number; x: number; y: number };
  reducedMotion: boolean;
  runId: string | null;
  screenHeight: number;
  screenWidth: number;
}) {
  const cardStyle = useAnimatedStyle(() => {
    const p = expandProgress.value;
    return {
      borderRadius: interpolate(p, [0, 1], [24, 0], Extrapolation.CLAMP),
      height: interpolate(p, [0, 1], [origin.height, screenHeight], Extrapolation.CLAMP),
      left: interpolate(p, [0, 1], [origin.x, 0], Extrapolation.CLAMP),
      opacity: interpolate(p, [0, 0.08, 1], [0, 1, 1], Extrapolation.CLAMP),
      top: interpolate(p, [0, 1], [origin.y, 0], Extrapolation.CLAMP),
      width: interpolate(p, [0, 1], [origin.width, screenWidth], Extrapolation.CLAMP),
    };
  }, [origin, screenHeight, screenWidth]);

  const detailsStyle = useAnimatedStyle(() => ({
    opacity: interpolate(expandProgress.value, [0.4, 1], [0, 1], Extrapolation.CLAMP),
    transform: [{ translateY: interpolate(expandProgress.value, [0.4, 1], [16, 0], Extrapolation.CLAMP) }],
  }));

  return (
    <Reanimated.View style={styles.expandedScoreOverlayRoot} testID="score-card-expanded-overlay">
      <Reanimated.View style={[styles.expandedScoreCard, cardStyle]}>
        <Reanimated.View style={[styles.expandedScoreDetails, detailsStyle]}>
          <Pressable
            accessibilityLabel="Collapse Quick Read score breakdown"
            accessibilityRole="button"
            onPress={onCollapse}
            style={[styles.expandedScoreClose, { top: insetsTop + spacing.sm }]}
            testID="score-card-collapse">
            <Text style={styles.expandedScoreCloseText}>✕</Text>
          </Pressable>
          <ScoreReveal category={category} dimensions={dimensions} dropScore={dropScore} insetsBottom={insetsBottom} insetsTop={insetsTop} reducedMotion={reducedMotion} runId={runId} />
        </Reanimated.View>
      </Reanimated.View>
    </Reanimated.View>
  );
}

function TakeTwoComparisonView({
  comparison,
  error,
  prompt,
  reducedMotion,
}: {
  comparison: TakeTwoComparison | null;
  error: string | null;
  prompt: string;
  reducedMotion: boolean;
}) {
  if (error || !comparison) {
    return (
      <View accessibilityLabel="Take Two comparison unavailable" style={styles.comparisonNotice}>
        <Text style={styles.noticeTitle}>Take Two comparison unavailable</Text>
        <Text accessibilityLiveRegion="polite" style={styles.noticeBody}>{error ?? 'Your completed Quick Read is saved.'}</Text>
      </View>
    );
  }
  return <TakeTwoCompare comparison={comparison} prompt={prompt} reducedMotion={reducedMotion} />;
}

function RubricEvidenceBreakdown({
  evidence,
  scores,
}: {
  evidence: NonNullable<QuickReadResult['rubricEvidence']>;
  scores: NonNullable<QuickReadResult['rubricScores']>;
}) {
  return (
    <View accessibilityLabel="Plus score details with transcript evidence" style={styles.evidenceSection} testID="plus-rubric-evidence">
      <Text accessibilityRole="header" style={styles.evidenceTitle}>PLUS SCORE DETAILS</Text>
      <Text style={styles.evidenceIntro}>The score stays the same. Here are the specific moments and rubric checks behind it.</Text>
      {(Object.keys(RUBRIC_DIMENSIONS) as RubricDimension[]).map((dimension) => {
        const criterionIds = RUBRIC_DIMENSIONS[dimension];
        const earned = criterionIds.reduce((sum, id) => sum + scores[id], 0);
        return (
          <View key={dimension} style={styles.evidenceDimension}>
            <View style={styles.evidenceDimensionHeading}>
              <Text style={styles.evidenceDimensionTitle}>{dimension[0].toUpperCase() + dimension.slice(1)}</Text>
              <Text style={styles.evidencePoints}>{earned}/8</Text>
            </View>
            {criterionIds.map((id) => (
              <View key={id} style={styles.evidenceItem} testID={`rubric-evidence-${id}`}>
                <View style={styles.evidenceItemHeading}>
                  <Text style={styles.evidenceCriterion}>{RUBRIC_ANCHORS[id].name}</Text>
                  <Text style={styles.evidenceScore}>{scores[id]}/2</Text>
                </View>
                <Text style={styles.evidenceExcerpt}>“{evidence[id].excerpt}”</Text>
                <Text style={styles.evidenceRationale}>{evidence[id].rationale}</Text>
              </View>
            ))}
          </View>
        );
      })}
    </View>
  );
}

function FeedbackCard({ label, text }: { label: string; text: string }) {
  return (
    <View style={styles.feedbackCard}>
      <Text style={styles.feedbackLabel}>{label}</Text>
      <Text style={styles.feedbackText}>{text}</Text>
    </View>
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
  // The processing step is an entirely separate top-level branch now (see
  // `processingRoot` below) — `sheet` only ever renders consent/error/result.
  // `sheet`/`resultLayer` are `flex: 1` (always exactly the modal's own full
  // height), not shrink-to-content: a shrink-wrapped `sheet` inside this
  // `justifyContent: 'flex-end'` backdrop has no definite height of its own,
  // so `scrollBody`'s percentage `maxHeight` below has nothing real to
  // resolve against — for long result content (score card + several
  // feedback cards) it silently stopped capping at all, making `sheet`
  // grow taller than the screen and get pushed above y=0 by the flex-end
  // anchor, shoving the "QUICK READ" header behind the status bar. `flex: 1`
  // here gives every ancestor in that percentage's resolution chain a real,
  // screen-bound height, so `scrollBody` reliably scrolls within it instead.
  backdrop: { backgroundColor: colors.overlay, flex: 1, justifyContent: 'flex-end' },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: radii.lg, borderTopRightRadius: radii.lg, flex: 1, overflow: 'hidden' },
  scrollBody: { maxHeight: '92%' },
  // A genuine full-screen takeover: no sheet, no rounded top corners, no
  // white header bar — the liquid loader owns the entire modal, including
  // behind the status bar (see the <StatusBar style="light" /> alongside it).
  processingRoot: { backgroundColor: colors.inkStrong, flex: 1 },
  processingClose: { alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: radii.pill, justifyContent: 'center', minHeight: 40, paddingHorizontal: spacing.lg, position: 'absolute', right: spacing.xl },
  processingCloseText: { color: colors.white, ...typography.label },
  resultLayer: { flex: 1, position: 'relative' },
  content: { gap: spacing.lg, padding: spacing.xxl, paddingBottom: spacing.jumbo + spacing.xs },
  header: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', paddingBottom: spacing.lg, paddingHorizontal: spacing.xxl },
  kicker: { color: colors.coral, ...typography.eyebrow },
  close: { minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.xs },
  // The always-inline Hero card — DropMic's primary theme navy, not the
  // loader's own off-theme charcoal. One unified card (prompt up top, score
  // row below a hairline divider) instead of this score row plus a second,
  // separate `<ShareCard>` preview repeating the same score underneath it.
  // Its full-screen expanded twin (ExpandedScoreOverlay, a true sibling
  // outside this ScrollView entirely) morphs out from this card's own
  // measured on-screen rect.
  heroCard: { backgroundColor: colors.ink, borderRadius: 24, gap: spacing.lg, padding: spacing.xl },
  heroPrompt: { color: colors.white, fontFamily: typography.displayFamily, fontSize: 22, fontWeight: '700', lineHeight: 29 },
  heroDivider: { backgroundColor: 'rgba(255,255,255,0.18)', height: 1 },
  heroScoreRow: { alignItems: 'center', flexDirection: 'row', gap: spacing.md },
  compactScoreBadge: { alignItems: 'center', backgroundColor: colors.inkStrong, borderRadius: radii.pill, height: 64, justifyContent: 'center', width: 64 },
  compactScoreValue: { color: colors.white, fontFamily: typography.displayFamily, fontSize: 22, fontWeight: '700' },
  compactScoreUnit: { color: colors.coral, fontSize: 11, fontWeight: '900', marginTop: -2 },
  compactScoreBody: { flex: 1, gap: 2 },
  compactScoreCategory: { color: colors.white, fontFamily: typography.displayFamily, fontSize: 19, fontWeight: '700' },
  compactScoreCue: { color: 'rgba(255,255,255,0.68)', fontSize: 13, fontWeight: '700' },
  expandedScoreOverlayRoot: { bottom: 0, left: 0, position: 'absolute', right: 0, top: 0 },
  expandedScoreCard: { backgroundColor: colors.ink, overflow: 'hidden', position: 'absolute' },
  // No padding of its own: `ScoreReveal`'s own panel owns all of it (top/
  // bottom clearance computed from `insetsTop`/`insetsBottom`, so it can
  // actually account for the floating ✕ above it and the home indicator
  // below it, which a static padding value here couldn't).
  expandedScoreDetails: { flex: 1 },
  expandedScoreClose: { alignItems: 'center', backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: radii.pill, justifyContent: 'center', minHeight: 44, minWidth: 44, position: 'absolute', right: spacing.xl, zIndex: 2 },
  expandedScoreCloseText: { color: colors.white, fontSize: 18, fontWeight: '900' },
  closeText: { color: colors.muted, ...typography.label },
  title: { color: colors.ink, fontFamily: typography.displayFamily, ...typography.displayMedium },
  body: { color: colors.muted, ...typography.body },
  notice: { backgroundColor: colors.surfaceMuted, borderRadius: radii.md, gap: spacing.sm, padding: spacing.lg },
  noticeTitle: { color: colors.ink, ...typography.label },
  noticeBody: { color: colors.muted, fontSize: 14, lineHeight: 21 },
  supportLink: { color: colors.coral, fontSize: 15, fontWeight: '800', minHeight: 44, paddingVertical: spacing.sm, textDecorationLine: 'underline' },
  center: { gap: spacing.lg, paddingVertical: spacing.jumbo * 1.8 },
  taskNotMet: { color: colors.danger, fontSize: 14, fontWeight: '700', lineHeight: 21 },
  feedbackCard: { backgroundColor: colors.surfaceMuted, borderRadius: radii.md, gap: spacing.sm, padding: spacing.lg },
  feedbackLabel: { color: colors.coral, ...typography.eyebrow },
  feedbackText: { color: colors.ink, fontFamily: typography.displayFamily, fontSize: 20, fontWeight: '600', lineHeight: 27 },
  evidenceSection: { backgroundColor: colors.surfaceMuted, borderColor: colors.border, borderRadius: radii.md, borderWidth: 1, gap: spacing.md, padding: spacing.lg },
  evidenceTitle: { color: colors.coral, ...typography.eyebrow },
  evidenceIntro: { color: colors.muted, fontSize: 14, lineHeight: 21 },
  evidenceDimension: { backgroundColor: colors.surface, borderRadius: radii.sm, gap: spacing.sm, padding: spacing.md },
  evidenceDimensionHeading: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  evidenceDimensionTitle: { color: colors.ink, fontFamily: typography.displayFamily, fontSize: 20, fontWeight: '700' },
  evidencePoints: { color: colors.muted, fontSize: 14, fontWeight: '800' },
  evidenceItem: { borderTopColor: colors.surfaceMuted, borderTopWidth: 1, gap: spacing.xs, paddingTop: spacing.sm },
  evidenceItemHeading: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  evidenceCriterion: { color: colors.ink, flexShrink: 1, fontSize: 14, fontWeight: '800' },
  evidenceScore: { color: colors.muted, fontSize: 13, fontWeight: '900', marginLeft: spacing.sm },
  evidenceExcerpt: { color: colors.ink, fontFamily: typography.displayFamily, fontSize: 15, lineHeight: 21 },
  evidenceRationale: { color: colors.muted, fontSize: 13, lineHeight: 19 },
  takeTwoCard: { backgroundColor: colors.surfaceMuted, borderColor: colors.border, borderRadius: radii.md, borderWidth: 1, gap: spacing.sm + spacing.xs, padding: spacing.lg },
  takeTwoTitle: { color: colors.ink, fontFamily: typography.displayFamily, fontSize: 26, fontWeight: '700', lineHeight: 32 },
  takeTwoBody: { color: colors.muted, fontSize: 15, lineHeight: 22 },
  practiceFixNote: { color: colors.muted, fontSize: 12, fontStyle: 'italic', lineHeight: 17 },
  comparisonNotice: { backgroundColor: colors.dangerSoft, borderRadius: radii.md, gap: spacing.sm, padding: spacing.lg },
  button: { alignItems: 'center', backgroundColor: colors.coral, borderRadius: radii.md, justifyContent: 'center', minHeight: 54, paddingHorizontal: spacing.lg },
  secondaryButton: { backgroundColor: 'transparent', borderColor: colors.border, borderWidth: 1 },
  buttonText: { color: colors.white, fontSize: 15, fontWeight: '900' },
  secondaryButtonText: { color: colors.ink },
  disabled: { opacity: 0.45 },
});
