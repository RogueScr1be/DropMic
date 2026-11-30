-- On a migrated local stack, run this file directly. A stale local stack may
-- inject the rubric migration's UP section at the marker below for this
-- transaction only. Every fixture row and any injected schema change rolls back.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions;
-- RUBRIC_MIGRATION_FOR_STALE_LOCAL_STACK
select plan(12);

create temporary table qr_fixture_owners as
select gen_random_uuid() as owner_id, gen_random_uuid() as other_owner_id;

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, is_anonymous
)
select owner_id, '00000000-0000-0000-0000-000000000000',
  'authenticated', 'authenticated', 'quick-read-fixture@example.invalid', '', now(), '{}', '{}', true
from qr_fixture_owners;

create temporary table qr_fixture_runs as
select case_name, gen_random_uuid() as attempt_id, gen_random_uuid() as run_id
from (values ('unavailable'), ('verified')) as cases(case_name);

insert into public.attempts (
  id, owner_id, client_attempt_id, topic_id, selected_duration_seconds,
  completed_duration_seconds, completed_at
)
select f.attempt_id, o.owner_id, 'quick-read-fixture-' || f.attempt_id::text,
  'fixture-topic', 30, 30, now()
from qr_fixture_runs f cross join qr_fixture_owners o;

insert into public.analysis_runs (
  id, attempt_id, owner_id, idempotency_key, status,
  audio_object_path, audio_expires_at, transcript_expires_at
)
select f.run_id, f.attempt_id, o.owner_id,
  'quick-read-fixture-' || f.run_id::text, 'completed',
  'quick-read/' || o.owner_id::text || '/' || f.run_id::text || '/source.m4a',
  now() + interval '1 day', now() + interval '30 days'
from qr_fixture_runs f cross join qr_fixture_owners o;

create temporary table qr_fixture_rubric as
select
  jsonb_object_agg(id, jsonb_build_object(
    'excerpt', 'A clear point helps listeners follow the message',
    'rationale', 'You make the message clear',
    'reasonCode', 'none'
  )) as evidence,
  jsonb_object_agg(id, 2) as scores
from unnest(array[
  'main_message', 'task_alignment', 'understandable_meaning', 'internal_consistency',
  'orientation', 'progression', 'connections', 'completion',
  'concrete_detail', 'support', 'explanation', 'sufficient_development',
  'relevant_content', 'repetition', 'economy_of_wording', 'focus'
]) as criterion(id);

insert into public.analysis_transcripts (
  run_id, attempt_id, owner_id, transcript, transcript_expires_at, rubric_evidence
)
select f.run_id, f.attempt_id, o.owner_id,
  'A clear point helps listeners follow the message.', now() + interval '30 days',
  case when f.case_name = 'verified' then r.evidence else null end
from qr_fixture_runs f cross join qr_fixture_owners o cross join qr_fixture_rubric r;

insert into public.analysis_results (
  run_id, attempt_id, owner_id, clarity, structure, specificity, concision,
  strength, improvement, next_drill, rubric_scores, rubric_version,
  task_profile_version, evaluator_prompt_version
)
select f.run_id, f.attempt_id, o.owner_id, 1, 1, 1, 1,
  'You make the message clear', 'You can add one useful detail',
  'Take Two: explain the point for exactly 60 seconds', r.scores,
  'dropmic-message-v1', 'dropmic-task-profile-v1', 'dropmic-quick-read-prompt-v1'
from qr_fixture_runs f cross join qr_fixture_owners o cross join qr_fixture_rubric r;

select ok(
  (select is_nullable = 'YES' from information_schema.columns
   where table_schema = 'public' and table_name = 'analysis_transcripts'
     and column_name = 'rubric_evidence'),
  'rubric evidence column permits SQL NULL'
);

select ok(
  (select t.rubric_evidence is null from public.analysis_transcripts t
   join qr_fixture_runs f on f.run_id = t.run_id where f.case_name = 'unavailable'),
  'unavailable evidence persists as null'
);

select ok(
  (select count(*) = 1 from public.analysis_results r
   join qr_fixture_runs f on f.run_id = r.run_id cross join qr_fixture_owners o
   where f.case_name = 'unavailable' and r.owner_id = o.owner_id
     and r.clarity = 1 and r.strength = 'You make the message clear'),
  'core result is retrievable after unavailable evidence'
);

select ok(
  (select jsonb_typeof(r.rubric_scores) = 'object' from public.analysis_results r
   join qr_fixture_runs f on f.run_id = r.run_id where f.case_name = 'unavailable'),
  'durable core rubric scores remain present'
);

select ok(
  (select count(*) = 16 from public.analysis_transcripts t
   join qr_fixture_runs f on f.run_id = t.run_id
   cross join lateral jsonb_object_keys(t.rubric_evidence) as item(id)
   where f.case_name = 'verified'),
  'verified evidence persists with all sixteen criteria'
);

select ok(
  (select t.rubric_evidence->'main_message'->>'excerpt' =
     'A clear point helps listeners follow the message'
   from public.analysis_transcripts t join qr_fixture_runs f on f.run_id = t.run_id
   where f.case_name = 'verified'),
  'verified excerpt is retrieved from the private transcript row'
);

select ok(
  not exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'analysis_results'
                and column_name = 'rubric_evidence'),
  'durable score table has no transcript evidence column'
);

select ok(
  not exists (select 1 from public.analysis_results r cross join qr_fixture_owners o
              where r.owner_id = o.other_owner_id
                and r.run_id in (select run_id from qr_fixture_runs)),
  'other owner retrieves no fixture result'
);

select ok(
  not exists (select 1 from public.analysis_transcripts t cross join qr_fixture_owners o
              where t.owner_id = o.other_owner_id
                and t.run_id in (select run_id from qr_fixture_runs)),
  'other owner retrieves no fixture transcript'
);

select ok(
  (select relrowsecurity from pg_class where oid = 'public.analysis_transcripts'::regclass)
    and not exists (select 1 from pg_policies
                    where schemaname = 'public' and tablename = 'analysis_transcripts')
    and has_table_privilege('authenticated', 'public.analysis_results', 'SELECT'),
  'RLS blocks client transcript reads while structured results remain selectable'
);

update public.analysis_transcripts t set rubric_evidence = null
from qr_fixture_runs f where t.run_id = f.run_id and f.case_name = 'verified';

select ok(
  (select t.rubric_evidence is null from public.analysis_transcripts t
   join qr_fixture_runs f on f.run_id = t.run_id where f.case_name = 'verified'),
  'nullable evidence update clears a prior verified value'
);

select ok(
  (select count(*) = 2 from public.analysis_results r
   where r.run_id in (select run_id from qr_fixture_runs)),
  'clearing evidence does not delete either durable core result'
);

select * from finish();
rollback;
