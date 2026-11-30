# Local Supabase migration-ledger mismatch (2026-11-21)

Read-only inspection of the running local stack (`supabase_db_MicDrop`, up 9 days). Nothing was reset, applied, or repaired. The pgTAP runs below executed inside `begin … rollback`; afterward `auth.users`, `analysis_runs`, and `pg_extension` (pgtap) were unchanged (0 / 0 / not installed).

## Ledger versus repository

`supabase_migrations.schema_migrations` records 19 versions, ending at `20261008000000_revenuecat_webhook_sync`. The repository has 22. The three without ledger rows:

| Migration | Ledger row | Actual local schema |
|---|---|---|
| `20261008173934_revenuecat_skill_pack_entitlements` | none | **Not applied.** `billing_entitlements_entitlement_key_check` is still `entitlement_key = 'plus'`; the plural `apply_revenuecat_entitlements_snapshot` function is absent (only the singular one from `20261008000000` exists). |
| `20261105001033_dropmic_quick_read_rubric` | none | **Applied out of band.** All four `analysis_results` rubric columns, `analysis_transcripts.rubric_evidence`, and both object constraints exist. |
| `20261108040350_quick_read_manual_retry` | none | **Applied out of band, older body.** `analysis_runs.manual_retry_count` and the manual-retry guard exist, but the guard predates `origin/main` 5718619, which edited this same migration file to allow `uploading → analyzing`. |

## Evidence

- `quick_read_evidence_fallback.sql` (carried from the premium-reconcile tree): 12/12 pass on the current local schema.
- `quick_read_manual_retry.sql` (origin/main version): 4/5 pass. Test 5, `persisted transcripts may resume directly from uploading to analyzing`, fails because the installed guard body is the pre-edit version. The file needed pgTAP enabled inside its own transaction to run.

## Why this matters

- `supabase db reset` would rebuild from files and lose any local fixtures; `migration up` would try to re-run the rubric and retry migrations whose objects already exist. The rubric file uses `add constraint` without `if not exists`, so it would fail on this stack.
- A migration file that was edited after being applied anywhere (`20261108040350`) means "applied" no longer identifies one schema. Check whether production received the original or edited body before deciding how to reconcile.

## Reconciliation options (not executed; owner decision)

1. Preferred: confirm production's actual guard function body and ledger, then write a new forward migration that re-creates `guard_analysis_run_transition()` with the `analyzing` transition, instead of relying on the edited historical file.
2. For the local stack: after (1), record the two out-of-band migrations with `supabase migration repair --status applied <version> --local`, then apply only the skill-pack migration and the new forward migration. Alternatively, accept a local reset once nothing on it needs keeping (it currently has 0 users and 0 runs).
3. Re-run all pgTAP files and expect 5/5 for `quick_read_manual_retry.sql`.
