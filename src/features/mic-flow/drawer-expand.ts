/**
 * Timing for the Flow card's "Flow details" drawer — modeled on a reference
 * app's own stats-panel drawer, which grows into place over roughly a
 * second with a smooth, decelerating sweep rather than snapping open, then
 * reverses the same way on collapse. Slower and heavier than this app's
 * typical quick (150–400ms) transitions on purpose: an expanding drawer
 * reads as a deliberate reveal, not an instant UI state flip.
 */
export const DRAWER_EXPAND_DURATION_MS = 1100;

/**
 * The drawer's content no longer just sits inside a height-clipped box —
 * that alone made it look like the text was being sliced through mid-line
 * as the box grew/shrank, instead of the content itself rising into (or
 * settling out of) focus the way the reference app's drawer does. Content
 * now has its own fade + a short upward travel, kept out of sync with the
 * height animation on purpose:
 *
 * - Opening: the box's height starts growing immediately, but the content
 *   stays invisible for the first `DRAWER_CONTENT_FADE_FRACTION` of the
 *   total duration — by the time it starts fading/rising in, there's
 *   already enough height for it to appear as a whole, never a sliced
 *   fragment — then it fades and rises the rest of the way as the box
 *   finishes growing, so it visibly "arrives" at the same moment the box
 *   reaches full height.
 * - Closing: the content fades/sinks out FIRST, over that same leading
 *   fraction, while the box is still near full height — so by the time the
 *   box's height has shrunk enough to matter, there's nothing left visible
 *   to be cut off by it.
 */
export const DRAWER_CONTENT_FADE_FRACTION = 0.35;

/** How far (px) the content travels while fading in/out — a short rise, not a slide. */
export const DRAWER_CONTENT_RISE_DISTANCE = 14;

/** Opening: content stays hidden for this long, then fades/rises in for what's left of `totalDurationMs`. */
export function drawerContentRevealTiming(totalDurationMs: number): { delayMs: number; durationMs: number } {
  const delayMs = Math.round(totalDurationMs * DRAWER_CONTENT_FADE_FRACTION);
  return { delayMs, durationMs: Math.max(0, totalDurationMs - delayMs) };
}

/** Closing: content fades/sinks out over this leading slice of `totalDurationMs`, well before the box finishes shrinking. */
export function drawerContentHideTiming(totalDurationMs: number): { durationMs: number } {
  return { durationMs: Math.round(totalDurationMs * DRAWER_CONTENT_FADE_FRACTION) };
}
