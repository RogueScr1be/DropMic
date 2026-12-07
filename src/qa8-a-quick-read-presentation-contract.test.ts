import { readFileSync } from 'node:fs';
import { describe, expect, it } from '@jest/globals';

const appSource = readFileSync('src/app/index.tsx', 'utf8');
const quickReadSource = readFileSync('src/features/quick-read/QuickReadFlow.tsx', 'utf8');
const scoreRevealSource = readFileSync('src/features/quick-read/ScoreReveal.tsx', 'utf8');
const compareSource = readFileSync('src/features/quick-read/TakeTwoCompare.tsx', 'utf8');

describe('QA8A Quick Read presentation contract', () => {
  it('uses one completion activation and preserves consent for other entries', () => {
    // The primary "Upload & get my Quick Read" action now lives in the floating
    // MorphingDropDock's review content (not a CompletionView prop), but it still
    // routes through the one real openQuickRead() activation via the lifted
    // startQuickReadFromCompletion guard — same single entry point, relocated.
    expect(appSource).toContain('await openQuickRead();');
    expect(appSource).toContain('const startQuickReadFromCompletion = useCallback(async () => {');
    expect(appSource).toContain('label={quickReadStarting ? \'Starting Quick Read…\' : \'Upload & get my Quick Read\'}');
    expect(appSource).toContain('setQuickReadAutoStart(true)');
    expect(appSource).toContain('autoStart={quickReadAutoStart}');
    expect(quickReadSource).toContain('autoStart = false');
    expect(quickReadSource).toContain('if (!autoStart || !nativeShownRef.current || autoStartHandled.current || (!ownerConfirmed && backendAvailable))');
    expect(quickReadSource).toContain('runInFlight.current');
  });

  it('keeps Settings owned by Quick Read state and preserves internal concision fields', () => {
    expect(appSource).toContain('const quickReadOwnsSettings = isQuickReadVisible;');
    expect(appSource).toContain('if (quickReadOwnsSettings)');
    expect(appSource).toContain('settingsHidden={settingsHidden}');
    expect(quickReadSource).toContain('Concision');
    expect(quickReadSource).toContain('currentResult.concision');
    // The Take Two comparison reads all four dimensions, including concision, through the shared dimension list.
    expect(scoreRevealSource).toContain("{ key: 'concision', label: 'Concision' }");
    expect(compareSource).toContain('comparison.followUp.scores[key]');
  });

  it('uses the streamlined customer-facing states', () => {
    expect(quickReadSource).toContain('This same base score applies to Free and Plus.');
    expect(quickReadSource).toContain('<DropMicLiquidLoader');
    expect(quickReadSource).toContain('reducedMotion={reducedMotion}');
    expect(quickReadSource).toContain('stage={currentStage}');
    expect(quickReadSource).not.toContain('Here’s your Quick Read.');
    expect(quickReadSource).toContain('your transcript stays private and is kept for up to 30 days');
    expect(quickReadSource).not.toContain('PRIVATE PROCESSING');
    expect(quickReadSource).not.toContain('A focused signal for the next take—not a verdict.');
  });
});
