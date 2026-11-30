# Quick Read waiting-state handoff (2026-11-22)

> **Superseded.** The authoritative, reconciled implementation contract is [Quick Read stage handoff](../docs/quick-read-stage-ui-handoff.md). This note records the earlier proposal and must not be used to implement or verify the current UI.

This is an observation contract for Claude's UI work. It does not add progress telemetry or change Quick Read behavior. Source reviewed: `src/features/quick-read/QuickReadFlow.tsx`, `quick-read-service.ts`, `src/ui/DropWait.tsx`, and `supabase/functions/quick-read/index.ts` in this worktree.

## What the client can honestly observe

| Proposed UI state | Enter only when | Safe label |
| --- | --- | --- |
| `preparing` | `run()` starts; local session check and `request_quick_read` RPC are pending | Preparing your Quick Read |
| `uploading` | The RPC returned a newly `requested` run and the client is opening/uploading the local saved recording | Uploading your saved Drop |
| `waiting_for_result` | Upload completed or was correctly skipped, and `functions.invoke('quick-read')` is pending | Waiting for your Quick Read |
| `comparing` | Only for Take Two: the first read returned a validated result and `compareTakeTwo()` is pending | Comparing your two takes |
| terminal `result` / `error` | A validated completed response, comparison outcome, or thrown service error has settled | Use the existing result or recovery UI |

The current client exposes **only** `consent | processing | result | error`; `DropWait` loops a bucket animation labeled “Analyzing Drop” for all of `processing`. To display the proposed states, add an optional, typed stage callback to `startQuickRead`, emitted at the actual await boundaries above, and let `QuickReadFlow` own `comparing`. Keep the existing in-flight, take identity, account change, and request-generation guards before applying any late stage update. No stage should require a new backend request.

The RPC's returned `run.status` is a single snapshot, not live progress. An idempotent completed run or manual failed-run retry skips the client upload; never show `uploading` in those paths. The server may internally move through `uploading`, `transcribing`, `analyzing`, `retry_pending`, cleanup, and completion, but the current app has no subscription, polling, or streamed response for those transitions. Do not label the waiting screen “Transcribing,” “Scoring,” or “Cleaning up,” or show a percent, time remaining, or filling progress indicator. The function can also return `processing` (202); the client currently maps that to its existing safe error/recovery path, not a live progress update.

## Failure and interruption boundary

Keep `QuickReadFlow`'s existing error screen, authoritative `retryAvailable` handling, uncertain-retry status copy, and preserved local Saved Drop. Do not make the animation retry, poll, or dismiss the request. Closing the sheet invalidates its UI generation but does **not** cancel server work; a backgrounded JS request may resume, fail, or have an unknown outcome. On return, do not claim completion or safe retry without the existing authoritative response. A stale stage/result from another take or account must not replace the current screen. Take Two comparison failure keeps the completed Quick Read and both saved takes; do not present it as a failed read.

## UI and test boundaries

- Stage changes are discrete, without a synthetic percentage or timer. Reduced Motion uses stable visuals. VoiceOver announces each meaningful state at most once; it must still reach result and recovery controls.
- Hold mocked session/RPC/upload/function/comparison promises independently to prove each label appears only after its corresponding boundary. Cover skipped upload, retry, upload failure, function failure/202, comparison failure, close, account switch, and late take change. No production Quick Read or provider call is needed.
- Keep the score reveal, Plus entitlement, one-run-per-attempt, retry budget, audio retention, and cleanup contracts unchanged.

Physical-iPhone VoiceOver and Solari timing/hinge review remain release gates. Hold EAS and leave this work uncommitted.
