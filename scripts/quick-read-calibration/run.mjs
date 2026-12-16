#!/usr/bin/env node
// An isolated evaluator comparison. No Supabase, production attempt, storage, or audio access.
import { access, readFile, stat, writeFile } from 'node:fs/promises';
import { constants } from 'node:fs';
import { randomInt } from 'node:crypto';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { FEEDBACK_SYSTEM_PROMPT, buildFeedbackUserPrompt } from '../../supabase/functions/_shared/quick-read-prompt.ts';
import { parseFeedbackResponse, quickReadResultSchema } from '../../supabase/functions/_shared/quick-read-contract.ts';
import { calculateRubricDropScore, RUBRIC_CRITERION_IDS } from '../../supabase/functions/_shared/dropmic-rubric.ts';

const MODEL = 'gpt-5-nano'; // Match the shipped feedback adapter; change only with a separately recorded comparison.
const VERSIONS = ['v1', 'v2'];
const MODES = new Set(['cold_take', 'freestyle', 'interview_basics', 'student_basics', 'challenge_response', 'unknown']);
const ALLOWED_DIAGNOSTICS = new Set(['invalid_model_response_shape', 'invalid_model_json', 'invalid_model_schema', 'unscorable_evaluation']);

export function validateFixture(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('invalid_fixture');
  const { id, provenance, consent, mode, duration, taskPrompt, transcript, human } = value;
  if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,60}$/.test(id)) throw Error('invalid_fixture_id');
  if (!['synthetic', 'consented'].includes(provenance)) throw Error('invalid_provenance');
  if (provenance === 'consented' && consent !== true) throw Error('consent_required');
  if (!MODES.has(mode) || ![30, 60, 90, 'unknown'].includes(duration)) throw Error('invalid_context');
  if (taskPrompt !== null && (typeof taskPrompt !== 'string' || taskPrompt.length > 1000)) throw Error('invalid_task');
  if (typeof transcript !== 'string' || !transcript.trim() || transcript.length > 20000) throw Error('invalid_transcript');
  if (!human || typeof human !== 'object' || typeof human.taskMet !== 'boolean' ||
    !human.scores || RUBRIC_CRITERION_IDS.some((criterion) => ![0, 1, 2].includes(human.scores[criterion]))) {
    throw Error('adjudicated_human_scores_required');
  }
  if (Object.keys(human.scores).length !== RUBRIC_CRITERION_IDS.length) throw Error('invalid_human_scores');
  if (human.taskMet !== (human.scores.task_alignment > 0)) throw Error('inconsistent_human_task');
  return value;
}

export function summarize(fixtures, observations) {
  const byId = new Map(fixtures.map((fixture) => [fixture.id, fixture]));
  const perVersion = Object.fromEntries(VERSIONS.map((version) => [version, {
    calls: 0, valid: 0, schemaFailures: 0, evidenceUnavailable: 0, taskMetAgreement: 0,
    within10: 0, scoreComparisons: 0, inputTokens: 0, outputTokens: 0, latencyMs: 0,
    repeatsWithin5: 0, repeatPairs: 0,
  }]));
  const scored = new Map();
  for (const row of observations) {
    const fixture = byId.get(row.id);
    if (!fixture || !VERSIONS.includes(row.version) || !Number.isInteger(row.repeat)) throw Error('invalid_observation');
    const key = `${row.id}:${row.version}:${row.repeat}`;
    if (scored.has(key)) throw Error('duplicate_observation');
    const stats = perVersion[row.version];
    stats.calls++;
    stats.inputTokens += row.usage?.prompt_tokens ?? 0;
    stats.outputTokens += row.usage?.completion_tokens ?? 0;
    stats.latencyMs += row.latencyMs ?? 0;
    const parsed = parseFeedbackResponse(row.payload, fixture.transcript);
    if (!parsed.ok) {
      if (!ALLOWED_DIAGNOSTICS.has(parsed.code)) throw Error('invalid_diagnostic');
      stats.schemaFailures++;
      scored.set(key, null);
      continue;
    }
    stats.valid++;
    if (!parsed.evidence) stats.evidenceUnavailable++;
    if (row.repeat === 0 && parsed.result.taskMet === fixture.human.taskMet) stats.taskMetAgreement++;
    const score = parsed.result.taskMet ? calculateRubricDropScore(parsed.result.rubricScores) : null;
    if (row.repeat === 0 && score !== null && fixture.human.taskMet) {
      stats.scoreComparisons++;
      if (Math.abs(score - calculateRubricDropScore(fixture.human.scores)) <= 10) stats.within10++;
    }
    scored.set(key, score);
  }
  for (const fixture of fixtures) {
    for (const version of VERSIONS) {
      const scores = observations.filter((row) => row.id === fixture.id && row.version === version)
        .map((row) => scored.get(`${row.id}:${version}:${row.repeat}`));
      if (scores.length > 1 && scores.every((score) => score !== null && score !== undefined)) {
        perVersion[version].repeatPairs++;
        if (Math.max(...scores) - Math.min(...scores) <= 5) perVersion[version].repeatsWithin5++;
      }
    }
  }
  return {
    fixtureCount: fixtures.length,
    consentedCount: fixtures.filter((item) => item.provenance === 'consented').length,
    syntheticCount: fixtures.filter((item) => item.provenance === 'synthetic').length,
    model: MODEL,
    perVersion,
    // These thresholds only apply to a balanced, consented, human-adjudicated cohort.
    calibrationClaimAllowed: false,
  };
}

export function makeReviewPacket(fixtures, observations, flip = () => randomInt(2) === 1) {
  const key = [];
  const cards = fixtures.map((fixture) => {
    const versions = flip() ? ['v2', 'v1'] : ['v1', 'v2'];
    key.push({ id: fixture.id, A: versions[0], B: versions[1] });
    const responses = Object.fromEntries(versions.map((version, index) => {
      const row = observations.find((item) => item.id === fixture.id && item.version === version && item.repeat === 0);
      if (!row) return [index === 0 ? 'A' : 'B', { error: 'missing_response' }];
      const parsed = parseFeedbackResponse(row.payload, fixture.transcript);
      if (!parsed.ok) return [index === 0 ? 'A' : 'B', { error: parsed.code }];
      return [index === 0 ? 'A' : 'B', {
        score: parsed.result.taskMet ? calculateRubricDropScore(parsed.result.rubricScores) : null,
        rubricScores: parsed.result.rubricScores,
        strength: parsed.result.strength,
        improvement: parsed.result.improvement,
        nextDrill: parsed.result.nextDrill,
        evidence: parsed.evidence,
      }];
    }));
    return { id: fixture.id, mode: fixture.mode, duration: fixture.duration,
      taskPrompt: fixture.taskPrompt, transcript: fixture.transcript, responses };
  });
  return { cards, key };
}

export async function runComparison(fixtures, { fetchImpl, apiKey, repeats, maxCalls, v1Prompt }) {
  fixtures.forEach(validateFixture);
  const plannedCalls = fixtures.length * VERSIONS.length * repeats;
  if (!Number.isInteger(repeats) || repeats < 1 || repeats > 3 ||
    !Number.isInteger(maxCalls) || maxCalls < plannedCalls || plannedCalls > 1200 ||
    typeof apiKey !== 'string' || !apiKey) throw Error('explicit_call_cap_and_key_required');
  const observations = [];
  for (const fixture of fixtures) {
    for (const version of VERSIONS) {
      for (let repeat = 0; repeat < repeats; repeat++) {
        const started = performance.now();
        const response = await fetchImpl('https://api.openai.com/v1/chat/completions', {
          method: 'POST',
          headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: MODEL,
            messages: [
              { role: 'system', content: version === 'v1' ? v1Prompt : FEEDBACK_SYSTEM_PROMPT },
              { role: 'user', content: buildFeedbackUserPrompt(fixture.transcript, fixture) },
            ],
            response_format: { type: 'json_schema', json_schema: { name: 'micdrop_quick_read', strict: true, schema: quickReadResultSchema } },
            reasoning_effort: 'low',
            max_completion_tokens: 2400,
          }),
          signal: AbortSignal.timeout(60000),
        });
        if (!response.ok) throw Error(`provider_http_${response.status}`);
        const payload = await response.json();
        const usage = payload.usage ?? {};
        observations.push({ id: fixture.id, version, repeat, payload, usage, latencyMs: Math.round(performance.now() - started) });
      }
    }
  }
  return observations;
}

async function main(args) {
  const [command, fixturePath, reportPath, ...options] = args;
  if (!['validate', 'run'].includes(command) || !fixturePath || (command === 'run' && !reportPath)) {
    throw Error('invalid_usage');
  }
  const lines = (await readFile(fixturePath, 'utf8')).split(/\r?\n/u).filter(Boolean);
  const fixtures = lines.map((line) => validateFixture(JSON.parse(line)));
  if (!fixtures.length || new Set(fixtures.map((item) => item.id)).size !== fixtures.length) throw Error('empty_or_duplicate_fixtures');
  if (command === 'validate') {
    console.log(JSON.stringify({ valid: true, fixtureCount: fixtures.length, consentedCount: fixtures.filter((item) => item.provenance === 'consented').length }));
    return;
  }
  if (!options.includes('--run-provider')) throw Error('explicit_provider_flag_required');
  const reviewPath = options.find((arg) => arg.startsWith('--review-path='))?.slice('--review-path='.length);
  const keyPath = options.find((arg) => arg.startsWith('--key-path='))?.slice('--key-path='.length);
  if (!reviewPath || !keyPath || new Set([fixturePath, reportPath, reviewPath, keyPath].map(resolve)).size !== 4) {
    throw Error('separate_private_review_paths_required');
  }
  for (const output of [reportPath, reviewPath, keyPath]) {
    const directory = await stat(dirname(resolve(output)));
    if (!directory.isDirectory()) throw Error('invalid_output_directory');
    await access(dirname(resolve(output)), constants.W_OK);
    try {
      await access(output, constants.F_OK);
      throw Error('output_already_exists');
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  const repeats = Number(options.find((arg) => arg.startsWith('--repeats='))?.split('=')[1]);
  const maxCalls = Number(options.find((arg) => arg.startsWith('--max-calls='))?.split('=')[1]);
  const v1Prompt = (await readFile(new URL('./v1-system-prompt.txt', import.meta.url), 'utf8')).trimEnd();
  const observations = await runComparison(fixtures, { fetchImpl: fetch, apiKey: process.env.OPENAI_API_KEY, repeats, maxCalls, v1Prompt });
  const report = summarize(fixtures, observations);
  const review = makeReviewPacket(fixtures, observations);
  await writeFile(reviewPath, JSON.stringify(review.cards, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  await writeFile(keyPath, JSON.stringify(review.key, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  await writeFile(reportPath, JSON.stringify(report, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  console.log(JSON.stringify({ reportWritten: true, fixtureCount: report.fixtureCount, calls: observations.length }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((error) => {
    // Never echo raw provider bodies, transcripts, paths, keys, or arbitrary exception messages.
    console.error('calibration_failed', /^provider_http_\d{3}$/u.test(error.message) ? error.message : 'check_inputs_or_provider');
    process.exitCode = 1;
  });
}
