import { Platform } from 'react-native';

// "On-Air Authority" palette (locked 2026-12-20). Semantic tokens are the
// source of truth; the legacy names below alias onto them so every existing
// call site repaints without a rename pass. See notes/on-air-authority-palette.md.
export const colors = {
  // Surfaces
  bgCanvas: '#0C0E12',
  bgSurface: '#14171F',
  bgElevated: '#1D222D',

  // Borders & mechanical details
  borderHairline: 'rgba(245, 239, 230, 0.10)',
  borderStrong: 'rgba(245, 239, 230, 0.22)',
  flapSeam: '#07080B',

  // Typography / ink
  textPrimary: '#F5EFE6',
  textSecondary: '#A39C92',
  textMuted: '#68635D',
  textInverse: '#0C0E12',
  textOnCrimson: '#FFFFFF',

  // Brand accent — strictly live/action/tension
  onAir: '#FF2D46',
  onAirPressed: '#D91E36',
  onAirGlow: 'rgba(255, 45, 70, 0.18)',

  // Coaching semantic signals
  shine: '#2ED573',
  shineTint: 'rgba(46, 213, 115, 0.14)',
  work: '#F5A623',
  workTint: 'rgba(245, 166, 35, 0.14)',

  // --- Legacy aliases (kept so existing call sites repaint automatically) ---
  background: '#0C0E12',
  surface: '#14171F',
  surfaceMuted: '#1D222D',
  muted: '#A39C92',
  // Slightly more visible than the pure decorative `borderHairline`: this
  // alias is reused on interactive outlines (buttons, checkboxes, tabs) that
  // need to read as a real edge, not just a seam.
  border: 'rgba(245, 239, 230, 0.22)',
  coral: '#FF2D46',
  // Opaque soft tones, not translucent tints: these legacy "Soft" names are
  // used as plain foreground text/icon/stroke colors in several places, not
  // only as badge-fill backgrounds (that's what the new *Tint tokens above
  // are for in new code).
  coralSoft: '#FFB3BD',
  brightBlue: '#F5A623',
  flow: '#E4572E',
  success: '#2ED573',
  successSoft: '#9FE6BE',
  danger: '#FF5C5C',
  dangerSoft: '#FFD1D1',
  white: '#FFFFFF',
  // Tile/panel background (dark) and its letter/text foreground (cream) — a
  // dark-neutral/cream pair reused across the Solari board, ticker and
  // welcome screens, never the other way around.
  board: '#0C0E12',
  boardChassis: '#07080B',
  boardRail: 'rgba(245, 239, 230, 0.22)',
  boardCell: '#F5EFE6',
  boardCellBorder: '#A39C92',
  overlay: 'rgba(7, 8, 11, 0.62)',
  stage: '#0C0E12',
  stageText: '#F5EFE6',
  live: '#FF2D46',
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
  jumbo: 40,
} as const;

export const radii = {
  sm: 8,
  md: 14,
  lg: 20,
  pill: 999,
} as const;

export const motion = {
  immediate: 0,
  quick: 150,
  standard: 260,
  splash: 900,
  solariStagger: 72,
} as const;

export const typography = {
  displayFamily: Platform.select({ android: 'serif', default: 'Georgia', ios: 'Georgia', web: 'Georgia' }),
  bodyFamily: Platform.select({ android: 'sans-serif', default: undefined, ios: 'System', web: 'system-ui' }),
  displayLarge: { fontSize: 40, lineHeight: 46, fontWeight: '700' as const },
  displayMedium: { fontSize: 32, lineHeight: 38, fontWeight: '700' as const },
  title: { fontSize: 24, lineHeight: 31, fontWeight: '700' as const },
  body: { fontSize: 16, lineHeight: 24, fontWeight: '400' as const },
  label: { fontSize: 14, lineHeight: 20, fontWeight: '800' as const },
  eyebrow: { fontSize: 11, lineHeight: 16, fontWeight: '900' as const, letterSpacing: 1.8 },
} as const;

export const minimumTouchTarget = 48;

export const shadows = {
  card: {
    shadowColor: colors.flapSeam,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.1,
    shadowRadius: 22,
    elevation: 3,
  },
} as const;
