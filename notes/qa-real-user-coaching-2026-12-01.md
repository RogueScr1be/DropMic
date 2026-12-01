# Real-user Quick Read coaching repair

The December 1 QA found a no-repetition statement beside a remove-repetition drill, and 60-second instructions on a 30-second Free take. Future results now pair one anchored finding with a duration-neutral drill. The score computation and response fields remain unchanged. Without a verified low-scoring finding, the result offers a future challenge rather than fabricating a critique.

Risk: fixed anchors can sound less personal; the conservative exact-repeat gate can miss paraphrase. No schema change, new provider request, added storage, or quota change. Production `quick-read` version 32 was deployed from live version 31's twelve files, changing only rubric, contract, and analysis version while preserving transcription diagnostics and JWT verification. Readback confirmed those three differences; no function invocation was made.

Follow-up: Claude integrates a same-prompt Free unscored practice CTA and reviews wording. Test on one naturally occurring 30-second result after rollout, without retrying an exhausted run. If quality regresses, redeploy the saved function version while retaining old results.

App candidate: email verification now consumes the original upload intent for the same take, audio and signed-in owner lineage; the new Drop defaults to 30 seconds; the Flow pill shows no unconfirmed count and reserves Start your Flow for a confirmed not-started state; the status bar explicitly returns to dark on cream. OTP input advertises iOS autofill. These client changes need a native TestFlight build and device acceptance.

Still open: transactional email subject/body branding in Supabase Auth settings, Free unscored practice CTA, honest loader copy, meter design review, App Store subscription metadata, physical VoiceOver, and end-to-end OTP/Quick Read/Flow checks. The connected browser was unavailable in this environment, so none of those account settings were changed. No EAS build was created.
