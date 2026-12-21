import { colors } from '@/ui/theme';

/**
 * Constants for the "Flow: N days" summary text's quiet, periodic
 * highlight — modeled on the reference app's "Prices include all fees"
 * pill, which briefly flashes its accent color onto otherwise-resting text
 * before settling back, looping every few seconds. Reuses this row's own
 * existing accent color (already used by the "FLOW" kicker and the +/−
 * disclosure mark, matching the reference's own red/pink tag-and-highlight
 * pairing) rather than introducing a new one — and the same `colors.flow`
 * token other "match the Flow color exactly" accents elsewhere in the app
 * (e.g. the "New Drop!" ring) are built from, so they can never drift apart.
 */

export const FLOW_PULSE_CYCLE_MS = 3000;
export const FLOW_PULSE_FLASH_MS = 350;
export const FLOW_PULSE_FADE_MS = 550;
export const FLOW_PULSE_ACTIVE_MS = FLOW_PULSE_FLASH_MS + FLOW_PULSE_FADE_MS;
export const FLOW_PULSE_PAUSE_MS = FLOW_PULSE_CYCLE_MS - FLOW_PULSE_ACTIVE_MS;

export const FLOW_PULSE_RESTING_COLOR: string = colors.textPrimary;
export const FLOW_PULSE_ACCENT_COLOR: string = colors.flow;
export const FLOW_PULSE_RESTING_SCALE = 1;
export const FLOW_PULSE_PEAK_SCALE = 1.05;
