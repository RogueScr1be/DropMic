# Failure log

## 2026-12-05 — Direct-processing candidate still stopped at account-ready on simulator

- Candidate reconciliation: `/Users/thewhitley/Downloads/auth-direct-processing-candidate.patch` did not apply byte-for-byte because its first test hunk targeted an older untyped callback line. Existing typed callback and `authPath` changes were preserved; the remaining `SignupFlow` and regression-test hunks were reconciled manually.
- Mocked evidence: `SignupFlow.test.ts` and `auth-quick-read-native-handoff.test.tsx` passed 13/13; the mocked native flow dismissed Auth, showed Quick Read, and started one request only after native `onShow`.
- Live evidence: QA Metro on port 8085 served the QA checkout to the isolated UI-overhaul iPhone 16e. Settings showed an anonymous session before recording; one fresh 30-second take completed after the owner confirmed meter movement; one Upload tap showed Sign In before a fresh OTP request; OTP verification succeeded.
- Symptom: after verification, the simulator remained on `Your account is ready.` / `Your approved Quick Read upload is starting.` Quick Read and `Preparing your Quick Read` never appeared.
- Impact: Gate 3 remains open. No Quick Read request count or result persistence is claimed; no Done, second Upload, Retry, or provider retry was performed.
- Resolution: stopped at the first unexpected handoff state. PR #9 remains draft; no production action or EAS build.
- Guardrail: the mocked handoff is not sufficient evidence that the live modal dismissal path is wired to the reconciled candidate. Confirm the actual native `onDismiss` event and Quick Read `onShow` on the same checkout before spending another live read.

## 2026-12-05 — Auth success did not dismiss into Quick Read

- Symptom: on the isolated UI-overhaul iPhone 16e, after a fresh anonymous 30-second take with a confirmed moving meter, one Upload tap, and one fresh existing-account OTP, the Auth sheet remained on `Your account is ready.` / `Your approved Quick Read upload is starting.` Quick Read did not appear.
- Evidence: Sign In was visibly present before the OTP request; the post-verification Auth sheet remained mounted after repeated read-only observations. The pending Quick Read intent remained stored locally, so the client did not falsely clear it before the Quick Read presentation boundary.
- Category: acceptance handoff / native modal dismissal.
- Impact: Gate 3 is not proven; no Quick Read request count or result persistence is claimed. Do not press Done, Upload again, or retry the saved analysis from this ambiguous state.
- Resolution: stopped without pressing Done or making another request. No source or production change was made.
- Guardrail: treat a verified Auth-success sheet without a subsequent native dismissal and Quick Read `onShow` as a failed handoff; preserve the pending intent and require a fresh isolated run after the dismissal boundary is repaired.

## 2026-12-05 — Gate 3 session preflight was not anonymous

- Symptom: on the isolated iPhone 17 Pro Max simulator pass, after one fresh 30-second spoken take and one Upload tap, Quick Read opened directly and showed `Starting Quick Read…`; the expected Sign In modal never appeared, so no fresh existing-account OTP was requested.
- Evidence: the simulator's AsyncStorage auth-token entry was not a confirmed anonymous-session proof before recording; the prior pending intent had already expired. The fresh file was 30.21 seconds, 430,756 bytes, AAC 44.1 kHz stereo, with read-only measured energy of mean `-40.8 dB` and peak `-16.5 dB`. The run ended at the safe no-score state: `Quick Read paused safely` / `There was not enough reliable transcript evidence to score this take.` The current iPhone 17 Pro Max and its saved audio were preserved.
- Category: acceptance preflight / account isolation.
- Impact: Gate 3 is not proven; do not infer OTP auto-resume, request-count, or result persistence from this run. Do not retry the failed read merely to obtain a score.
- Resolution: stopped before any Retry, Done, second Upload, or additional OTP/provider test. No source or production change was justified.
- Guardrail: before recording, launch a fresh isolated simulator or clear only the disposable test account state and positively assert an anonymous owner/session. After Upload, assert that Sign In is visible before requesting any OTP; if Quick Read opens directly, stop and preserve the daily-read budget.

## 2026-11-23 — A Quick Read request could start with no owner baseline at all

- Symptom: `QuickReadFlow.run()`'s staleness guard (`isStaleRequest()`) captures `sessionIdentity.current.initialized`/`.userId` once at request start to detect a later owner change. If `run()` started *before* the owning `subscribeToPlusDisplaySession` callback had ever fired — plausible on a fast tap, and guaranteed in any test that doesn't explicitly confirm an owner first — `requestOwnerKnown` was `false` for that request's entire lifetime, silently disabling the owner half of the guard. A subsequent owner change would still be caught by the `requestGeneration` bump the change itself triggers, but only as a side effect, not as something the guard itself guaranteed.
- A real companion gap this exposed: `subscribeToPlusDisplaySession` returned a no-op unsubscribe and never called its callback at all when Supabase isn't configured — meaning a caller that (correctly) waits for owner confirmation before starting would have waited forever in that case, with the request's real "not configured" error never surfacing.
- Resolution: `run()` now refuses to start until `sessionIdentity.current.initialized` is true (anonymous or signed-in both count); `autoStart` gained a reactive `ownerConfirmed` flag so a pending auto-start correctly retries once the owner is confirmed instead of being silently swallowed by `autoStartHandled.current` already being set. `subscribeToPlusDisplaySession`'s unconfigured branch now signals `onUnavailable` without invoking the owner callback, so `QuickReadFlow` can show the existing `not_configured` error before processing, stage updates, telemetry, or `startQuickRead`; configured `null` remains a confirmed anonymous owner.
- Guardrail: a staleness guard that captures a baseline "at request start" is only as strong as the guarantee that a baseline exists yet. Before trusting `requestOwnerKnown && ...`-style conditionals, gate the action itself on the baseline being known first — don't let "unknown" silently degrade to "unchecked" for that request's whole lifetime. Every owner-resolution helper must distinguish backend-unavailable from confirmed anonymous; never use `null` as both states.

## 2026-11-23 — Reconstructed patch contained a malformed unified-diff hunk

- Symptom: the handoff patch failed `git apply --check` with `patch fragment without header` / `corrupt patch` diagnostics after manually assembling a hunk with incorrect old/new line counts.
- Category: tooling / patch-integrity failure.
- Resolution: corrected the target-relative patch and validated it with `git apply --check` against `/Users/thewhitley/MicDrop-ui-overhaul`; no malformed patch was applied to the UI worktree.
- Guardrail: generate or preserve exact unified-diff headers, run `git apply --check` against the exact target before handoff, and treat any hunk-count or fragment error as a failed artifact rather than a source regression.

## 2026-11-23 — One Jest worker SIGSEGV remained inconclusive

- Symptom: one UI-overhaul full-suite Jest worker terminated with SIGSEGV. This was not evidence of an app regression, but it was not proven harmless.
- Test/environment record: `/Users/thewhitley/MicDrop-ui-overhaul`, `npm test` (`jest --runInBand`), Expo Jest preset, Node `v24.13.1`, npm `11.8.0`, Jest `29.7.0`, macOS `26.7.3` on Darwin arm64. The exact crashing test/worker output was not preserved beyond the single-worker termination.
- Follow-up: the clean focused rerun passed, and the subsequent full 529-test pass was sufficient to continue. No recurrence was observed in the recorded reruns; investigate the first failing worker, native-driver animation cleanup, and the exact test subset if SIGSEGV recurs.
- Guardrail: do not suppress or classify a worker SIGSEGV as harmless from one clean rerun. Preserve the command/output, rerun the smallest implicated test pair, then rerun the full suite before changing test or animation infrastructure.

## 2026-11-22 — A leaked real native-driver animation timer crashed an unrelated later test file

- Symptom: `npm test` crashed the entire Node process (no Jest summary at all, just a thrown `TypeError: ReactNativePrivateInterface.getNativeTagFromPublicInstance is not a function` from inside `AnimatedProps._connectAnimatedView2`) when run as the full suite, even though every individual test file passed cleanly on its own.
- Cause: most of `src/ui/DropWait.test.tsx`'s tests rendered `DropWait` with real motion (`reducedMotion: false`) and never stubbed `Animated.loop`, relying only on `tree.unmount()` to clean up. `react-test-renderer` has no real native host view to connect to, so a real `useNativeDriver: true` `Animated.timing` step that fires after a test's own `unmount()` (because Node's real timers are process-global, not sandboxed per test file) can crash a *different*, unrelated test file running later in the same Jest worker. One existing `stubLoop()` helper already existed in the file and was used in only 2 of 9 tests; the other 7 — plus two new ones added the same session — left the real loop running.
- Reproduction: confirmed with `npx jest src/ui/DropWait.test.tsx src/features/quick-read/r0f-d-take-two.test.ts --runInBand` — crashed every time before the fix, passed cleanly (42/42) after.
- Resolution: moved `stubLoop()` into a `beforeEach` so every test in the file runs against a stubbed `Animated.loop`; no test starts a real native-driver timer. The two tests that assert on loop/animation call counts now read from the shared `beforeEach`-created stub instead of calling `stubLoop()` themselves.
- Guardrail: any RN component test that can render with motion enabled must stub `Animated.loop`/`Animated.timing`/`Animated.parallel` for every test in the file (a file-level `beforeEach`, not a per-test opt-in) — never rely on `unmount()` alone to stop a real native-driver animation in `react-test-renderer`, since a leaked real timer can crash a different, unrelated test file in the same worker, not just the one that created it.

## 2026-09-08 — Catalog-valid multi-segment timezones rejected

- Root cause: a valid structured platform identifier was constrained by an incomplete hand-written regex accepting only one slash. Both Mic Flow RPCs rejected `America/Indiana/Indianapolis`, despite its presence in PostgreSQL's timezone catalog; B1B live acceptance was 23 passed / 1 failed.
- Category: architecture/validation assumption.
- Blast radius: requested and stored timezone validation in the completion and snapshot RPCs; owners using affected zones cannot receive normal Flow behavior.
- Resolution: forward migration `20260908000000` replaces only the two deployed definitions' timezone handling with exact catalog membership. Previously applied migrations remain unchanged. Local rollback restores the exact known-limited definitions for proof only.
- Local validation caught missing statement terminators when assembling `pg_get_functiondef` output. Both files now terminate each returned definition explicitly; the clean reset must pass before remote deployment.
- Guardrail: validate PostgreSQL-owned identifiers against PostgreSQL's authoritative catalog and test nontrivial valid values, including multi-segment and catalog-recognized symbolic names. Do not normalize caller identifiers.

## 2026-07-18 — Expo dependencies were not installed after scaffold

- Symptom: `npx expo install` could not determine the Expo SDK version.
- Cause: the foundation was intentionally created with `create-expo-app --no-install`.
- Resolution: ran `npm install` before adding SDK-compatible dependencies.
- Prevention: run dependency installation before any Expo CLI command that resolves project modules.

## 2026-07-18 — Countdown interruption could leave a stale start callback

- Symptom: backgrounding during the 600 ms countdown left the timer callback able to call `audio.start()` and dispatch completion after the state had changed.
- Cause: interruption handling only watched `recording`, and the delayed callback did not verify that the state was still `countdown`.
- Resolution: countdown is now interruptible, its timer is cleared, stale callbacks fail closed and stop any late-started recorder, and interrupted recordings are deleted after stop when a URI is returned.
- Regression coverage: state-machine test for countdown interruption and the stale callback contract.

## 2026-07-18 — Rapid double-tap could dispatch an invalid second start

- Symptom: two start taps in quick succession could send `BEGIN_COUNTDOWN` twice; the store correctly failed closed into `error`, but the user-visible result was not a safe no-op.
- Cause: the start handler had no in-flight guard while permission/preparation was asynchronous.
- Resolution: added a start in-flight guard plus a current-state check before beginning countdown.
- Regression coverage: repeated-start transition test and Chromium flow.

## 2026-07-18 — Playback and local deletion errors were not surfaced

- Symptom: failed playback initialization or a failed file deletion could reject outside the state machine, leaving the UI in `completed` without an actionable error.
- Cause: `seekTo`, playback, and deletion promises were not handled by the screen.
- Resolution: await playback seek, catch playback/deletion failures, and route completed-state failures to `error` while retaining the local URI for retry.
- Regression coverage: completed playback-failure state test.

## 2026-07-18 — Safari acceptance execution blocked by local automation policy

- Symptom: SafariDriver 26.6 refused to create a session.
- Cause: Safari requires “Allow Remote Automation” to be enabled interactively; `safaridriver --enable` requested an administrator password that was not available to this run.
- Resolution: no Safari result or MIME claim was made. Manual Safari validation remains a release gate.

## 2026-07-18 — Native behavior execution blocked after simulator build

- Symptom: the iPhone simulator opened an “Open in MicDrop?” URL confirmation sheet that could not be accepted.
- Cause: macOS accessibility event injection was unavailable in this environment.
- Resolution: iPhone 16e simulator and iPad Pro 13-inch simulator were build-verified only; no native recording behavior was claimed.

## 2026-07-18 — Simulator dev client attached to an unrelated Metro bundle

- Symptom: direct launch of the installed MicDrop development client displayed a `fast-food-v3` `expo-keep-awake` module error.
- Cause: the development client retained or resolved an unrelated Metro bundle on the shared LAN port; no native UI automation was available to select the MicDrop URL.
- Resolution: restarted MicDrop Metro, cleared and reinstalled the simulator app, and verified the limitation persisted. Simulator interaction was not claimed; physical iPhone audio remains the required native gate.

## 2026-07-18 — Browser acceptance harness initially missed the required 30-second target

- Symptom: the first reinforced Chromium attempt waited for automatic completion while the default duration was 60 seconds and the test timeout was 30 seconds.
- Cause: the acceptance test did not select 30 seconds before starting and used a timeout shorter than the required duration.
- Resolution: selected the 30-second option and extended only the test timeout. The final Chromium run passed automatic stop, output-size, MIME, interruption, playback, deletion, and retry checks.

## 2026-07-18 — Native and Safari validation unavailable in this pass

- iPhone, Android, iPad, and Safari require a real device/browser manual run.
- No platform result is claimed until those checks are performed.

## 2026-07-18 — Stale Metro collision during R0B preflight

- Symptom: an unrelated `fast-food-v3` Expo process was running `expo run:ios --device` and could serve the wrong bundle to a MicDrop development client.
- Cause: shared local Metro processes and ports were not scoped to the repository.
- Resolution: stopped the unrelated processes before MicDrop validation and added a fixed-port, cache-clearing launcher.
- Durable guardrail: from `/Users/thewhitley/MicDrop`, run `npm run start:micdrop`; verify `http://127.0.0.1:8082` before launching a simulator. Stop any other Expo/Metro process first.

## 2026-07-18 — Repeat attempts re-requested permission from the ready state

- Symptom: after an interruption or completed take, the next first-use attempt could fail closed when the UI revalidated microphone permission.
- Cause: the R0A state machine accepted permission requests only from `idle` and `permission_denied`, while R0B intentionally rechecks permission before every local attempt.
- Resolution: allow `ready:REQUEST_PERMISSION` to enter the existing permission boundary; no adapter change was required.
- Regression coverage: recording-machine test covers pre-permission duration selection, denial, and a subsequent permission request.

## 2026-07-18 — Late attempt callbacks could race a retry

- Symptom: a stop, start, or interruption callback from the previous attempt could arrive after retry and mutate the new attempt.
- Cause: asynchronous audio operations outlived the UI attempt that started them.
- Resolution: the screen now invalidates an operation generation on retry/delete/interruption and checks it before committing asynchronous results.
- Regression coverage: existing stale-completion state-machine coverage plus Chromium interruption/retry acceptance.

## 2026-07-18 — Local Supabase RLS runner unavailable

- Symptom: `npx supabase test db` could not connect to Postgres.
- Cause: Docker is not installed/running in this environment, so the local Supabase database stack could not start.
- Resolution: added the migration and pgTAP checks but did not claim executed RLS, OTP, or deletion behavior. Run `npx supabase start && npx supabase test db` before backend acceptance.
- Prevention: keep a Docker-backed Supabase validation step in the release checklist.

## 2026-07-18 — Dependency audit reports 11 moderate Expo/toolchain findings

- Symptom: `npm audit --json` reports 11 moderate findings.
- Cause: the Expo 57 dependency tree contains `@expo/cli`, config plugins, `xcode`, and `uuid` advisories.
- Classification: `expo` and `expo-splash-screen` are direct package entries; the other nine findings are transitive. The affected CLI/config/Xcode paths are build-time tooling and are not bundled into the shipped JS/native runtime. No non-breaking remediation was available; npm suggested an unrelated major Expo 46 change.
- Resolution: did not run `npm audit fix` or force upgrades. Reclassify after the next supported Expo patch line is available.

## 2026-07-18 — iOS Release build emitted a Metal toolchain path warning

- Symptom: iPhone 16e and iPad Pro 13-inch Release builds succeeded with a warning that a deprecated simulator Metal toolchain search path was missing.
- Cause: Xcode 26.6 simulator toolchain configuration, outside MicDrop source.
- Resolution: no source change; both builds completed with zero errors. Revisit if a future Xcode version turns the warning into a build failure.

## 2026-07-18 — R0C.1 live Supabase acceptance could not start

- Symptom: the repository had no configured development Supabase URL, anon key, CLI access token, or running Docker/Postgres stack.
- Evidence: `npx supabase projects list` returned `LegacyPlatformAuthRequiredError`; environment presence checks were false for all Supabase variables; Docker was unavailable.
- Resolution: ran all local TypeScript, lint, Jest, Chromium, web-export, and diff checks; performed a sanitized static migration review; made no source or ownership workaround and claimed no live Auth, OTP, RLS, or deletion result.
- Prevention: before the next acceptance pass, configure disposable non-production project credentials locally, set OTP redirect URLs, authenticate the CLI, and start Docker for pgTAP.

## 2026-07-19 — R0C.2 public Supabase access works but CLI deployment is blocked

- Evidence: the supplied project endpoint returned HTTP 200 from `/auth/v1/settings`; anonymous sign-ins and email auth were enabled. A disposable anonymous session was created successfully and returned a UUID.
- Blocker: `npx supabase link --project-ref bxoqbbzabubvdbxqquyt` returned `LegacyPlatformAuthRequiredError` because no personal access token was available.
- Resolution: wrote only the supplied public URL, publishable key, and project ref to ignored `.env.local`. Did not push migrations or claim OTP, RLS, ownership, or deletion acceptance.
- Prevention: set `SUPABASE_ACCESS_TOKEN` or complete `npx supabase login` locally, verify the project identity, then run `npx supabase link` and `npx supabase db push`.

## 2026-07-19 — Disposable OTP delivery was not observed

- Flow: created a disposable `mail.tm` mailbox, created an anonymous Supabase session, and called `auth.updateUser({ email })` successfully.
- Symptom: no OTP message arrived during a 90-second poll. A first disposable provider returned HTTP 403 before mailbox creation.
- Resolution: no verification, UUID equality, redirect, or account-conversion claim was made. No source change was made; validate SMTP/provider delivery and Auth email templates after migration deployment.

## 2026-07-20 — Account deletion RPC was executable by anon

- Symptom: live metadata inspection showed `public.delete_my_account()` was `SECURITY DEFINER` with `search_path = ""`, but `has_function_privilege('anon', ..., 'execute')` returned true.
- Cause: the original migration revoked execution from `PUBLIC` but did not explicitly revoke a direct `anon` grant.
- Impact: an unauthenticated role could invoke the high-blast-radius deletion RPC if it had a request path to the function.
- Resolution: stopped deletion testing; added migration `20260720100000_restrict_account_deletion.sql` to explicitly revoke `anon` and `public`, retain execute only for `authenticated`, and deploy it before continuing acceptance.

## 2026-07-20 — Repeated account deletion returned success

- Symptom: after the first live deletion invalidated the session, a second call to `delete_my_account()` returned success instead of an error.
- Cause: the function used `delete from auth.users where id = auth.uid()` without checking whether the JWT subject still existed; zero deleted rows were treated as success.
- Resolution: added `20260720110000_reject_repeated_account_deletion.sql` to require the authenticated subject to exist before deletion, then redeploy and rerun the cascade/repeated-invocation checks.

## 2026-07-20 — Linked development project region differs from requested region

- Evidence: authenticated project listing identifies `MicDrop` as `ACTIVE_HEALTHY` in `us-west-2`.
- Context: the R0C setup requirement specified North Virginia, normally `us-east-1`.
- Resolution: no project move or source change was attempted. Security acceptance continued against the confirmed disposable MicDrop project; owner decision is still required if North Virginia is mandatory.

## 2026-07-20 — R0C.3 OTP delivery proof has no approved mailbox path

- Symptom: the linked MicDrop project has email auth and anonymous sign-ins enabled, but this acceptance environment has neither a verified Resend SMTP configuration available for inspection nor the exact Supabase project-owner email available for a controlled test.
- Impact: no OTP delivery, email verification, anonymous-to-email UUID equality, callback, or post-conversion recovery result can be claimed. The existing `updateUser` request-acceptance result is not delivery evidence.
- Resolution: did not send to an inferred address or reuse a disposable mailbox. Local application checks and the live R0C.2 security harness remain green; acceptance is waiting on approved SMTP/owner-mail configuration.
- Prevention: configure a MicDrop-owned verified sender in Supabase Auth or provide the exact project-owner mailbox before rerunning the final OTP gate. Keep all SMTP credentials in Supabase, never in the client or repository.

## 2026-08-14 — R0D-A Storage policy regex rejected valid owner uploads

- Symptom: the owner could create an `analysis_runs` row, but uploading the server-generated `.wav` object failed with a Storage RLS violation.
- Cause: the foundation migration over-escaped the filename separator as `source\\.`; the valid `source.wav` path did not match the policy regex.
- Resolution: deployed the narrow follow-up migration `20260814000000_r0d_a_storage_policy_regex_fix.sql` with `source\\.` and reran the live owner/cross-user acceptance.
- Guardrail: every Storage RLS regex/pattern change requires a positive owner-upload test plus negative cross-user upload, read, delete, and analysis-start tests before acceptance. A successful Storage delete response with zero deleted objects is a protected no-op, not proof of deletion.

## 2026-08-16 — R0D-B live harness stripped the server-owned Storage folder

- Symptom: the owner-created `analysis_runs` row was valid, but the R0D-B harness received a Storage RLS denial before any provider call.
- Cause: the harness removed the `quick-read/` folder from the server-owned object path before calling Storage. The app correctly uploads the complete `quick-read/{user_id}/{attempt_id}/source.<ext>` path, and the deployed policy intentionally requires that folder.
- Resolution: corrected both live harnesses to pass the complete server-owned path; no RLS policy or application upload contract was changed.
- Prevention: acceptance scripts must use `analysis_runs.audio_object_path` verbatim and must assert that owner upload and cross-user denial are both exercised against that exact path.

## 2026-08-16 — R0D-C orphan-storage query used the wrong owner-id type

- Symptom: the lifecycle-hardening migration was rejected by the linked development database before application, with `operator does not exist: uuid = text` in the orphan Storage query.
- Cause: this project's `storage.objects.owner_id` column is `text`, while `auth.users.id` is `uuid`.
- Resolution: compare `auth.users.id::text` to `storage.objects.owner_id`; no partial migration was accepted.
- Prevention: inspect deployed system-table column types before adding cross-schema cleanup queries, then run a dry-run and linked migration push before Edge Function deployment.

## 2026-08-16 — R0D-C feedback retry was rejected by the terminal-state guard

- Symptom: a transient feedback failure returned `analysis_persistence_failed` instead of retrying to success.
- Cause: the retry loop correctly retained the persisted transcript, then resumed from `uploading` directly to `analyzing`; the transition guard allowed `uploading` to enter transcription but not analysis.
- Resolution: allow `uploading → analyzing` for the persisted-transcript retry path. Retry limits and terminal-state protections remain unchanged.
- Prevention: lifecycle transition tests must cover both transcription retries without a transcript and feedback retries with a persisted transcript.

## 2026-08-16 — R0D-C expiry fixture violated the run retention invariant

- Symptom: the live harness could not mark failed audio expired because its update set `audio_expires_at` before `requested_at`.
- Cause: `analysis_runs` intentionally requires both retention deadlines to be after `requested_at`; the fixture used `now() - interval '1 minute'`, which could precede the request timestamp for a newly created run.
- Resolution: set the fixture deadline to `requested_at + interval '1 second'`, which remains schema-valid and is already expired when cleanup runs.
- Prevention: lifecycle harnesses must create expired timestamps that satisfy row-level retention constraints rather than overwriting them with arbitrary past times.

## 2026-08-16 — R0D-C Storage deletion evidence needed a consistency wait

- Symptom: immediately after a successful Storage removal, the first authenticated object read could still report the object as present even though the cleanup path had removed it from the development Storage catalog.
- Resolution: the lifecycle harness now polls for confirmed object absence before accepting successful, expired-audio, or account-deletion cleanup.
- Prevention: Storage deletion acceptance must verify absence after a bounded consistency window, not rely on a single immediate read.

## 2026-08-16 — R0D-C abandonment fixture was normalized by the update timestamp trigger

- Symptom: the cleanup harness could not create a stale active run because the normal `set_updated_at` trigger replaced the backdated timestamp with the current time.
- Resolution: the development-only fixture now backdates `updated_at` inside a single transaction with `session_replication_role = replica`; no production trigger or cleanup behavior changes.
- Prevention: lifecycle fixtures must account for production timestamp triggers when constructing old-row conditions.

## 2026-08-17 — Manual cleanup acceptance was treated as scheduled retention proof

- Root cause: the R0D-C harness invoked the cleanup function directly; no production scheduler or monitored recurring invocation is configured in the repository.
- Category: retention/operations.
- Blast radius: failed audio and expired transcripts can remain beyond their contractual deadlines if the cleanup function is not invoked.
- Resolution: D2-A Core retains verified deletion and bounded cleanup locally; the production scheduler and live retention harness are deferred to D2-A Ops.
- Guardrail: do not claim automatic retention is active; no real-user or paid launch may occur until D2-A Ops, D2-B, and D2-C pass.

## 2026-08-17 — Database account deletion was treated as Storage deletion proof

- Root cause: `delete_my_account()` deletes `auth.users` and relies on database cascades; Storage objects are outside those cascades.
- Category: privacy/data lifecycle.
- Blast radius: user-owned Storage objects can survive account deletion until a separate cleanup path runs.
- Guardrail: account deletion is incomplete until database rows and Storage objects are independently verified absent.

## 2026-08-17 — Successive recordings reused client Quick Read identity

- Root cause: the client retained `serverAttemptId` and the Quick Read idempotency key after a completed take was retried or deleted.
- Category: client state/idempotency.
- Blast radius: a later recording can return an earlier result, bind to the wrong attempt, or fail an idempotency-key ownership check.
- Guardrail: every distinct recording must receive a fresh server attempt ID and idempotency key; retries of the same take alone may reuse them.
- Resolution: R0D-D1 now rotates the local take identity and idempotency key, clears the server attempt at retry/delete boundaries, and rejects stale Quick Read results/errors. The deterministic client suite covers same-take reuse, new-take rotation, auth continuity, delete-to-new-recording isolation, and late-result protection.

## 2026-08-17 — Retry timeout arithmetic can exceed the Edge Function budget

- Root cause: the function allows two global retries while each provider request can wait 45 seconds; four sequential provider calls can reach approximately 180 seconds.
- Category: reliability/cost.
- Blast radius: transient failures can exceed the Edge Function wall-clock limit, leaving runs active or requiring cleanup recovery.
- Guardrail: calculate the worst-case provider and persistence budget below the platform limit and test timeout exhaustion explicitly.

## 2026-08-17 — Monetization schedule assumed absent product surfaces and Pack inventory

- Root cause: the proposed schedule assumed modes, history, Mic Flow, challenges, analytics, paid value, and Pack content that are not present in the repository.
- Category: planning/scope.
- Blast radius: the August 31 paid-release target is not credible for a single builder and would encourage unsafe bundling.
- Guardrail: replan from repository evidence after the R0E contract, lifecycle repair, and minimum Free gates are accepted.

## 2026-09-09 — Stop semantics previously finalized instead of pausing

- Root cause: the first-use screen used one `stopRecording()` path for the Stop button and automatic duration completion.
- Category: client recorder lifecycle.
- Blast radius: users could not pause/resume a Drop, and a visible Stop could create a completed attempt, recovery metadata, and Mic Flow work before the user intended to finalize.
- Guardrail: Stop must dispatch pause only. Zero remaining time is the only automatic finalization path, and completion is exposed only after finalize and verified local recovery save.

## 2026-09-09 — Local completion persistence ran after Flow and was not verified

- Root cause: completion was detected from the already-completed state, then Mic Flow submission was launched before unclaimed-attempt persistence; missing Flow identity also skipped local persistence.
- Category: client ordering/idempotency.
- Blast radius: a valid local recording could appear completed without reliable recovery metadata, or Flow work could start before the local recovery contract was durable.
- Guardrail: UI-D2 finalizes once, writes and reads back local recovery metadata, then enters completed state and starts Mic Flow. Persistence failure keeps the finalized URI recoverable and exposes Retry Save without refinalizing.

## 2026-09-09 — New recorder component tests are outside the default Jest matcher

- Root cause: repository Jest config matches `src/**/*.test.ts`, while UI-D2's authorized component and hook tests are `.test.tsx`.
- Category: validation configuration.
- Blast radius: `npm test` can pass without executing the new `HoldToCancel` and `useLocalAudioRecorder` component tests.
- Guardrail: run `npx jest --runInBand --testMatch '**/*.test.tsx' --runTestsByPath src/features/recording/HoldToCancel.test.tsx src/features/recording/use-local-audio-recorder.test.tsx` for UI-D2 until a later authorized config change expands the matcher.

## 2026-09-09 — Simulator bundle identity drift was masked by Metro JavaScript

- Root cause: a stale generated and installed iOS development client used the obsolete bundle identifier while still loading current JavaScript from Metro.
- Category: native identity/build hygiene.
- Blast radius: simulator evidence could appear to validate the current build while actually exercising an older installed bundle identity.
- Resolution: regenerate ignored native state from `app.json`, build the generated `.xcworkspace`, install the fresh `.app`, and prove `CFBundleIdentifier` from the installed bundle before accepting simulator evidence.
- Guardrail: sanitized native-build copies must exclude nested `.DerivedData`, module caches, build outputs, protected artifacts, and stale generated `ios/` state. Do not count an old app loading current Metro JavaScript as bundle-identity proof.

## 2026-09-14 — Hold-to-cancel threshold left a live timer after firing

- Root cause: the hold control kept its interval alive after invoking cancellation, and its release guard could be reset before a later gesture event arrived.
- Category: client gesture lifecycle.
- Blast radius: a completed hold could continue dispatching timer work, and a post-threshold release could be misclassified as an early release.
- Resolution: QA7-C clears the timer and gesture state before invoking the existing confirmed cancellation path; post-threshold release is ignored.
- Guardrail: destructive hold gestures must distinguish early release from threshold completion and clean up on threshold, interruption, and unmount.

## 2026-09-14 — Cold anonymous Mic Flow owner creation raced its UI timeout

- Symptom: the iPad could display `Could not prepare your local recording owner` even though the native Supabase anonymous signup completed shortly afterward and persisted a valid session.
- Root cause: owner preparation used a 750ms caller timeout around a non-cancellable anonymous signup. Native signup completed at approximately 852ms, so the caller returned failure while the original operation continued.
- Resolution: owner preparation now uses a 5000ms bound, shares one underlying session-establishment operation across concurrent callers, and only clears its in-flight reference after that operation settles. A later retry rechecks the persisted session before creating another anonymous owner.
- Diagnostics: development-only diagnostics retain `timeout`, `network`, `auth`, `invalid_session`, and `unknown` classifications without logging tokens, user IDs, email addresses, or provider metadata. The user-facing message remains concise.
- Guardrail: never place an aggressive timeout around non-cancellable identity creation, and never automatically retry while the original identity operation remains unresolved.

## 2026-09-14 — Parent recording orchestration reused a consumed TakeIdentity

- Symptom: after one completed Drop, Completion → close → New Drop and Keep/Delete Saved Drop → new recording reused the prior client attempt and Quick Read idempotency identity. The iPad's second completion persisted successfully but its bell was suppressed as a duplicate attempt.
- Root cause: the parent allocated a pending identity at mount and `beginRecording()` assumed it was always fresh. Existing explicit `beginNewTake()` paths were safe, but ordinary fresh-recording and retained-take start paths had no consumed marker.
- Category: client lifecycle/idempotency.
- Blast radius: completion-bell deduplication, Mic Flow completion identity, local recovery overwrite, Quick Read result/idempotency ownership, and server attempt uniqueness.
- Resolution: QA7-D-R3B adds a canonical ref-backed pending/consumed lifecycle. Owner-preparation failure and permission denial leave pending identities unchanged; permission success consumes once; a later start rotates a consumed identity once. Existing retry, delete, Hold-to-Cancel, and Take Two preallocation paths create pending replacements and do not rotate twice.
- Guardrail: a pending TakeIdentity may be consumed by exactly one recording attempt. Same-take retries, playback, recovery, auth conversion, persistence retry, and Quick Read retry preserve it; every later genuine recording receives a fresh identity. Parent-orchestration tests must cover both normal and retained-take start paths.

## 2026-09-14 — Countdown cancellation finalized a never-started web recorder

- Symptom: after Keep Saved Take and Start, cancelling during the countdown left one blob URL in the browser audio proof before the saved Drop was reopened.
- Root cause: `discardTransientRecording()` called `finalize()` while the recorder phase was only `prepared`; Expo web's `stop()` creates a blob URL even though recording never started, and cleanup then revoked that transient URL.
- Category: client recorder/blob lifecycle.
- Blast radius: countdown cancellation and unmount could create unnecessary web blobs; retained playback itself was not revoked prematurely.
- Resolution: prepared cancellation now resets the recorder lifecycle without finalizing. Blob revocation is centralized and idempotent, and retained web blobs are released on unmount only after playback cleanup.
- Evidence: Playwright audio proof passes 8/8; recorder TSX suites pass 20/20; native Release logs show one MP3 playback per controlled completion identity on both simulators.
- Guardrail: never finalize a prepared-but-never-started recorder; revoke replaced, abandoned, failed, deleted, and unmounted blob URLs exactly once after any active player releases them.

## 2026-09-14 — Dismissing a completed take left duration selection on a completed machine

- Symptom: after completing a Drop, using Play/Pause, closing the completion view, choosing New Drop, and selecting a different duration, the UI entered `LOCAL RECOVERY` with `Invalid recording transition: completed -> SELECT_DURATION`.
- Root cause: `closeCompletedTake()` changed only presentation state while the recording machine remained `completed`; the duration control then exposed and dispatched an event that was illegal for the underlying machine state.
- Resolution: `closeCompletedTake()` now stops playback, checks the live machine state, and dispatches the existing state-only `completed -> idle` `DELETE_RECORDING` transition before exposing duration selection. The transition does not delete the persisted retained take, revoke its audio, clean up the recorder URI, rotate identity, or invoke backend work.
- Evidence: the exact saved-take restart path passed in Playwright and on Release iPhone 16e and iPad Pro 13-inch (M5) simulators. Each device completed distinct 30-second and 60-second identities, retained Saved Drop playback remained available, and reopening the Saved Drop produced no bell replay.
- Guardrail: presentation state must never expose controls whose events are illegal for the underlying recording-machine state; guard completion retirement against repeated dismissal and keep retained-take ownership separate from transient machine state.

## 2026-09-16 — QA7 final reconciliation

- Status: QA7 is a CONDITIONAL PASS based on the accepted native/manual and automated evidence recorded through QA7-D-R7F.
- Accepted evidence: copy, the exact 20-prompt catalog, mirrored PromptCard quotes, the normal-flow closing-quote repair, recognizable settled uppercase `I` in portrait and landscape, completion animation and Reduced Motion, one bell per distinct identity with no reopen replay, cold anonymous-owner timeout/single-flight repair, pending/consumed TakeIdentity rotation, recorder blob cleanup, saved-take completion-dismissal retirement, genuine 1,500ms Hold to Cancel, iPhone/iPad rotation with retained playback, and scrollable compact-landscape content.
- Superseded findings: R6 landscape “clipping” was offscreen content reachable by native scrolling; R7A’s nested-flex diagnosis was disproven; R7B was fully rolled back; and R8A found no prompt-data or settled-render loss for uppercase `I`. These remain historical findings, not current defects.
- External caveats: physical-device VoiceOver, physical-device silent-mode/audio-session behavior, and live OTP without an authorized mailbox remain pending. The development Metro audio-path defect remains separate; embedded Release assets passed.

## 2026-09-17 — Automatic audio mode did not respect the physical silent switch

- Symptom: automatic Solari clacks and the completion bell were configured with `playsInSilentMode: true`, so the process-global audio session could bypass the iPhone silent switch. Explicit Saved Drop playback intentionally requires the opposite behavior.
- Root cause: Expo audio mode is process-global and the automatic, recording, and explicit-playback boundaries did not share serialized mode ownership or consistently restore the automatic mode.
- Resolution: QA7-I centralizes serialized automatic, explicit-playback, and recording modes; automatic sounds request `playsInSilentMode: false`, explicit Saved Drop playback requests `playsInSilentMode: true`, and recording/playback cleanup restores automatic mode without blocking completion on nonessential audio failures.
- Evidence: focused QA7-I tests, affected TSX suites, full Jest, typecheck, lint, web export, and Playwright responsive/audio proof passed. Physical mute-switch behavior remains unverified because no physical iPhone was connected; do not claim it as passed.
- Guardrail: preserve the physical silent-mode matrix as a release check and do not deploy until it passes. Authorized live OTP also remains a release check; VoiceOver is waived from the current demo gate because the observed problem was device-level.

## 2026-09-24 — QA8B orphan-audio hygiene required a bounded deletion boundary

- Symptom: two Quick Read audio objects remained in Storage without a matching analysis run or attempt reference.
- Root cause: orphan cleanup required an explicit server-side enumeration boundary; a broad Storage sweep would not prove age, owner/path integrity, or absence of durable references before irreversible deletion.
- Category: Storage lifecycle/privacy.
- Resolution: migration `20260920000000_qa8b_orphan_audio_rpc.sql` (commit `d81c31f`) added the service-role-only `list_orphaned_quick_read_objects()` RPC. It limits candidates to Quick Read source paths older than 24 hours, requires a non-null owner matching the path, excludes every matching run and attempt, and caps results at 50. The dedicated cleanup secret was rotated through macOS Keychain and Supabase. After a fresh `0 / 0 / 0 / 2` preflight, one authenticated `quick-read-cleanup` v4 request returned HTTP 200 and deleted exactly two orphans with zero failures or ambiguities; the post-cleanup aggregate was `0 / 0 / 0 / 0`.
- Impact: no stale runs, linked audio, transcripts, provider calls, quota units, Take Two activity, or repository files changed. The deletion was intentionally irreversible.
- Rollback limit: code and migration definitions can be reverted only with a reviewed forward migration and function-compatibility check; deleted Storage objects cannot be recovered by rollback. Automatic scheduling and recurring retention monitoring remain unaccepted.
- Guardrail: require the immediate aggregate preflight to remain `0 / 0 / 0 / 2` for this scoped operation, keep the cleanup header secret out of the repository and logs, and never invoke the combined endpoint when another cleanup category is nonzero without separate authorization.

## 2026-11-09 — Take Two retry repeated an idempotent terminal request

- Symptom: a failed second Quick Read remained stuck; its retry control called the ordinary idempotent request path and returned the same terminal failure, so Take Two could not compare the saved second take.
- Root cause: the client had no distinct server-authorized transition from an eligible failed analysis run back to requested.
- Category: retry lifecycle / product contract.
- Resolution: add an explicit same-run retry gated by a fixed failure-code allowlist, pending unexpired audio, absent result, one manual retry, and the shared maximum of two provider attempts. The UI preserves the first-run baseline and both saved takes when retry is unavailable.
- Guardrail: never create a new run or quota unit for a same-take retry; enforce eligibility and compare-and-set fields in both the Edge Function and transition trigger. Validate with behavior tests and pgTAP before deployment.

## 2026-11-09 — Generic speaking labels conflicted with accepted DropMic scoring

- Symptom: a generic style/vibe label and challenge-boast share copy did not match the accepted message-effectiveness rubric.
- Root cause: result presentation and share language had evolved independently from the product's agreed scoring dimensions and evidence boundaries.
- Category: product contract / presentation drift.
- Resolution: use a versioned 16-criterion rubric across Clarity, Structure, Specificity, and Concision; calculate identical Free/Plus base scores and coaching deterministically; restrict Plus excerpts/rationales to the existing private transcript row and retention window; remove the style label and score-challenge boast.
- Guardrail: no Speaker Vibe/style field in new responses or share cards; Plus may add evidence detail only after server entitlement checks. Keep prompt, schema, parser, migration, UI, and rubric version tests aligned.

## 2026-11-09 — App TypeScript checks missed Edge Function compile errors

- Symptom: app Jest/typecheck passed while Deno found a missing result-parser import and a rubric-evidence type widened to `Record<string, ...>` at the Edge Function boundary.
- Root cause: the normal app validation did not compile the Deno entry point and its server-only import graph.
- Category: validation/tooling boundary.
- Resolution: add the missing import and use the shared `QuickReadRubricEvidence` type from provider parsing through the Edge Function response. Replace five cross-tool `@ts-expect-error` extension-import comments with `@ts-ignore`, because Deno 2.9 accepts the `.ts` imports and reports the former as unused while `tsc` still requires the suppression.
- Guardrail: run Deno checks for changed Edge Function/shared files in addition to app TypeScript. Use an import map only as a local validation workaround when remote `esm.sh` is blocked, and keep the exact dependency version; do not alter the deployed import to accommodate the check.

## 2026-11-10 — Challenge rotation SQL test omitted its TAP plan

- Symptom: `supabase test db` reported zero tests and `No plan found in TAP output` for `challenge_link_rotation.sql`.
- Root cause: the SQL file contained four pgTAP assertions but no `plan(4)` or `finish()` call, so pg_prove could not recognize a complete TAP test.
- Category: test harness / validation tooling.
- Resolution: add the explicit four-test plan and finish output before the transaction rollback.
- Guardrail: every pgTAP file must declare a fixed `plan(n)` (or `no_plan()`) and call `finish()` before rollback; run the SQL suite against a freshly reset local database so migrations and tests share the same schema.

## 2026-11-11 — Launch challenge pgTAP fixture contradicted its own policies

- Symptom: the launch challenge test failed assertion 28 and stopped after its first 30 assertions during fixture setup.
- Root cause: the insert-only analytics predicate was checked in `pg_policies.qual` instead of `with_check`; both challenge rows reused an attempt owned by only the first synthetic user, so the ownership trigger rejected the second row; the file declared 35 tests but contains 36 assertions.
- Category: test fixture / validation contract.
- Resolution: assert the insert policy's `with_check`, give each synthetic owner a matching attempt, and align the TAP plan with all 36 assertions.
- Guardrail: pgTAP must inspect the catalog field matching the policy command, challenge fixtures must obey owner-linked source constraints, and declared plans must equal assertion count.

## 2026-11-11 — Mic Flow same-day SQL fixture crossed UTC midnight

- Symptom: read-model assertion 11 (`same server day is protected_today`) failed while the remaining assertions completed.
- Root cause: the fixture used `now() - interval '10 minutes'`, which becomes the prior UTC calendar day when the suite starts during the first ten minutes after midnight.
- Category: test determinism / time boundary.
- Resolution: clamp the synthetic completion timestamp to the current UTC day start so it is always on the intended server day and never in the future.
- Guardrail: tests for day-based behavior must be deterministic around UTC rollover and should construct a same-day timestamp from the actual current UTC date rather than subtracting a fixed interval alone.

## 2026-11-11 — Launch analytics policy assertion depended on catalog keyword casing

- Symptom: launch challenge pgTAP completed all 36 assertions except the check that the analytics insert policy rejects caller-supplied owner IDs.
- Root cause: `pg_policies.with_check` is deparsed SQL and may capitalize `IS NULL`; the test used a case-sensitive `LIKE` against lowercase text.
- Category: test assertion / catalog representation.
- Resolution: use case-insensitive `ILIKE` for the deparsed policy expression.
- Guardrail: textual assertions over PostgreSQL-deparsed SQL must account for formatting and keyword case; prefer structural catalog fields and case-insensitive matching where text inspection is necessary.

## 2026-11-11 — QA8B cleanup bypassed the Supabase Storage API

- Symptom: both orphan-query assertions passed, but pg_prove aborted before `finish()` with `Direct deletion from storage tables is not allowed`.
- Root cause: the test directly deleted synthetic rows from `storage.objects`, which is protected by Supabase's Storage deletion guard.
- Category: test fixture / Storage lifecycle boundary.
- Resolution: remove the direct delete and rely on the test transaction's final rollback to remove the synthetic fixture rows.
- Guardrail: never delete directly from `storage.objects`; use the Storage API when cleanup must be committed, or rely on transaction rollback for SQL test fixtures.

## 2026-11-11 — Take Two retry CTA inferred eligibility locally

- Symptom: the retry lifecycle enforced server limits, but the client still showed retry after some failures without a server eligibility decision.
- Root cause: the UI treated the absence of a `retry_not_available` error as sufficient evidence that the same analysis run could be retried.
- Category: client/server contract gap.
- Resolution: the Edge Function now returns `retryAvailable` only after checking the run owner, allowlisted failure code, pending unexpired audio, shared retry budget, one-time counter, and absence of a stored result. The client accepts only the literal boolean `true` and gates the retry CTA on it. A lost retry response offers a same-run status check without re-uploading the source audio.
- Guardrail: never infer retry eligibility from safe error codes or local state. Test eligible, ineligible, malformed-flag, reused, expired, result-present, concurrent-tap, and response-lost cases before deployment.

## 2026-11-12 — Take Two Quick Read reused a prior server attempt

- Symptom: the second Quick Read returned to the safe recovery screen instead of creating the Take Two analysis.
- Evidence/failure boundary: sanitized production logs show the `request_quick_read` RPC rejected the request with SQLSTATE `23505` and the fixed message `Attempt already has an analysis run`; the Edge Function was not invoked for that request. A prior Quick Read had completed. The most likely client cause is that server-attempt state was an unscoped string, allowing late Saved Drop hydration to restore an older attempt ID after a new local take began; the device event did not include an identity trace to prove that exact race.
- Category: client/server identity lifecycle and stale async hydration.
- Resolution: bind each server attempt ID to its `clientAttemptId`; only pass it to Quick Read for that same take. Ignore Saved Drop hydration for a different active take, check cancellation before state writes, and refuse Quick Read if the current completed take does not match the active identity.
- Guardrail: add regression coverage for mismatched server/local identity; retain the server's one-analysis-per-attempt uniqueness rule. Never loosen the RPC constraint to hide a stale client attempt.

## 2026-11-18 — Take Two Quick Read rejected an overlong generated drill

- Symptom: the second Drop was saved, but its Quick Read failed schema validation and the UI correctly withheld retry because the live function did not yet support the approved same-run retry contract.
- Evidence/failure boundary: sanitized production diagnostics identified `nextDrill / word_limit`; the provider generated a drill longer than the server's 28-word limit. No transcript or provider response text was retained. The production database also lacked the rubric-result columns and bounded manual-retry migration, and `quick-read` was still on its legacy deployment.
- Root cause: coaching prose was model-authored despite a hard word-count contract, so a non-deterministic field could invalidate the whole response. The planned client retry contract was also not deployed with its schema/function dependencies.
- Category: server response contract and coordinated rollout gap.
- Resolution: accept rubric judgments from the model only; derive strength, improvement, and drill from fixed rubric logic. Add coverage that every criterion drill and the all-strength fallback stay inside the word limit. Roll out rubric columns, bounded retry guard, and matching Edge Function in dependency order.
- Guardrail: do not ask the model to generate fields that deterministic product logic can derive. Keep schema, prompt, migration, function, and client retry version aligned; never invoke a production retry merely to validate deployment.

## 2026-11-18 — Quick Read evidence rejected after reason-code repair

- Symptom: the latest sanitized production diagnostic was `understandable_meaning / invalid_evidence / invalid_model_schema`; the simulator retained the safe failed-run screen.
- Confirmed boundary: the server validator required the provider excerpt to be an exact JavaScript substring of the transcript. The diagnostic also covers non-text, empty, and over-180-character evidence. The provider response was not retained, so the actual failed value and which of those checks rejected it remain unknown.
- Category: provider-output formatting versus grounded transcript evidence.
- Local repair: extend the unmerged reason-code repair from PR #1 and resolve case, whitespace, quotation-mark, dash, and apostrophe formatting differences only when the same contiguous words occur in the transcript. Store the transcript's exact span; reject word substitutions, reordering, noncontiguous text, and overlong spans. Keep diagnostics to fixed field/reason codes.
- Guardrail: a simulator Metro refresh cannot change deployed Edge Function validation. Do not retry this run until the reviewed server repair is deployed and the owner-scoped run still passes the server's one-time retry, shared budget, pending-audio, expiry, and no-result checks.

## 2026-11-19 — One-time Quick Read retry rejected progression evidence

- Symptom: the single authorized retry on production `quick-read` version 27 returned `invalid_model_schema`; the sanitized log reports `progression / invalid_evidence`.
- Confirmed boundary: the version 27 validator rejected the `progression` evidence. The owner-scoped run remains failed with no result, `manual_retry_count = 1`, and audio cleanup pending. No second manual retry is eligible.
- Unresolved: the provider response was not retained. The fixed diagnostic does not distinguish non-text, empty, overlong, altered, missing, or ambiguous transcript evidence, so the rejected value and exact rule are unknown.
- Resolution: preserve the failed run and the transcript-grounding contract. Do not relax matching or retry again based on this field-level diagnostic. A sanitized real failing fixture or a future naturally occurring diagnostic with a safe subreason is needed before a targeted contract repair.
- Local follow-up: the validator now attaches one fixed subreason (`non_text`, `empty`, `overlong`, `unmatched`, or `ambiguous`) to `invalid_evidence`. It does not log the provider value or change acceptance. This instrumentation is not deployed and cannot recover the cause of this exhausted run.

## 2026-11-19 — Quick Read version 28 rejected main-message evidence

- Symptom: production reported `main_message / invalid_evidence / unmatched`. The rejected value was not retained, so its content and the reason the words did not match remain unknown. Preserve the failed run; do not retry it for diagnosis.
- Confirmed boundary: the post-parse evidence resolver found no unique, contiguous transcript span for one provider excerpt. Requiring all 16 excerpts to pass made the entire otherwise valid core evaluation fail.
- Local repair, not deployed: retain exact-span verification and fixed diagnostics, but treat unverifiable evidence as unavailable. Store no rubric evidence, allow validated scores and coaching to complete, and show Plus a clear unavailable message. No provider text is substituted for a transcript quote.
- Guardrail: do not weaken score/rationale validation, owner and entitlement checks, retry budgets, cleanup, or transcript retention. A future naturally occurring run is needed to assess production behavior; this entry does not reconstruct the rejected response.

## 2026-11-21 — Two Saved Drops persisted but only the newest was selectable

- Symptom: the local mocked Take Two test saved two distinct owner-scoped audio files and records, but the completion UI hydrated only `getSavedDrops(ownerId)[0]`; the first take was not reachable for playback after relaunch.
- Follow-up UI review: filtering all Saved Drops by prompt text can include an unrelated take, and a memory-only Take Two baseline hides the selector after relaunch. The domain contract now supports an explicit local baseline take link; UI integration remains open.
- Boundary: local presentation state, not Saved Drop persistence or server analysis identity. Missing audio must fail closed on playback; a late hydration result must not show the prior owner's take.
- Resolution in the isolated owner-takes worktree: add a typed owner-scoped selection/playback controller with file recheck, stale-load suppression, and owner-switch masking. The UI worktree still needs to integrate its contract; no UI or production state changed here.
- Follow-up: the recording screen must persist an explicit baseline client-take link on the saved follow-up, preserve the first audio during Take Two, and clear the older retained card on owner change. Signup claim completion must carry the requesting client take and owner; a late completion cannot bind to the newly active take. Regression tests cover same-prompt nonpairs, relaunch, late claim, and account switch.
- Controller follow-up: file-verified Saved Drop hydration excluded a missing recording at startup and hid the whole pair. An owner-scoped inventory now retains safe pair metadata while marking audio unavailable; the file-verified API remains the gate for actions requiring audio. The controller also observes playback's active-to-stopped transition so natural completion clears its own playing state.
- Migration check: the current local stack has 19 ledger versions versus 22 repository files. A fresh disposable Supabase CLI v2.117.0 stack replayed all 22 canonical migrations, including the three missing ledger versions; `quick_read_manual_retry.sql` passed 5/5 there. The existing stack remains unreconciled and untouched.
  - `20261008173934_revenuecat_skill_pack_entitlements`: absent from the existing ledger and schema; present after fresh replay.
  - `20261105001033_dropmic_quick_read_rubric`: absent from the existing ledger, but its columns/constraints were applied out of band; fresh replay recorded it normally.
  - `20261108040350_quick_read_manual_retry`: absent from the existing ledger; an older guard body exists locally. Fresh replay installs the current guard and passes the `uploading → analyzing` assertion. Do not mark history applied blindly or reapply these migrations to the current stack.

## Solari board: blank "I" tiles and a non-reloading QA Metro (2026-11-22, UI overhaul worktree)
- Symptom: on some launches every uppercase "I" on the Solari board rendered blank (e.g. "WHAT _ S"); other letters were fine. Reproduced at HEAD before the arrival rewrite, so it predates that work.
- Cause: the character Text was shrink-wrapped and centred in its tile; a lone "I" could measure to zero width. The result was all-or-nothing per launch on identical code.
- Fix: the character stretches across the tile with centred text. Verified across six cold launches and three animated arrivals; regression test added.
- Diagnostic error: the QA Metro was started with `CI=1`, which disables file watching, so several experiments (font weight, wrappers, system font) ran stale code and their conclusions were discarded. Proven by a temporary red ink that never appeared until Metro restarted without `CI=1`.

## jest.config testMatch silently excluded *.test.tsx (2026-11-22, UI overhaul worktree)
- Symptom: `npm test` reported 65 passing suites, but 5 pre-existing test files (`AppHeader.test.tsx`, `DropWait.test.tsx`, `solari-sound.test.tsx`, `HoldToCancel.test.tsx`, `use-local-audio-recorder.test.tsx`) were never executed — `testMatch: ['<rootDir>/src/**/*.test.ts']` doesn't match a `.tsx` extension.
- Found while extending `use-local-audio-recorder.test.tsx` for the new metering wiring: running it directly with an explicit `--testMatch` showed it passing in isolation but absent from the normal `npm test` suite count.
- All 5 excluded suites already passed; the gap was coverage-invisibility, not a hidden regression.
- Fix: `testMatch` now matches both `*.test.ts` and `*.test.tsx`. New `RecordingIndicator` tests use `.test.ts` (no literal JSX), matching this project's established convention for files that can avoid it.

## WelcomeScreen's Start button stopped responding to simulator taps, then resolved on its own (2026-11-24, UI overhaul worktree)

- Symptom: after wiring `SolariTransitionOverlay` into `WelcomeScreen`'s `onStart`, tapping "Start" in the iPhone simulator produced no effect at all — not even a visual press state. Reproduced identically in a bare, fully isolated test route rendering only `<WelcomeScreen onStart={...} />` with a trivial inline handler, ruling out any involvement of the `index.tsx` integration or the curtain transition itself. Confirmed via device console logs that real `UIEvent`s were being dispatched at the OS level, so this was not a coordinate or input-routing problem.
- Investigation: removed `onPressIn`/`onPressOut` (the press-scale `Animated.timing(...).start()` calls) as the leading hypothesis — tapping then worked. This looked like a confirmed root cause.
- Root cause was NOT `onPressIn`/`onPressOut`: restoring them with `useNativeDriver: true` worked. Restoring them again with `useNativeDriver` omitted entirely (`undefined`) *also* worked. Three different handler configurations (absent, with the driver flag, without it) all produced a working button once retested — the one true variable across all three attempts was that each retest followed another full app relaunch, and the very first few relaunches (with the handlers still present, before they were ever removed) had already failed. A full `xcrun simctl shutdown`/`boot` cycle plus several relaunches had happened between "last confirmed broken" and "first confirmed fixed," and no single code change survived as the deciding factor once isolated.
- Conclusion: this was environmental/stale-bundle state in the long-running dev-client session, not a defect in `onPressIn`/`onPressOut` or in the press-scale animation. The final, shipped `WelcomeScreen.tsx` keeps `useNativeDriver: true` on both handlers (correct practice for a transform-only animation, and compatible with the existing `objectContaining` test assertions) with no other change.
- Guardrail: when a touch handler "stops working" after an edit, and removing a recently-added piece "fixes" it, retest that same removed piece after a clean relaunch before trusting the fix — a long-running Metro/dev-client session can mask the moment a real fix takes effect, making an unrelated change look causal. A full `simctl shutdown`/`boot` cycle is the systematic way to rule a dev-client session out entirely, exactly as prior entries in this log (e.g. the `CI=1` Metro entry above) establish for other symptoms-vs-stale-bundle confusions.

## Quick Read results header rendered behind the status bar despite correct `insets.top` math (2026-11-29, UI overhaul worktree)

- Symptom: on the Results screen (`QuickReadFlow`'s collapsed, non-expanded view), the "QUICK READ" eyebrow label and "Close" button rendered nearly flush with the top of the screen, overlapping the system status bar's time/wifi/battery icons. The header's own style already computed `paddingTop: insets.top + spacing.lg`, which looked like it should clear the status bar comfortably.
- Investigation: a temporary `console.warn` confirmed `useSafeAreaInsets()` was reporting a correct, stable `insets.top` (47pt on the test device) in both this header and the sibling "processing" step's Close button (which *did* clear the status bar correctly using the same `insets.top`) — so the inset value itself was never wrong. A second temporary `onLayout` probe on the `sheet`/`header` views found the real cause: `sheet`'s measured layout was `{ y: -55.33, height: 899.33 }` on a 844pt-tall screen — the sheet had grown *taller than the screen itself* and was being pushed up off the top edge (into negative `y`) by its parent's `justifyContent: 'flex-end'`, shoving the header behind the status bar in the process.
- Root cause: `sheet` (and its child `resultLayer`) were deliberately shrink-to-content, with no `flex`/explicit height, relying entirely on the inner `ScrollView`'s own `maxHeight: '92%'` to cap the whole thing at approximately one screen's height. A percentage height can only resolve against an ancestor with a *definite* (non-content-driven) size; with `sheet`/`resultLayer` both content-driven, Yoga had nothing concrete to resolve that `92%` against, so it was silently ignored once the actual result content (compact score card + share card + several feedback cards + CTAs) genuinely exceeded one screen's worth — `sheet` simply grew to fit everything, and `flex-end` anchored its *bottom* to the screen bottom, overflowing its top above `y = 0`.
- Fix: gave `backdrop` → `sheet` → `resultLayer` an unbroken `flex: 1` chain, so every ancestor in `scrollBody`'s percentage-resolution path has a real, screen-bound height; `scrollBody`'s `maxHeight: '92%'` now resolves correctly and the ScrollView scrolls its own overflow internally instead of the whole sheet growing past the screen.
- Guardrail: when a padding/inset calculation "looks right on paper" but still collides with the status bar, don't assume the inset value itself is wrong — add an `onLayout` probe on the actual containing views first. A parent that's taller than the screen and anchored by `justifyContent: 'flex-end'` will push its *top* off-screen regardless of how correct the child's own top padding is; the fix in that case is the parent's height chain, not the child's padding. A percentage `maxHeight`/`height` anywhere in a view tree needs an *unbroken* chain of definite (`flex`/explicit-height) ancestors to resolve against — the moment one link in that chain is shrink-to-content, every percentage below it silently stops being enforced, with no error or warning.

## TestFlight duplicate build number (2026-11-30)

- Symptom: App Store Connect rejected the successful `cffddfb` archive because iOS `1.0.0 (7)` was already used.
- Root cause/category: release tooling. A GitHub build from `app.json` buildNumber 6 incremented to 7 without committing that increment back to the source commit.
- Guardrail: explicitly use local versioning, advance the checked-in seed, and check the resulting artifact number against Apple's last used number before relying on auto-submit. No public release occurred.

## Quick Read contradicted its own repetition finding (2026-12-01)

- Symptom: a 30-second result said no repetition was evident, then instructed the user to remove a repeated idea for exactly 60 seconds.
- Root cause/category: server coaching contract. The selected rubric criterion's provider-authored rationale was displayed beside a fixed 60-second drill, with no check that the rationale agreed with the score, evidence, or available duration.
- Guardrail: derive strength, fix, and duration-neutral drill from the same server-side rubric score; use a verified transcript span before naming a fix, and require a distinct repeated four-word phrase before selecting repetition. If support is insufficient, offer a clearly labeled future challenge. Tests cover contradictory, supported, and missing evidence; the base score remains unchanged.
- Limit: an exact repeated phrase does not prove the entire assessment is semantically correct. Monitor future content-free diagnostic rates and review coaching quality through consented QA, without logging speech or transcript text.

## Evaluator revision and saved-result replay (2026-12-08)

- Category: scoring contract. The prior evaluator prompt did not explicitly distinguish short complete answers from underdeveloped ones, or a wholly unrelated answer from a partially relevant one. An all-zero but assessable response was classified as `unscorable_evaluation` instead of task not met.
- Guardrail: v2 instructions state the task and duration distinctions and require the rationale to agree with its anchor; an assessable all-zero response now carries `taskMet: false` with no displayed overall score. Persisted v1 results retain their original evaluator version and remain readable. Tests cover old/new replay and the all-zero legacy/v2 response paths.
- Limit: prompt instructions and exact-span checks cannot prove that model judgments are semantically correct. Do not call this calibrated until consented human-reference and model comparison gates pass.

## Post-code intent lost and first-use state misrepresented (2026-12-01)

- Symptom: OTP completion returned to the saved take without resuming its explicitly requested upload; a Free picker started on locked 60 seconds; absent Flow data was labeled Unavailable.
- Root cause/category: client orchestration and default state. The auth claim callback only bound an attempt ID, the recording machine defaulted to 60 seconds, and a null Flow snapshot was presented as an error.
- Guardrail: persist an expiring exact-take/audio upload intent and resume only after matching owner lineage, claim and completed local recording checks. New takes begin at 30 seconds; the Flow pill shows no unconfirmed count. Focused tests cover identity mismatch, expiry, default duration and empty state.

## Release QA provenance blocked by device availability and Metro collision (2026-12-01)

- Symptom: the registered physical device `Prentiss's iPhone` (`00008150-0009142111BA401C`) reported `unavailable`, so physical VoiceOver, Dynamic Type, orientation, interruption, and purchase/restore-state checks could not start. The generic iPhone 17 Pro simulator was available for the RC build.
- Tooling failure: `npx expo run:ios --device 5F35ECC3-5B84-4F35-8A2A-E6F1AA6DF0A2` built and installed the RC native app successfully, but port 8081 was occupied by Claude's UI-overhaul Metro. Expo skipped starting the RC Metro and waited on the existing server, so no behavior claim may be made from that session until a dedicated RC Metro port is used.
- The dedicated RC Metro on port 8085 later bundled the app and reached the simulator, but logged `ENOENT` while serving an encoded `.%2Fassets%2Faudio` asset request. The source asset exists at `assets/audio/completion bell.mp3`; this is recorded as an unresolved Metro/static-asset serving issue, not evidence of an application behavior pass or regression.
- Classification: release-environment/provenance failure, not an app regression. The native build completed with 0 errors and 4 warnings; the warnings were toolchain/dependency-script warnings.
- Guardrail: stop before integrated behavior claims when the native build, Metro bundle, and checkout cannot be tied to the same commit. Start a dedicated RC Metro on an unused port, verify its bundle identity, and never use Claude's simulator or an old TestFlight binary as a substitute.

## Quick Read OTP request did not advance to verification (2026-12-02)

- Symptom: after a completed 30-second saved take, the authorized Quick Read upload path opened the email-code form. One submit was attempted for each of two owner-controlled test recipients; after the request settled and an additional 30-second wait, the simulator remained on `Where should we send the code?`, with no OTP field and no visible error.
- Evidence: generic iPhone 17 Pro simulator, iOS 26.2, installed DropMic build 7, RC Metro served from `/Users/thewhitley/MicDrop-qa-coaching-integration` on port 8085. The first recipient was not retried; the second recipient was attempted once. No code was entered and no Quick Read request/provider call was made.
- Classification: confirmed release-gate auth-boundary failure or unresolved external auth response; not yet attributed to Supabase delivery versus client state transition. Gate 3 stops before auth verification and Quick Read upload.
- Guardrail: do not send another OTP or reuse the recording for a blind retry. First capture the auth request result/error and verify the client transitions to the OTP step before proceeding.

## Verified auth did not resume the approved Quick Read upload (2026-12-02)

- Symptom: after the owner-controlled OTP was verified through the Sign In path, the app showed `Your account is ready` and stated that the approved Quick Read upload was starting. Dismissing that screen with `Done` returned to the saved-take review screen; after an additional wait, the screen still showed `Upload & get my Quick Read` and no processing stage.
- Evidence: same generic iPhone 17 Pro simulator, build 7, RC Metro on port 8085, same completed 30-second take. The app did not visibly enter Quick Read processing, and no manual upload was triggered afterward.
- Classification: confirmed post-auth automatic-resume failure or unresolved race at the auth-flow close boundary. Do not attribute it to the provider or quota without server-side evidence.
- Guardrail: do not manually retry this take until the team establishes whether the automatic path submitted an idempotent request before the auth sheet closed; preserve the local take and inspect the claim/resume/close ordering first.
- PR #9 source diagnosis: the exact-take resume predicate rejected the anonymous-owner → existing-owner transition, and the claim callback was fire-and-forget, allowing the Done action to invalidate a pending handoff. The repaired path carries the verified auth route, awaits the handoff, and reports a failed resume without claiming upload started. The repaired simulator path remains pending separate validation.

## Recovery-banner handoff still stopped at account-ready (2026-12-03)

- Symptom: after one controlled 30-second recording, existing-account OTP verification reached `Your account is ready`, but the approved Quick Read did not enter processing automatically. No Upload tap or provider retry followed.
- Evidence: build 7 on the iPhone 17 Pro simulator, with Metro 8085 served from `/Users/thewhitley/MicDrop-qa-coaching-integration`. The owner-scoped server check found one completed claimed attempt for the current signed-in owner, zero `analysis_runs`, and no request timestamp. The simulator remained on the account-ready sheet with `Done`.
- Cause: the recovery banner's `Resume Quick Read setup` handler only calls `setIsAuthFlowVisible(true)`. It does not set `postAuthUploadConsent`, so `SignupFlow` treats the verified handoff as an ordinary account setup and PR #9's automatic-resume branch is not armed.
- Classification: confirmed client entrypoint gap in the recovery path; no provider call or quota consumption observed. Keep PR #9 draft until the recovery entrypoint carries explicit upload consent and the same controlled handoff passes.
