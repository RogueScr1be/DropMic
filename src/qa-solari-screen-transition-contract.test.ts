import { readFileSync } from 'node:fs';
import { describe, expect, it } from '@jest/globals';

/**
 * Confirms, by direct source inspection, that the app's core screen-switching
 * loop (Age Gate → Today's Drop, "Let's Go!" → duration selection, Back → Today's
 * Drop) goes through the same Solari curtain Welcome's own first transition
 * already uses, and that every piece of state affecting `displayedPhase` for
 * that transition is deferred to the curtain's midpoint — not applied
 * synchronously, which would bypass the curtain by flipping the screen one
 * render early. src/app/index.tsx has no render-based test harness in this
 * project (every existing qa7- and qa8- prefixed check for this file is a
 * source-text contract, matching this one), so this is the established way to
 * pin down behavior here.
 */

const appSource = readFileSync('src/app/index.tsx', 'utf8');

describe('core screen-switch curtain contract', () => {
  it('defines one shared changePhase helper that defers setPhase to the curtain\'s own callback', () => {
    expect(appSource).toContain('const changePhase = useCallback((next: ExperiencePhase) => {');
    expect(appSource).toContain('triggerTransition(() => setPhase(next));');
  });

  it('bundles both Age Gate setters inside one transition callback, instead of calling ageGateAccepted synchronously', () => {
    const acceptStart = appSource.indexOf('onAccept={async () => {');
    expect(acceptStart).toBeGreaterThan(-1);
    const acceptBlock = appSource.slice(acceptStart, acceptStart + 600);
    expect(acceptBlock).toContain('triggerTransition(() => {');
    expect(acceptBlock).toContain('setAgeGateAccepted(true);');
    expect(acceptBlock).toContain("setPhase('topic_reveal');");
    // Neither setter may run synchronously, outside that callback, in this block —
    // both must only ever appear inside the triggerTransition(() => { ... }) body.
    const beforeTransition = acceptBlock.slice(0, acceptBlock.indexOf('triggerTransition(() => {'));
    expect(beforeTransition).not.toContain('setAgeGateAccepted');
    expect(beforeTransition).not.toContain("setPhase(");
  });

  it('routes "Let\'s Go!" and the duration-selection Back button through changePhase, not a bare setPhase', () => {
    // "Let's Go!" now lives in the floating dock's own cta content, not a
    // TopicReveal prop — see ctaDockContent.
    expect(appSource).toContain("onPress={() => changePhase('duration_selection')}");
    expect(appSource).toContain("onBack={displayedPhase === 'duration_selection' ? () => changePhase('topic_reveal') : undefined}");
  });

  it('never calls the raw setPhase directly from either of those two handlers', () => {
    expect(appSource).not.toContain("onPress={() => setPhase('duration_selection')}");
    expect(appSource).not.toContain("onBack={displayedPhase === 'duration_selection' ? () => setPhase('topic_reveal') : undefined}");
  });

  it('explicitly approves this component\'s own screens for Solari snapshot capture', () => {
    expect(appSource).toContain('useSolariTransition(reducedMotion, true);');
  });

  it('awaits Welcome\'s persistence and only transitions on success, never starting the transition first', () => {
    const onStartIndex = appSource.indexOf('<WelcomeScreen');
    expect(onStartIndex).toBeGreaterThan(-1);
    const onStartBlock = appSource.slice(onStartIndex, onStartIndex + 1200);
    expect(onStartBlock).toContain('errorMessage={welcomeStartError}');
    expect(onStartBlock).toContain('await saveWelcomeSeen();');
    // The try/catch's own catch branch must run before any triggerTransition call —
    // confirms the transition is never started until the save has already succeeded.
    const tryIndex = onStartBlock.indexOf('try {');
    const triggerIndex = onStartBlock.indexOf('triggerTransition(() => {');
    const catchIndex = onStartBlock.indexOf('} catch (saveError) {');
    expect(tryIndex).toBeGreaterThan(-1);
    expect(catchIndex).toBeGreaterThan(tryIndex);
    expect(triggerIndex).toBeGreaterThan(catchIndex);
  });

  it('shows the Welcome persistence failure visibly and does not transition away on it', () => {
    const onStartIndex = appSource.indexOf('<WelcomeScreen');
    const onStartBlock = appSource.slice(onStartIndex, onStartIndex + 1200);
    const catchBlockStart = onStartBlock.indexOf('} catch (saveError) {');
    const catchBlockEnd = onStartBlock.indexOf('return;', catchBlockStart);
    expect(catchBlockStart).toBeGreaterThan(-1);
    expect(catchBlockEnd).toBeGreaterThan(catchBlockStart);
    const catchBlock = onStartBlock.slice(catchBlockStart, catchBlockEnd);
    expect(catchBlock).toContain('setWelcomeStartError(');
    expect(catchBlock).not.toContain('triggerTransition');
    expect(catchBlock).not.toContain('setWelcomeSeen');
    expect(catchBlock).not.toContain('setPhase');
  });

  it('guards Welcome\'s own start against a rapid double-tap while the save is pending', () => {
    const onStartIndex = appSource.indexOf('<WelcomeScreen');
    const onStartBlock = appSource.slice(onStartIndex, onStartIndex + 400);
    expect(onStartBlock).toContain('if (welcomeStartInFlight.current) {');
    expect(onStartBlock).toContain('welcomeStartInFlight.current = true;');
  });
});
