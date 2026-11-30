# Quick Read score reveal: static layout and motion spec (draft for review, 2026-11-21)

Scope: only the score block at the top of the Quick Read result. Coaching cards, Plus evidence, Take Two, and the rest of the sheet keep their current styling. No change to scoring, result data, or product logic. Mocks: `notes/ui-overhaul-evidence/score-reveal/` (`static-mock.html` and five PNGs).

## Layout

- **Score panel.** One dark panel (`#101211`, 20pt radius, no shadow) inside the existing cream sheet. This avoids converting the whole app's theme in this phase.
- **Ring.** A segmented ring, centered, 184pt on standard phones and 160pt at 320pt width. Four 80° arcs separated by 10° gaps, 6pt stroke with rounded caps, on a `#2A2D2B` track. Reading clockwise from 12 o'clock, the segments are Clarity, Structure, Specificity, and Concision, the same order as the lines below.
- **Ring center.** The prompt category in serif (e.g. "Debate"), with "Drop Score 69" beneath it. When the task was not met, the second line reads "Task not met" and no number is shown.
- **Dimension lines.** Four rows. Each row shows the dimension name and its value on 0–100 with tabular figures, then a 4pt line on the same track color. A 12pt circular endpoint sits on the fill's leading edge, with a 3pt panel-colored halo so it reads against the track.
- **Palette** (adapted from the design doc; each passes 3:1 against `#101211` as a graphic):
  - Clarity: cream `#E7D4BB`
  - Structure: lavender `#A98BC0`. This is the royal purple lightened, because `#482252` is not visible on the dark base.
  - Specificity: coral `#E86F61`, the existing brand accent
  - Concision: sage `#8FB39A`
  - Labels: cream. Secondary text: `#9A9189`.
- **Type.** Serif `Georgia` for the category, matching the current theme's display family. The system font stands in for Inter for UI text, because Inter is not installed (see open questions).
- **Landscape.** On phones and tablets in landscape, the ring sits to the left and the lines to the right, falling back to a stacked layout when the height is too short.
- **Large text.** At accessibility text sizes the layout is always stacked. The ring scales with the panel width, and the category can wrap to two lines.

## Motion

- **One driver.** A single shared progress value `t` runs 0→1 over **560 ms** with ease-out cubic and no overshoot. It starts on the first frame after the result renders.
- **Every fill uses the same value.** Each line and its ring segment draw `score × t`. All eight fills start and finish together, so the ring and lines are always in sync, and a higher score simply travels further. Endpoint dots move with their line.
- **No counting.** Numbers, the Drop Score, and the category appear at their final values on the first frame and fade in over 160 ms. Nothing counts up, so the phone never looks like it is calculating or changing a score.
- **Coaching isn't delayed.** The coaching cards render immediately in the same frame. The animation is purely decorative.
- **Settled on return.** A result that has already been revealed in this app session is drawn in its final state with no animation. It is keyed by Quick Read run ID and kept in memory only; nothing is stored.
- **Reduced Motion.** `t` is 1 from the first frame and there are no fades.
- **Interruptions.** Backgrounding the app, unmounting the screen, or changing account cancels the animation and snaps to the final state. A new result for a different take resets `t`.
- **Implementation.** Reanimated 4 (already installed) drives the motion on the UI thread. The ring is drawn without adding `react-native-svg`. Each segment is built from clipped, rotated half-circle Views, so no native rebuild of the dev client is needed. If the clipped-view arcs look rough on device, the fallback is to add `react-native-svg`, which does need a dev-client rebuild.

## Accessibility

- **VoiceOver: score panel.** The panel is one element: "Quick Read scores. Debate. Drop Score 69 out of 100. Clarity 75, Structure 63, Specificity 50, Concision 88."
- **VoiceOver: hidden parts.** The ring and lines are hidden from VoiceOver.
- **VoiceOver: task not met.** The label says the overall score is unavailable because the task was not met.
- **Readiness announcement.** "Quick Read ready" is announced once through a polite live region.
- **Hit targets.** Nothing in the panel is tappable, so no new 44pt hit targets are needed.

## Missing data and other states

- **Task not met** (`taskMet === false`). The dimension lines still render, and the Drop Score is replaced as described in the layout section. This matches the current behavior.
- **Older results without `rubricScores`.** Dimension values are used as they are. The Drop Score keeps the existing fallback, the mean of the four dimensions.
- **Missing or invalid dimension value.** That line and its ring segment show an empty track and "—", and the VoiceOver label says it is unavailable. Nothing is invented.
- **No category.** The center shows "Your Drop".

## What the code shows about the data contract (for Codex)

- **Dimension scale.** Each dimension is a 0–1 fraction: the sum of four criterion scores (each 0–2) divided by 8. Values therefore come in steps of 0.125, and the UI rounds ×100 to show 0, 13, 25, 38, 50, 63, 75, 88, or 100.
- **Drop Score.** The server's response does **not** include a Drop Score. The client recomputes it in `calculateDropScore` (`src/features/quick-read/drop-score.ts`) as the rubric total divided by 32, rounded, or the dimension mean for legacy results, or `null` when the task is not met. The server computes `dropScore` in `dropmic-rubric.ts` but does not return it.
- **"Style" label.** There is no server-side style classification. "Debate" is the prompt's `category` from the local topic catalog (`topic-catalog.ts`). QuickReadFlow currently receives only `prompt`, so it would need a `category` prop as well.

## Open questions for Codex and Prentiss

1. **Server Drop Score.** Should the server return `dropScore` so the client displays it rather than recomputing it? Recomputing mirrors the server today, but it is a second implementation of the rule.
2. **Display rounding.** Is ×100 with standard rounding the agreed display rule, given that 12.5 shows as 13 and 62.5 as 63? Or should dimensions show as points out of 8?
3. **Center label.** Is the prompt category the intended center label? If a server-provided label is wanted instead, it must not be a personality or "Speaker Vibe" style classification.
4. **Inter.** Should Inter be added for this phase? It's a JS font package loaded with `expo-font` and needs no native rebuild. Or should the system font stay until the theme phase?
5. **Ring drawing.** Is a dev-client rebuild acceptable if the View-based arcs aren't crisp enough and `react-native-svg` is needed?
6. **Reference video.** It wasn't available to me. Saving it into `notes/ui-overhaul-evidence/` would let me match its timing more closely.

## Implementation notes (2026-11-21, after approval)

- Contract confirmed by Codex and Prentiss: dimensions display as `Math.round(fraction × 100)` and fills animate to that displayed value; the Drop Score is the shared `calculateDropScore()` result (rubric total ÷ 32, legacy dimension mean, `null` when the task is not met). The screen never computes its own score.
- Numbers, Drop Score, and category render at full opacity on the first frame; the earlier 160 ms text fade was removed.
- VoiceOver: the panel keeps the "Quick Read scores" container label, with a category header, one "Drop Score: N percent" element, and one "Clarity: N percent" element per dimension. Ring and line graphics are hidden. Labels are verified by unit tests; a live VoiceOver pass is still required on a device.
- Inter 500/600 ships as local TTFs in `assets/fonts/` (OFL licence alongside) and loads with `expo-font` inside the panel only; the system font is the fallback while loading.
- Evidence: `notes/ui-overhaul-evidence/score-reveal/score-reveal-motion.mp4` (reveal, another screen, return showing settled), landscape and AX5 Dynamic Type screenshots; selector evidence in `notes/ui-overhaul-evidence/take-selector/`.
