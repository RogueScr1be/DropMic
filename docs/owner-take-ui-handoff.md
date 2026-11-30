# Saved Take identity handoff for the UI worktree

Review this patch against the current UI worktree before merging. The UI owns presentation; recording and auth code own take identity.

## Typed UI contract

`useOwnerSavedTakes(ownerId, player)` returns `OwnerSavedTakes` from `src/features/recording/owner-saved-takes.ts`:

- `takes: SavedTakeOption[]` and `pairedTakes: SavedTakeOption[]`; each option has stable `id`, `clientAttemptId`, `label`, `order`, `prompt`, `durationSeconds`, and `audioAvailable`. `pairedTakes` is `[Take 1, Take 2]` only when Take 2 persisted the explicit baseline client ID. Do not pair by prompt text. A missing file leaves its option and pair visible with `audioAvailable: false`; do not offer that take as playable.
- `selectedTakeId`, `playback: { takeId, state }`, `hydrating`, `selectTake(id)`, `playTake(id)`, `stopPlayback()`, and `refresh()`.
- The UI receives no local audio URI, owner ID, server attempt ID, or idempotency key. It should render only `pairedTakes` for a comparison pair and can show `takes` in a broader owner history if desired.
- Pass `isPlaying: audio.isPlaybackPlaying` alongside `play: audio.play` and `stopPlayback: audio.stopPlayback` to `useOwnerSavedTakes`. Once playback has been observed active, its natural `true → false` transition returns controller playback to `idle`. Remove any UI-only override that changes a displayed `playing` state to `idle` without updating the controller.
- Owner change masks prior owner data immediately, including while the next owner's load is pending; stale loads cannot restore it. Missing audio is marked `unavailable` on playback recheck.

## Integration boundaries

- Persist Take 2 with `linkTakeTwoSavedDrop(baseline, followUp)` after confirming the baseline is the active, saved first take. The helper requires the same owner, prompt, and duration and writes `takeTwoBaselineClientAttemptId`; it never infers a pair from text. Keep the first file during Take Two. Refresh the owner controller after saving.
- `SignupFlow.onAttemptClaimed` now passes `{ serverAttemptId, clientAttemptId, ownerId }` captured for the request. Bind only via `bindServerAttemptForSelectedTake` against the current owner and active take. Ignore late results.
- The retained-take card is owner-scoped and clears immediately on owner transition. A previous owner's file must never become a selectable or playable take.
- Keep `getSavedDrops()` for flows that require verified local audio, such as challenge eligibility. The selector uses `getSavedDropInventory()` so an absent file cannot erase pair metadata or hide the comparison. Saving another Drop also preserves records whose audio is missing.
- Preserve the existing server Plus authority and one-analysis-run-per-attempt guard. Pair links are local metadata; no server schema, scoring, or entitlement change is involved.

Existing Saved Drops without a link remain unpaired. This is intentional; do not backfill them from matching prompts.

## Reconcile with Claude's UI worktree

The patch is based on clean `origin/main`, while Claude's UI worktree already contains uncommitted edits on the same base. Review the overlapping hunks rather than applying the whole patch over her working tree. In particular, her `src/app/index.tsx` already wires `useOwnerSavedTakes` and renders `TakeSelector`; keep that UI work. Update its player argument to include `isPlaying: audio.isPlaybackPlaying`, remove the presentation-only `playing` → `idle` override, and let the controller own that transition. `TakeSelector` should use each option's `audioAvailable` to present an unavailable take without hiding its pair or comparison.

Overlapping local paths include `src/app/index.tsx`, `src/features/auth/SignupFlow.tsx` and its test, `src/features/quick-read/attempt-identity.ts` and its test, `src/features/recording/saved-drops.ts` and its test, `src/features/recording/owner-saved-takes.ts` and its test, `src/features/recording/retained-take-hydration.ts` and its test, `CLAUDE.md`, `docs/decision-log.md`, `docs/failure-log.md`, and this handoff note. The current UI worktree's `TakeSelector.tsx` is presentation code and is not changed by this patch.
