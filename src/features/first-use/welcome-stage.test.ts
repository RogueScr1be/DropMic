import { describe, expect, it } from '@jest/globals';

import { isWelcomeTablet, welcomeProfile, welcomeStageWidth, welcomeTileSize } from './welcome-stage';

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

  it('iPhone profile: 12 tiles fit the 20pt-gutter housing at every width from 375 to 430', () => {
    for (const w of [375, 390, 393, 402, 430]) {
      const p = welcomeProfile(w, 850);
      expect(p.isTablet).toBe(false);
      expect(p.stageWidth).toBe(w - 40);
      expect(p.tile.width * 12 + p.tile.gap * 11 + p.housingPadding * 2).toBeLessThanOrEqual(p.stageWidth);
      expect(p.headlineFont).toBe(w < 380 ? 48 : 54);
    }
    const p393 = welcomeProfile(393, 852);
    expect(p393.tile.width).toBe(25);
    expect(p393.tile.height).toBe(37);
    expect(p393.tile.fontSize).toBe(18);
  });
});
