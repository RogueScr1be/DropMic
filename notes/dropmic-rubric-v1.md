# DropMic message-effectiveness rubric v1

## What changed

- Replaced provider-selected style labels and free-form normalized grades with 16 evidence-backed 0/1/2 judgments across Clarity, Structure, Specificity, and Concision.
- Drop Score is calculated in code from the 32 possible criterion points. Each dimension uses its raw eight available points; Free and Plus display the same four dimension scores and base score.
- The selected prompt mode, stored topic prompt, and selected duration shape expectations. Current mode profiles cover Cold Take, Freestyle, Interview Basics, Student Basics, Challenge Response, and an unknown-mode fallback. Pack advanced rubrics remain a separate paid capability and are not part of this shared score.
- Coaching selection is code-driven: one strongest criterion, one prioritized/lowest criterion, and one fixed 60-second drill objective. If every criterion scores 2, use a stretch drill. If task alignment scores 0, withhold the overall score.
- If every criterion scores 0, withhold the evaluation rather than fabricate a strength; the take remains available.
- Criterion points and rubric version persist on `analysis_results`. Exact excerpts, rationales, and reason codes persist only on `analysis_transcripts`, sharing its existing 30-day deletion boundary. Existing legacy style values are ignored by result parsing; no new style values are written.
- The Edge Function keeps the old seven-field result envelope for installed clients that omit `resultContractVersion`; the updated client requests the `dropmic-rubric-v2` envelope. Plus-only evidence is attached only after server-side entitlement resolution. An off-task result is returned without an overall score to old clients and with explicit `taskMet: false` to the updated client.

## Assumptions and validation

- All 16 checks apply across current core modes. Duration changes expectations for development, not weights or denominator.
- Core topic prompt IDs have a server-side prompt map; challenge attempts use the stored challenge prompt. Unknown custom/pack task IDs may lack authoritative task text; the evaluator must not invent it and may withhold the score. A trusted Pack task-context source is a follow-up.
- This is a product scoring hypothesis, not a validated scientific instrument. The accepted consented benchmark, human agreement review, dialect checks, and repeated-evaluation gates remain necessary before relying on score trends.
- Full persistence acceptance requires applying the migration in a disposable/local Supabase environment and running pgTAP. The Edge Function now passes Deno type checking against the same Supabase JS package version via a temporary local import map because this environment cannot reach `esm.sh`; the source import remains unchanged. No Docker/Postgres runtime is available here, so pgTAP remains unrun. No remote migration or Edge Function deployment is included.

## Risks and cost

- A context lookup adds one metadata read per analysis. It is owner-scoped in the Edge Function and adds no new table or index.
- The provider now emits criterion evidence/rationales; completion token ceiling rises from 1,200 to 2,400. Actual token use and per-read cost must be measured on a non-production fixture before production rollout.
- Rollout order: apply the additive migration, deploy the backward-compatible Edge Function, then release the client build. The legacy seven-field response path protects installed clients during TestFlight adoption.
- Transcript evidence is private and expires with `analysis_transcripts`; durable scores remain derived metrics and contain no transcript excerpts.

## Rollback and follow-up

- Roll back code to the previous Quick Read version and redeploy it before reversing the migration.
- The migration is additive and has a documented DOWN section. Do not drop the legacy `speaker_vibe` column in this release; older functions or records may still rely on it.
- Next: pgTAP in a disposable/local Supabase stack, Deno type/lint check, task-context fixture tests, calibration benchmark, then separately authorize deployment.

## QA follow-up: share card, score bars, Plus depth, and Take Two recovery

- Removed the score-challenge boast from shared cards; the card now invites the recipient to take the prompt.
- Score bars animate to their numeric score, so 50 fills half the track and 100 fills it completely.
- Plus receives the same four base dimensions, overall score, and concise coaching as Free, plus rubric anchors, exact transcript excerpts, and rationale. The Edge Function enforces Plus access before returning evidence; evidence stays within the private transcript's existing 30-day retention window.
- A failed second Quick Read can be retried once on the same analysis run only when its audio is pending deletion, unexpired, the result is absent, the failure code is allowlisted, and the shared retry budget remains. It creates no analysis run or quota unit. If retry cannot proceed, the UI preserves both Drops and the original comparison baseline.
- The QA screenshot showed a failed second Quick Read, not a failure in score comparison itself. The previous retry action re-requested an idempotent failed run and could not resume it; the explicit server-gated retry repairs that path.
- Validation is local only. The additive retry migration has not been applied, and no function was deployed or invoked. Database-level validation requires local Supabase/Docker and Edge Function type checking requires Deno; neither runtime is available here.
- No EAS build or TestFlight submission was created. Native QA of the result screen remains outstanding before release.

## Evidence rejection diagnostics follow-up (2026-11-19)

- The version 27 one-time retry reported only `progression / invalid_evidence`; no rejected provider value was retained, so the exact failure remains unknown.
- Local-only diagnostics preserve `invalid_evidence` and add one fixed subreason: `non_text`, `empty`, `overlong`, `unmatched`, or `ambiguous`. Rejection does not include the quote, transcript, prompt, provider response, or identifiers. Successful evidence still uses the exact unique transcript span; Free and Plus scores and entitlement-gated evidence remain unchanged.
- Schema/prompt/parser review: the provider prompt and schema descriptions now state the existing 28-word rationale cap and require a uniquely identifiable contiguous transcript excerpt. The parser still enforces grounding and returns the exact original transcript slice; JSON descriptions cannot enforce uniqueness by themselves. The schema and prompt permit a genuinely unscorable `-1`, while the parser intentionally fails the whole evaluation closed when any criterion uses it. These findings do not establish the cause of the exhausted run.
- The exhausted run is not eligible for another manual retry. Later deployment of diagnostics and observation of a naturally occurring failure require separate authorization.

## Optional evidence follow-up (2026-11-19)

- Production version 28 reported `main_message / invalid_evidence / unmatched`; the provider value was not retained. The exact cause of the mismatch remains unknown and that failed run must not be retried.
- The local contract now permits an empty evidence string in provider output. Scores and the one-strength/one-fix/one-drill result still require valid rubric judgments; matching failures do not turn a valid core read into a failed run. Every displayed excerpt must be a unique bounded span sliced from the original transcript. If any of the 16 excerpts is unavailable, omit all Plus evidence and explain its absence; Free and Plus keep identical base scores.
- Evidence remains in the private transcript row under its existing retention policy and is returned only after server-side Plus eligibility. Missing evidence is written as null, never placed in durable score metrics. This is a local change only; no production function or client was deployed in this checkpoint.

## Local persistence and compatibility check (2026-11-20)

- The checked-in rubric migration makes `analysis_transcripts.rubric_evidence` nullable JSONB and accepts SQL `NULL` in its object constraint. The local stack was three migrations behind the repository, so the rubric migration's UP section was injected at the test file's marked line inside `supabase/tests/quick_read_evidence_fallback.sql` and run in one local PostgreSQL transaction, then rolled back. On a fully migrated local stack, the test file runs directly. All 12 pgTAP assertions passed. No local fixture or schema change remained afterward.
- Synthetic owner, attempt, run, transcript, and result rows proved that a null evidence write and an update from verified evidence to null preserve the durable core result and scores. A complete 16-criterion evidence object was retrievable from the private transcript row. The result table has no evidence column. The local `authenticated` role has table-level SELECT on transcripts, but RLS is enabled with no transcript SELECT policy; the test checks the effective policy boundary. Contract tests separately prove Free receives no evidence and server-eligible Plus receives only verified evidence or no evidence.
- This is a database and contract test, not an end-to-end Edge Function request or production-schema query. The local stack's other unapplied migrations, the real Plus entitlement lookup, provider behavior, and native client display on installed builds were not exercised. The provider's bounded rationales are transcript-directed, but when excerpts are unavailable their semantic grounding cannot be verified independently.
- Legacy clients that omit `resultContractVersion` keep the seven-field response and do not display Plus excerpts. Existing v2 clients can parse a result without `rubricEvidence`, but older UI copy may incorrectly say it predates evidence-backed detail. A Metro refresh loads the corrected copy in a development client; installed release clients need a new app build for that wording. The server-only fallback is compatible with both. Rollback is a redeploy of the prior function version, without reverting the additive schema; already completed core results remain, while withheld quotes cannot be reconstructed.
