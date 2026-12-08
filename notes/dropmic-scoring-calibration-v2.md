# DropMic evaluator calibration v2

## Change

The 16 anchored Clarity, Structure, Specificity, and Concision checks remain the scoring standard for Free and Plus. The provider prompt now directs task alignment, short complete answers, transcript uncertainty, and score/rationale agreement more explicitly. The server still computes scores, chooses one supported fix, and selects its deterministic drill. An assessable all-zero answer is task not met, with its overall score withheld. Previously saved v1 results replay under their stored prompt version.

## Risk and cost

- No new database objects, query types on the normal path, RLS rules, storage retention, provider requests, SDK, or build configuration. An assessable all-zero answer now follows the existing completed-result write path instead of a failed-run path; the frequency and write-cost delta are unmeasured. Existing prompt-version metadata changes by one version tag per new result.
- Four added prompt sentences increase input tokens for each future evaluation; actual token count and price delta must be measured before rollout. No output-token or model-tier change is made. At zero requests in this pass, the provider cost is $0.
- A transcript excerpt can fail verification while core scores remain; Plus then receives no excerpts. This preserves the existing fallback, but semantic grounding of the model's judgment is not independently established.
- The source cannot certify accurate scoring from prompt wording alone. No delivery, personality, accent, or confidence grade is permitted.

## Acceptance before production

The isolated, opt-in comparison runner is documented in `scripts/quick-read-calibration/README.md`. It uses a frozen v1 system prompt and the current v2 prompt with the same model, task context, schema, and parser. It does not use production attempts or consume daily Quick Reads. The numeric report cannot itself certify semantic accuracy or the quality of the displayed coaching. No consented benchmark has been run yet.

1. Run a consented benchmark of about 200 takes across modes, durations, dialects, short complete answers, off-topic answers, purposeful repetition, and bad transcripts. Use independent human raters and adjudicate disagreement.
2. Compare v1 and v2 output on the same fixed transcript/task pairs without reusing a production attempt. Check arithmetic and saved replay at 100%, exact evidence resolution at 100%, fresh repeat evaluations within five overall points at least 95%, and within ten points of human reference at least 90%. Investigate every systematic dialect difference and every unsupported delivery or personality claim.
3. Record per-read input/output tokens, latency, schema failures, task-not-met rate, and cost before considering a stronger model or second-pass judge. These are proposed gates, not measured outcomes.
4. Validate the function in Deno and a non-production fixture. Deploy only the reviewed function after the benchmark; then perform one controlled real Drop and verify owner-scoped result, transcript cleanup, and legacy response compatibility. No TestFlight build is needed for this server-only change.

## Rollback

Redeploy the previous `quick-read` function package with JWT verification enabled. Keep dual-version reading for v1/v2 persisted results. Do not retry an exhausted analysis run to compare prompt versions.
