# Post-auth Quick Read handoff

The approved upload intent is bound to one completed local take, URI and Quick Read idempotency key for 20 minutes. Anonymous email conversion keeps the same owner ID. Existing-account Sign In changes it; a verified sign-in path may cross that boundary only after the same take is claimed for the current signed-in session owner.

Signup now awaits the result of that handoff before exposing Done. A failed predicate or request preparation reports that upload did not start and leaves the saved take available. Closing the sheet still clears the old intent, so another upload requires a fresh explicit tap. No new Quick Read request or automatic recording path is introduced.

Risk: confirm one controlled sign-in and ensure exactly one `quick_read_requested` event and one run, with no duplicate on dismissal or relaunch. Roll back the client changes if this guard causes a false positive. No backend/schema change; the one approved Quick Read consumes its normal quota and provider cost.

Validation result: the controlled build-7 simulator sign-in claimed the completed take, but remained on the account-ready sheet. The owner-scoped check found one completed attempt, zero analysis runs, and no request timestamp. The recovery banner opened `SignupFlow` without arming `postAuthUploadConsent`; keep PR #9 draft until that entrypoint carries the explicit upload intent.
