import { describe, expect, it } from '@jest/globals';

import { isWelcomeTablet, welcomeStageWidth, welcomeTileSize } from './welcome-stage';

describe('welcome stage geometry', () => {
  it('treats iPad mini and up as tablet, phones as not', () => {
    expect(isWelcomeTablet(744, 1133)).toBe(true);
    expect(isWelcomeTablet(1180, 820)).toBe(true);
    expect(isWelcomeTablet(430, 932)).toBe(false);
  });

  it('caps the stage at 720 and never exceeds the window', () => {
    expect(welcomeStageWidth(1024)).toBe(720);
    expect(welcomeStageWidth(744)).toBe(696);
  });

  it('fits 12 tiles inside the housing without overflow', () => {
    for (const stage of [696, 720]) {
      const { width, gap } = welcomeTileSize(stage);
      expect(width * 12 + gap * 11).toBeLessThanOrEqual(stage - 24);
    }
    expect(welcomeTileSize(720).width).toBe(52);
    expect(welcomeTileSize(720).height).toBe(73);
  });
});
