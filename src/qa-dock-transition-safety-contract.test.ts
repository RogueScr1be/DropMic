import { readFileSync } from 'node:fs';
import { describe, expect, it } from '@jest/globals';

/**
 * Confirms, by direct source inspection, that wiring MorphingDropDock and the
 * Welcome/Quick-Read curtains into src/app/index.tsx did not touch the real
 * recording-domain failure paths (preparation failure, save/persistence failure)
 * and that the dock's own content is built as plain, side-effect-free JSX —
 * nothing beyond the wrapped press handlers a user actually taps.
 *
 * src/app/index.tsx has no render-based test harness in this project (every
 * existing qa7- and qa8- prefixed check for this file is a source-text contract,
 * matching this one), so this is the established way to pin down behavior here.
 */

const appSource = readFileSync('src/app/index.tsx', 'utf8');

describe('dock/transition integration safety contract', () => {
  it('leaves completeRecording\'s persistence-failure path exactly as it was', () => {
    // Both PERSISTENCE_FAILED dispatch sites (the completion catch block, and the
    // manual retry) are untouched literal strings — the integration never added a
    // new failure branch or changed how a save failure is reported.
    expect(appSource).toContain("dispatch({ type: 'PERSISTENCE_FAILED', message });");
    expect(appSource.match(/type: 'PERSISTENCE_FAILED'/g)?.length).toBe(2);
  });

  it('leaves beginRecording\'s own guard untouched', () => {
    expect(appSource).toContain(
      "if (startInFlight.current || recordingState === 'recording' || displayedPhase !== 'duration_selection') {",
    );
  });

  it('leaves stopRecording/resumeRecording/cancelActiveRecording\'s own guards untouched', () => {
    expect(appSource).toContain('if (stopInFlight.current || !isRecordingState(recordingState)) {');
    expect(appSource).toContain("if (stopInFlight.current || recordingState !== 'paused') {");
    expect(appSource).toContain("(currentState.state !== 'paused' && currentState.state !== 'cancelling')");
  });

  it('builds the dock\'s recording/review content as plain JSX, never inside an async handler or effect', () => {
    // No idle content anymore — duration selection no longer shows the dock at
    // all (its own full-width "Let's Go!" button already does the same thing),
    // so dockModeForPhase never produces 'idle' and there is nothing to build here.
    expect(appSource).not.toContain('const idleDockContent =');
    expect(appSource).not.toContain('function IdleDockContent(');

    const recordingStart = appSource.indexOf('const recordingDockContent =');
    const reviewStart = appSource.indexOf('const reviewDockContent =');
    const dockBlockEnd = appSource.indexOf("if (displayedPhase === 'splash')");
    expect(recordingStart).toBeGreaterThan(-1);
    expect(reviewStart).toBeGreaterThan(recordingStart);
    expect(dockBlockEnd).toBeGreaterThan(reviewStart);

    const dockContentBlock = appSource.slice(recordingStart, dockBlockEnd);
    // Plain conditional JSX construction only — no useEffect, no async/await, no
    // direct dispatch/setState calls of its own (every actual state change stays
    // inside the real handlers — beginRecording/stopRecording/startQuickReadFromCompletion
    // — that the content merely references as onPress, never calls itself).
    expect(dockContentBlock).not.toContain('useEffect');
    expect(dockContentBlock).not.toContain('async');
    expect(dockContentBlock).not.toContain('await');
    expect(dockContentBlock).not.toContain('dispatch(');
  });

  it('gates the review dock content on the same recordingUri guard CompletionView\'s own render condition already uses', () => {
    expect(appSource).toContain("const dockMode = displayedPhase === 'completion' && !recordingUri ? null : dockModeForPhase(displayedPhase);");
  });

  it('renders exactly one MorphingDropDock instance, only when a mode applies', () => {
    expect(appSource.match(/<MorphingDropDock/g)?.length).toBe(1);
    expect(appSource).toContain('{dockMode && (');
  });

  it('keeps the paused Resume/HoldToCancel cluster inline in RecordingView, not inside the dock', () => {
    const recordingViewStart = appSource.indexOf('function RecordingView({');
    const recordingDockContentStart = appSource.indexOf('function RecordingDockContent(');
    expect(recordingViewStart).toBeGreaterThan(-1);
    expect(recordingDockContentStart).toBeGreaterThan(recordingViewStart);

    const recordingViewBody = appSource.slice(recordingViewStart, recordingDockContentStart);
    expect(recordingViewBody).toContain('<HoldToCancel');
    expect(recordingViewBody).toContain('label="Resume"');

    const recordingDockContentEnd = appSource.indexOf('\n\n', recordingDockContentStart + 40);
    const recordingDockContentBody = appSource.slice(recordingDockContentStart, recordingDockContentEnd === -1 ? undefined : recordingDockContentEnd + 400);
    expect(recordingDockContentBody).not.toContain('HoldToCancel');
  });
});
