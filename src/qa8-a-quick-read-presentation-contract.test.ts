import { readFileSync } from 'node:fs';
import { describe, expect, it } from '@jest/globals';

const appSource = readFileSync('src/app/index.tsx', 'utf8');
const quickReadSource = readFileSync('src/features/quick-read/QuickReadFlow.tsx', 'utf8');
const takeTwoSource = readFileSync('src/features/quick-read/TakeTwoExpandable.tsx', 'utf8');

describe('QA8A Quick Read presentation contract', () => {
  it('uses one completion activation and preserves consent for other entries', () => {
    expect(appSource).toContain('onQuickRead={openQuickRead}');
    expect(appSource).toContain('label={quickReadStarting ? \'Starting Quick Read…\' : \'Upload & get my Quick Read\'}');
    expect(appSource).toContain('setQuickReadAutoStart(true)');
    expect(appSource).toContain('autoStart={quickReadAutoStart}');
    expect(quickReadSource).toContain('autoStart = false');
    expect(quickReadSource).toContain('if (!autoStart || autoStartHandled.current)');
    expect(quickReadSource).toContain('runInFlight.current');
  });

  it('keeps Settings owned by Quick Read state and preserves internal concision fields', () => {
    expect(appSource).toContain('const quickReadOwnsSettings = isQuickReadVisible;');
    expect(appSource).toContain('if (quickReadOwnsSettings)');
    expect(appSource).toContain('settingsHidden={settingsHidden}');
    expect(quickReadSource).toContain('Concision');
    expect(quickReadSource).toContain('currentResult.concision');
    expect(takeTwoSource).toContain('scores[key]');
  });

  it('uses the streamlined customer-facing states', () => {
    expect(quickReadSource).toContain('This same base score applies to Free and Plus.');
    expect(quickReadSource).toContain('<DropWait reducedMotion={reducedMotion} />');
    expect(quickReadSource).not.toContain('Here’s your Quick Read.');
    expect(quickReadSource).toContain('your transcript stays private and is kept for up to 30 days');
    expect(quickReadSource).not.toContain('PRIVATE PROCESSING');
    expect(quickReadSource).not.toContain('A focused signal for the next take—not a verdict.');
  });
});
