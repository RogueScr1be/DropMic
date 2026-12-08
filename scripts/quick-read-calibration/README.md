# Quick Read human calibration

This is an **isolated transcript evaluator**, not a Quick Read in the app. It does not access Supabase, audio, quota, or saved attempts. It compares the frozen v1 prompt from commit `05cdf156f16dcb211b31f1b76b69af87b2545010` with the candidate v2 prompt, using the current model, task prompt builder, strict schema, parser, server score arithmetic, and coaching code. The frozen prompt is `v1-system-prompt.txt`. Do not edit it when changing v2.

## Build the private dataset

Store JSONL **outside this repository**. Use only transcripts with documented permission to send them to the OpenAI evaluator for this comparison. Remove names and other unnecessary identifying details without changing the words being scored. Use two independent human raters, blinded to the model outputs and to each other. Resolve disagreements into 16 adjudicated 0/1/2 anchors and an adjudicated task-met decision. Keep the raw rater sheets private. Do not reuse a production run or store transcript text in a report or log.

One line per take:

```json
{"id":"random_opaque_01","provenance":"consented","consent":true,"mode":"cold_take","duration":30,"taskPrompt":"Would you rather visit the past or the future?","transcript":"I would visit the future because ...","human":{"taskMet":true,"scores":{"main_message":2,"task_alignment":2,"understandable_meaning":2,"internal_consistency":2,"orientation":2,"progression":2,"connections":2,"completion":2,"concrete_detail":2,"support":2,"explanation":2,"sufficient_development":2,"relevant_content":2,"repetition":2,"economy_of_wording":2,"focus":2}}}
```

The example is a **format illustration**, not a human-scored result. Include balanced modes and 30/60/90 durations, short complete and partial answers, off-task responses, relevant repetition, transcription errors, and consented language varieties. Avoid inferring sensitive traits from a transcript. Record representation and rater disagreement separately for review; aggregated output alone cannot establish fairness or semantic correctness. Do not upload `.jsonl` or raw provider responses to Git.

## Run

```sh
node scripts/quick-read-calibration/run.mjs validate /private/path/consented.jsonl
node scripts/quick-read-calibration/run.mjs run /private/path/consented.jsonl /private/path/report.json --run-provider --repeats=2 --max-calls=800 --review-path=/private/path/blind-review.json --key-path=/private/path/blind-key.json
```

The second command requires `OPENAI_API_KEY` to be set securely in the environment. For 200 fixtures with two repeats it makes **800 paid feedback API requests**, then writes a numeric-only aggregate report and separate private, blinded review cards and answer key using exclusive, owner-readable output files. The review cards contain the transcripts and derived coaching; keep those files outside Git, restrict access, and remove them on the consented retention schedule. It makes **no transcription request**; both versions see the exact same supplied transcript. Set a call cap for the actual dataset size, check current model pricing and an acceptable budget first, and run a small consented pilot before the full sample. A failed HTTP request stops the run; it may already have incurred cost. The tool does not persist raw provider payloads or resume partial runs. Never put credentials into the command line or shell history.

The report counts parser failures, verified-evidence availability, task-met agreement, scores within ten points of human adjudication (first repeat only), repeated scores within five points, token use, and latency by prompt version. It never declares itself calibrated. The acceptance proposal in `notes/dropmic-scoring-calibration-v2.md` also requires a blinded human review of whether the strength/fix/drill is accurate, specific, useful, and engaging, with disagreements and mode/duration disparities adjudicated. A numeric score match cannot certify the coaching text.

For that review, show the two versions in random order with model/version hidden. Separately rate each version on four 1–5 questions: (1) Does the feedback describe what the speaker actually said? (2) Does the chosen strength/fix identify a concrete, important feature of this response? (3) Is the next drill feasible at the selected duration and aligned with the fix? (4) Is the language encouraging and enjoyable without invented praise? Flag any contradictory coaching, fabricated detail, unsupported trait/delivery claim, or dialect penalty. Resolve disagreements before looking at version labels. Record both rater sheets and the adjudication outside Git. A reviewer must see the actual response for this exercise; the numeric-only automated report intentionally cannot perform it.

Before deploying, separately validate core arithmetic and saved replay at 100%, exact evidence integrity at 100%, proposed repeat consistency ≥95%, human alignment ≥90% within ten points, and review each harmful or unsupported claim. Measure actual price from usage and current model pricing. Document any changed thresholds before seeing results. Rollback is the previous `quick-read` function package with JWT verification enabled; no migration or client build is needed for prompt v2.
