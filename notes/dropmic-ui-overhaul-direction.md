# DropMic UI and motion overhaul — audit and direction (2026-11-21)

Source: worktree `/Users/thewhitley/MicDrop-ui-overhaul`, branch `claude/project-thread-jfuinj`, based on `origin/main` 047723e plus the carried Take Two fixes (uncommitted). This is a direction document; no UI was rebuilt.

## What the post-Drop and Take Two experience is today

1. **Completion (`CompletionView`, `src/app/index.tsx`).** Completion mark, headline, "Drop Saved", prompt card, share card, then a stack of six actions: Upload & get my Quick Read, challenge share, Play Drop, Retry Drop, Delete Drop (with inline confirm), and the Mic Flow card. Close (×) returns to Today's Drop and keeps the recording.
2. **Quick Read sheet (`QuickReadFlow.tsx`).** Consent → upload/analysis → result: share card, five score tiles, a definition, three coaching cards, Plus evidence or its unavailable message, the Take Two card (or a locked Plus card), Share, Done.
3. **Take Two.** "Take Two" closes the sheet, returns to duration selection locked to the same prompt, records, runs a second Quick Read, and shows `TakeTwoComparisonView` under the second result: two columns of seven metrics and a raw-delta list.
4. **Returning later.** Home shows only the newest owner Saved Drop (`getSavedDrops(ownerId)[0]`) as a "SAVED DROP · Resume Saved Drop" card. There is no way to reach the first take after a Take Two, and nothing links the two Saved Drops as a pair.

## Findings, by priority

**P0 — fix before or with the overhaul**
- Comparison shows raw 0–1 fractions. The `take-two` function returns scores on 0–1 (`finiteNumber(…, 0, 1)`), and `MetricRow` renders them as-is, so "Clarity 0.75" and a delta "0.0625" sit directly under a result screen showing "Clarity 75". Convert to the same 0–100 integers as `Score`, and show the Drop Score delta first.
- Neither take can be played from the comparison. The user is asked to compare two performances they cannot hear.
- Settings gear overlaps the "DROPMIC PLUS" kicker on the paywall sheet (captured: `notes/ui-overhaul-evidence/2026-11-21-plus-paywall-settings-overlap.png`). The floating gear is drawn above modal sheets.

**P1**
- Completion has six equal-weight actions; the primary job (get a Quick Read) competes with share, retry, and delete. Collapse to one primary, one secondary (Play), and an overflow for Retry/Delete/Share.
- Delta direction is unlabeled for "Filler words" (lower is better) and "Words per minute" (neither direction is better). Raw signed numbers will read as good/bad incorrectly.
- QuickReadFlow has no `maxFontSizeMultiplier` limits and the two comparison columns sit side by side; at the largest accessibility text sizes they will truncate or wrap per character. Stack columns when `largeText`.
- Only `responsiveLayout().useTwoColumns` (tablet landscape) changes layout; phone landscape is a long single column.

**P2**
- `recordingUri` is rendered as hidden text (`testID="recording-uri"`) on completion; keep it out of the production tree.
- "RAW DELTAS · SECOND − FIRST" is engineering copy.

## Returning to and playing both takes

Use the existing owner-scoped records; no server change is needed.

**Recommended: a compact take selector, not a full history feature.**

- Where: inside the Take Two comparison card, and on the home Saved Drop card when the newest Saved Drop has a Take Two partner.
- Shape: a two-segment control, "Take 1 · 0:58" | "Take 2 · 1:00", with one shared play/pause button and a thin progress line. Selecting a segment switches source; only one take plays at a time (reuses the existing serialized audio-mode path; explicit playback keeps `playsInSilentMode: true`).
- Data: both takes are already Saved Drops (`ownerId`, `clientAttemptId`, `topicId`, `completedAt`, `localUri`). The missing piece is the pairing. Add one optional field when the second take is saved, e.g. `takeTwoBaselineClientAttemptId`, to the local Saved Drop record (additive, `SAVED_DROPS_VERSION` unchanged, old records parse as unpaired). Do not infer pairs from `topicId` alone, because the same prompt can be recorded on different days.
- Failure states: if either file is missing (`hydrateDrop` returns null), disable that segment with "Recording no longer on this device" and keep the scores. Account change already clears the sheet; the selector must read only the current owner's drops.
- Why not full history now: it needs list design, pagination, Free-limit messaging, deletion UX, and a decision on what server results to join, while the actual user need after Take Two is "let me hear both". A history screen can later reuse the same selector row per prompt.

## Visual and motion direction

- **Hierarchy.** One hero moment per screen: the completion mark on completion, the Drop Score on the result, the score delta on the comparison. Everything else steps down to the existing ink/muted tokens in `src/ui/theme.ts`.
- **Comparison as the payoff.** Lead with "Drop Score 62 → 71 (+9)", then four dimension rows with a before/after bar pair each (bars proportional to 0–100, per the existing rule), then the selector to listen. Supporting metrics go in a collapsed "Details" row with plain-language labels ("Fewer filler words").
- **Motion.** Score bars fill from the first take's value to the second (300–400 ms ease-out); the delta chip counts up once. The selector cross-fades the playing state. Completion keeps its single mark animation. No looping motion on result screens.
- **Reduced Motion.** Every animation above must have a no-motion path: bars render at final width, numbers render final, no count-up, cross-fades become instant. `reducedMotion` is already threaded to `Score` and `CompletionMark`; extend it to the comparison and selector.
- **Dynamic Type.** Test at the largest accessibility size. Stack the two takes vertically, let the selector wrap to two full-width buttons, and never cap body text below 1.5×. Score numbers may cap at 1.5× to keep tiles intact.
- **VoiceOver.** Each comparison row reads as one element: "Clarity, first take 62, second take 71, up 9". The selector uses `accessibilityRole="tab"` with selected state; the play button announces which take ("Play Take 2"). Announce comparison readiness once via a polite live region. VoiceOver was waived for the earlier demo gate because of a device issue; it must be re-run for release.
- **Portrait/landscape.** Phone landscape: result and comparison in two columns (scores left, coaching/selector right) when height allows; otherwise single column. Tablet landscape keeps `useTwoColumns`.
- **Interruption states.** Playback must pause on an audio interruption, backgrounding, route change, or account change, and the selector must reflect "paused" rather than resume silently. A second Quick Read that fails keeps both takes and the selector available (the copy already says "Keep both Drops"). A lost comparison response shows the first read plus a retry for the comparison only.

## Suggested build order

1. P0 score-unit fix and paywall gear overlap (small, testable, independent).
2. Saved Drop pairing field plus tests (owner isolation, missing file, unpaired legacy record).
3. Take selector component with Reduced Motion, Dynamic Type, and VoiceOver tests.
4. Comparison redesign and completion action consolidation.
5. Native QA in portrait/landscape on a phone and tablet simulator, then a physical device (mute switch, interruptions).

## Not captured

The simulator was available (DropMic dev build on two booted iPhone 16e simulators), but simulator control access was not granted during this session, so only the screen that was already open was captured. The local stack has no fixture user, so a full Drop → Quick Read → Take Two walkthrough was not run. `scripts/local-qa/` in the take-two QA tree can recreate a local Plus fixture and a mocked local Quick Read (no provider call) when that walkthrough is approved.
