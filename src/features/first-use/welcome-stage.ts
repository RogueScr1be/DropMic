export const WELCOME_STAGE_MAX_WIDTH = 720;
export const WELCOME_TABLET_MIN_SIDE = 700;
export const WELCOME_TICKER_COLUMNS = 12;
export const WELCOME_TICKER_GAP = 6;
export const WELCOME_HOUSING_PADDING = 12;
export const WELCOME_CTA_MAX_WIDTH = 400;
export const WELCOME_CTA_HEIGHT = 64;
export const WELCOME_WORD_HOLD_MS = 2200;
export const WELCOME_TAGLINE_WORDS = ['Say', 'It', 'With', 'Your', 'Chest.'] as const;

export function isWelcomeTablet(width: number, height: number): boolean {
  return Math.min(width, height) >= WELCOME_TABLET_MIN_SIDE;
}

export function welcomeStageWidth(windowWidth: number): number {
  return Math.max(0, Math.min(WELCOME_STAGE_MAX_WIDTH, windowWidth - 48));
}

/** Tile geometry that exactly fills the housing's inner width: no overflow, no slack. */
export function welcomeTileSize(stageWidth: number, columns = WELCOME_TICKER_COLUMNS) {
  const inner = stageWidth - WELCOME_HOUSING_PADDING * 2;
  const width = Math.max(16, Math.floor((inner - WELCOME_TICKER_GAP * (columns - 1)) / columns));
  const height = Math.round(width * 1.4);
  return { fontSize: Math.round(height / 2), gap: WELCOME_TICKER_GAP, height, width };
}

export type WelcomeProfile = {
  ctaHeight: number;
  ctaMaxWidth: number;
  ctaLabelSize: number;
  entranceScale: number;
  headlineFont: number;
  headlineLine: number;
  headlineSpacing: number;
  heroGap: number;
  housingPadding: number;
  housingRadius: number;
  isTablet: boolean;
  shadowRadius: number;
  shadowOffsetY: number;
  stageWidth: number;
  taglineBottom: number;
  taglineFont: number;
  tile: { fontSize: number; gap: number; height: number; width: number };
  wordmarkFont: number;
  wordmarkSpacing: number;
};

/** All size decisions for the Welcome stage; iPad (720pt stage) and iPhone (20pt gutters, 375–430pt) share one layout with two profiles. */
export function welcomeProfile(windowWidth: number, windowHeight: number): WelcomeProfile {
  if (isWelcomeTablet(windowWidth, windowHeight)) {
    const stageWidth = welcomeStageWidth(windowWidth);
    return {
      ctaHeight: WELCOME_CTA_HEIGHT,
      ctaLabelSize: 18,
      ctaMaxWidth: WELCOME_CTA_MAX_WIDTH,
      entranceScale: 1,
      headlineFont: 88,
      headlineLine: 94,
      headlineSpacing: -2,
      heroGap: 20,
      housingPadding: WELCOME_HOUSING_PADDING,
      housingRadius: 16,
      isTablet: true,
      shadowOffsetY: 12,
      shadowRadius: 24,
      stageWidth,
      taglineBottom: 16,
      taglineFont: 20,
      tile: welcomeTileSize(stageWidth),
      wordmarkFont: 52,
      wordmarkSpacing: -1,
    };
  }
  const stageWidth = Math.max(0, windowWidth - 40);
  const padding = 8;
  const gap = 3;
  const width = Math.max(14, Math.floor((stageWidth - padding * 2 - gap * (WELCOME_TICKER_COLUMNS - 1)) / WELCOME_TICKER_COLUMNS));
  return {
    ctaHeight: 58,
    ctaLabelSize: 17,
    ctaMaxWidth: stageWidth,
    entranceScale: 0.8,
    headlineFont: windowWidth < 380 ? 48 : 54,
    headlineLine: 60,
    headlineSpacing: -1.2,
    heroGap: 14,
    housingPadding: padding,
    housingRadius: 14,
    isTablet: false,
    shadowOffsetY: 10,
    shadowRadius: 18,
    stageWidth,
    taglineBottom: 22,
    taglineFont: 16,
    tile: { fontSize: Math.round(width * 0.72), gap, height: Math.round(width * 1.48), width },
    wordmarkFont: 40,
    wordmarkSpacing: -0.8,
  };
}
