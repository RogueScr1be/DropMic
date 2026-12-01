# Solari core prompt refresh

The 19 owner-approved prompts replace the free core catalog in `src/features/topics/topic-catalog.ts`; the server map in `supabase/functions/_shared/dropmic-task-prompts.ts` also includes each new ID. Existing legacy IDs remain server-side for historical Quick Reads. Skill Packs retain their separate ordered practice sequence.

New Drop draws uniformly from core prompts other than the one on screen. The board's five-row, up-to-twelve-column renderer must preserve every character. No recording, challenge, entitlement, quota, or result schema changes.

Release order: review the current live Quick Read package, add only the new map entries to that live-derived package, validate and deploy it, then distribute the matching iOS TestFlight build. Do not deploy the checkout's complete Edge Function over a newer live version. A client-only rollback leaves server compatibility intact; a server rollback is safe only after all new-ID clients are withdrawn.

Follow-up: verify a New Drop reroll and the longest prompt on an iPhone before TestFlight distribution. The existing Quick Read and Take Two OTP gate still needs its separate authenticated acceptance pass.
