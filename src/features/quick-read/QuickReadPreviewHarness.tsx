import { useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';

import { QuickReadFlow } from './QuickReadFlow';
import { mockCompareTakeTwo, mockStartQuickRead, mockStartQuickReadFailure } from './quick-read-preview-mock';

/**
 * Dev-only replacement for the old `scripts/ui-preview` harness (see
 * `docs/decision-log.md`): drives the real, production `QuickReadFlow` —
 * loader, stage announcements, result reveal, score card morph, all of
 * it — with `quick-read-preview-mock.ts`'s canned runner instead of a real
 * Edge Function call, so the load and result animations can be replayed on
 * demand without an RPC or spending one of the day's 3 real Quick Reads.
 *
 * Purely URL-driven (no on-screen toolbar): `QuickReadFlow` renders itself
 * as a native `<Modal>`, which presents in its own window above everything
 * else on this screen — an in-app "Replay" button sitting beside it in the
 * component tree would be permanently covered and untappable the instant
 * `autoStart` fires. Re-triggering the deep link is what replays it instead:
 *
 *   xcrun simctl openurl <udid> "micdrop://?preview=quickread"
 *   xcrun simctl openurl <udid> "micdrop://?preview=quickread&mode=failure"
 *   xcrun simctl openurl <udid> "micdrop://?preview=quickread&reducedMotion=1"
 *   xcrun simctl openurl <udid> "micdrop://?preview=quickread&takeTwo=1"
 *
 * Each open is a fresh navigation to the same `/` route with new params, so
 * `takeId` (seeded from the current timestamp on every mount) is always new
 * — satisfying `QuickReadFlow`'s own `stepTakeId === takeId` staleness
 * guard, the same thing a "Replay" tap would otherwise need to do. The
 * real "Close" button (top right, already part of `QuickReadFlow` itself)
 * exits back to the app's normal `/` state.
 *
 * Reached via `?preview=quickread` on the app's own `/` route (same
 * convention as the old `?screen=meter`) — never a route of its own, and
 * gated behind `__DEV__` at the call site in `src/app/index.tsx`.
 */
export function QuickReadPreviewHarness() {
  const router = useRouter();
  const { mode, reducedMotion, takeTwo } = useLocalSearchParams<{ mode?: string; reducedMotion?: string; takeTwo?: string }>();
  const isFailureMode = mode === 'failure';
  const previewReducedMotion = reducedMotion === '1' || reducedMotion === 'true';
  // `&takeTwo=1` drives the Take Two comparison view too, via its own
  // mocked service call — see `__previewCompare` on `QuickReadFlow` and
  // `mockCompareTakeTwo` below. The baseline run id just needs to be
  // non-null to trigger the comparison branch; the mock ignores its value.
  const showTakeTwo = takeTwo === '1' || takeTwo === 'true';
  // Seeded once per mount (a fresh deep-link navigation), not per render —
  // `QuickReadFlow` relies on this staying stable across its own re-renders
  // (score reveal, expand/collapse, etc.) within the same preview session.
  const [takeId] = useState(() => `preview-take-${Date.now()}`);

  return (
    <QuickReadFlow
      __previewCompare={showTakeTwo ? mockCompareTakeTwo : undefined}
      __previewRunner={isFailureMode ? mockStartQuickReadFailure : mockStartQuickRead}
      attemptId="preview-attempt"
      audioExtension="m4a"
      audioUri="preview://mock-audio.m4a"
      autoStart
      category="Would You Rather"
      idempotencyKey={`preview-idempotency-${takeId}`}
      onClose={() => router.replace('/')}
      prompt="Would you rather have a photographic memory or be able to speak every language fluently?"
      reducedMotion={previewReducedMotion}
      takeId={takeId}
      takeTwoBaselineRunId={showTakeTwo ? 'preview-run-baseline' : null}
      visible
    />
  );
}
