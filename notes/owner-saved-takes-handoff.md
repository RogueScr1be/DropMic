# Owner-scoped saved-take handoff for Claude

Codex owns the take data and playback behavior in the separate worktree
`/Users/thewhitley/MicDrop-owner-takes` (branch `codex/dropmic-owner-takes`, based on `origin/main` `047723e`). Do not edit its domain files concurrently. The source contract is
`src/features/recording/owner-saved-takes.ts`; its focused tests are adjacent.

```ts
type SavedTakeOption = {
  id: string;                 // stable savedDropId
  clientAttemptId: string;    // bind server attempt to this exact take only
  label: string;              // chronological Take 1 / Take 2 / …
  order: number;
  prompt: string;
  durationSeconds: 30 | 60 | 90;
  audioAvailable: boolean;
};
type SavedTakePlayback = {
  takeId: string | null;
  state: 'idle' | 'loading' | 'playing' | 'unavailable' | 'error';
};
type OwnerSavedTakes = {
  takes: SavedTakeOption[];
  pairedTakes: SavedTakeOption[]; // only an explicitly linked same-owner Take Two pair
  hydrating: boolean;
  selectedTakeId: string | null;
  playback: SavedTakePlayback;
  selectTake(id: string): Promise<void>;
  playTake(id: string): Promise<void>;
  stopPlayback(): Promise<void>;
  refresh(): Promise<void>;
};
```

Use `useOwnerSavedTakes(authenticatedOwnerId, { play: audio.play, stopPlayback: audio.stopPlayback })` in the screen/container, then pass only the view data and callbacks to the comparison UI. The hook loads owner-filtered records, masks old-owner data immediately on owner change, ignores stale hydration, verifies file presence again before playback, and stops stale playback. Call `refresh()` after a saved take is verified. Do not pass local audio URI, owner ID, idempotency key, or server attempt ID into the comparison component.

When selecting a take for Quick Read or challenge actions, bind the server attempt only to that selected `clientAttemptId`; after every await, recheck the owner and selected take. Keep existing one-analysis-run-per-attempt and server entitlement checks. No UI file is edited by Codex.
The data worktree also exports `bindServerAttemptForSelectedTake()` from `src/features/quick-read/attempt-identity.ts` for that post-await guard; it returns `null` if either owner or selected take changed.
Review `src/app/index.tsx`'s `SignupFlow.onAttemptClaimed`: it currently binds the returned server ID to whichever `takeIdentity` is current when the callback fires. `SignupFlow.finishSetup()` does have the requesting `attempt.clientAttemptId` before its async claim, but its callback passes only the server ID. Pass that captured client ID through the callback and guard it against the current owner and selected take before setting state. Do not infer the request identity from the later selected take.

This contract is locally tested but not committed. Coordinate integration from the separate worktree after Codex finishes validation.

## Settled score contract for the result animation

- The 16 rubric criteria are each integer 0, 1, or 2. The authoritative rubric Drop Score formula in `supabase/functions/_shared/dropmic-rubric.ts` is `Math.round(sum(criteria) / 32 * 100)`.
- Each of Clarity, Structure, Specificity, and Concision contains four criteria. The server sends each dimension as `sum(four criteria) / 8`, a 0–1 fraction in increments of 0.125. The existing client displays `Math.round(dimension * 100)`; midpoint examples: 0.125 → 13 and 0.625 → 63.
- The server does not send a `dropScore` field in the response. `src/features/quick-read/drop-score.ts` recomputes the same rubric formula from `rubricScores`. Legacy results without rubric scores use `Math.round(((clarity + structure + specificity + concision) / 4) * 100)`. If `taskMet === false`, overall Drop Score is `null`; dimension values may still display.
- Animate visual fills from the existing final numeric values. Do not average individually rounded tiles, count the score upward, invent a score for an unmet task, or add a server response field for this UI phase. The same base scores apply to Free and Plus.

## Integration review findings (Codex, 2026-11-21)

1. The current `index.tsx` filters selector takes with `take.prompt === topic.prompt`. Prompt equality is not pair identity: an unrelated Saved Drop can reuse a prompt. The selector must receive only the two confirmed Take Two take IDs, with the same owner and duration. Resolve pair identity through existing owner-scoped attempt/run associations, or explicitly persist a local pair relation when Take Two is started. Do not infer pairing from text.
2. `takeTwoBaselineRunId` is memory-only. Rendering the selector only while it is set means the first take is unreachable through this UI after relaunch. Add a return path from owner-scoped Saved Drops or a durable pair relation; do not expose another owner's records.
3. `SignupFlow.onAttemptClaimed` still supplies only the server ID. Carry the request's `clientAttemptId` and owner through the async callback and use the selected-take guard before binding.
4. `persistLocalCompletedTake` depends on the entire `ownerTakes` object, which is recreated every render. Depend on its stable `refresh` callback instead, so recording callbacks do not churn.
5. The older `retainedCompletedTake` state in `index.tsx` is hydrated once on mount and is not cleared in `handleMicFlowAuthTransition`. `RetainedTakeCard.onResume` can still call `showRetainedCompletedTake(retainedCompletedTake)` after an account switch. Mask and clear this prior-owner state immediately, then hydrate for the new owner with a generation/cancellation guard; the new selector hook alone does not protect that older card.
6. The current web export includes `/dev-preview` because `src/app/dev-preview.tsx` is an Expo Router route. Keep it as a local QA artifact outside `src/app` or remove it before any shipping/export gate; no deployment was made in this review.

Codex is adding an optional local Saved Drop field `takeTwoBaselineClientAttemptId` and a `getSavedTakeTwoPair()` helper in the data worktree. At Take Two save, set this field to the first take's stable `clientAttemptId` only when the first take belongs to the current owner and prompt/duration match. The hook exposes `pairedTakes` only for an explicit linked pair; use this instead of prompt filtering. It survives local hydration/relaunch without adding a database migration. Old unlinked pairs remain unpaired rather than being guessed from text. Expose a return path to that owner-scoped pair after relaunch.
