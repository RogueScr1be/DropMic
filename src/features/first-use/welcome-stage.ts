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
