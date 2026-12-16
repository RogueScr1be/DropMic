# Post-auth Quick Read handoff

The approved upload intent is bound to one completed local take, URI and Quick Read idempotency key for 20 minutes. Anonymous email conversion keeps the same owner ID. Existing-account Sign In changes it; a verified sign-in path may cross that boundary only after the same take is claimed for the current signed-in session owner.

Signup now awaits the result of that handoff before exposing Done. A failed predicate or request preparation reports that upload did not start and leaves the saved take available. Closing the sheet still clears the old intent, so another upload requires a fresh explicit tap. No new Quick Read request or automatic recording path is introduced.

Risk: retain the owner/take/idempotency guards and watch for duplicate callbacks on dismissal or relaunch. Roll back the client changes if this guard causes a false positive. No backend/schema change; the one approved Quick Read consumes its normal quota and provider cost.

Validation result: on the QA iPhone 16e with Metro 8085, a fresh signed-out 30-second take went through one Upload tap, existing-account Sign In, one fresh OTP, automatic Quick Read processing, and a scored result. Content-free native logs showed one `quick_read_requested` and one `quick_read_started`; no retry, second Upload, or new native/JS exception occurred.
