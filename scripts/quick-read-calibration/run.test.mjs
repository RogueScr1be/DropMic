import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { RUBRIC_CRITERION_IDS } from '../../supabase/functions/_shared/dropmic-rubric.ts';
import { makeReviewPacket, runComparison, summarize, validateFixture } from './run.mjs';

const scores = Object.fromEntries(RUBRIC_CRITERION_IDS.map((id) => [id, 2]));
const fixture = {
  id: 'synthetic-one', provenance: 'synthetic', mode: 'cold_take', duration: 30,
  taskPrompt: 'Choose past or future.', transcript: 'I choose the future because I want to see a new city.',
  human: { taskMet: true, scores },
};
const payload = { choices: [{ message: { content: JSON.stringify({ criteria: Object.fromEntries(
  RUBRIC_CRITERION_IDS.map((id) => [id, { score: 2, evidence: 'I choose the future', rationale: 'You make your point clear.' }]),
) }) } }], usage: { prompt_tokens: 300, completion_tokens: 150 } };

test('the historical v1 system prompt snapshot is immutable', async () => {
  const snapshot = await readFile(new URL('./v1-system-prompt.txt', import.meta.url));
  assert.equal(createHash('sha256').update(snapshot).digest('hex'),
    'e68c7b3fd968ab056a645afef53a05223a80d589909996911028caf6904f97dd');
});

test('requires consent and complete adjudicated scoring, without exposing a transcript', () => {
  assert.equal(validateFixture(fixture), fixture);
  assert.throws(() => validateFixture({ ...fixture, provenance: 'consented' }), /consent_required/);
  assert.throws(() => validateFixture({ ...fixture, human: { taskMet: true, scores: { task_alignment: 2 } } }), /adjudicated/);
  assert.throws(() => validateFixture({ ...fixture, human: { taskMet: false, scores } }), /inconsistent_human_task/);
});

test('comparison is explicit and bounded; v1/v2 use identical task and transcript context', async () => {
  const calls = [];
  const fetchImpl = async (_url, init) => {
    calls.push(JSON.parse(init.body));
    return { ok: true, json: async () => payload };
  };
  await assert.rejects(runComparison([fixture], { fetchImpl, apiKey: 'test', repeats: 2, maxCalls: 3, v1Prompt: 'OLD' }), /cap/);
  assert.equal(calls.length, 0);
  const rows = await runComparison([fixture], { fetchImpl, apiKey: 'test', repeats: 2, maxCalls: 4, v1Prompt: 'OLD' });
  assert.equal(rows.length, 4);
  assert.equal(calls[0].messages[0].content, 'OLD');
  assert.notEqual(calls[2].messages[0].content, 'OLD');
  assert.equal(calls[0].messages[1].content, calls[2].messages[1].content);
  assert.equal(calls[0].model, 'gpt-5-nano');
  assert.equal(calls[0].max_completion_tokens, 2400);
  const summary = summarize([fixture], rows);
  assert.equal(summary.perVersion.v2.calls, 2);
  assert.equal(summary.perVersion.v2.valid, 2);
  assert.equal(summary.perVersion.v2.within10, 1);
  assert.equal(summary.perVersion.v2.scoreComparisons, 1);
  assert.equal(summary.perVersion.v2.repeatsWithin5, 1);
  assert.equal(summary.perVersion.v2.inputTokens, 600);
  assert.equal(summary.perVersion.v2.evidenceUnavailable, 0);
  assert.equal(summary.calibrationClaimAllowed, false);
  assert.ok(!JSON.stringify(summary).includes(fixture.transcript));
  assert.ok(!JSON.stringify(summary).includes(fixture.taskPrompt));
  const review = makeReviewPacket([fixture], rows, () => true);
  assert.equal(review.key[0].A, 'v2');
  assert.equal(review.cards[0].responses.A.score, 100);
  assert.equal(review.cards[0].responses.B.score, 100);
  assert.equal(review.cards[0].transcript, fixture.transcript);
  assert.ok(!JSON.stringify(review.cards).includes('"version"'));
});

test('invalid provider evidence does not become a quote or a calibration claim', () => {
  const invalidEvidence = structuredClone(payload);
  const result = JSON.parse(invalidEvidence.choices[0].message.content);
  result.criteria.main_message.evidence = 'words that were never spoken';
  invalidEvidence.choices[0].message.content = JSON.stringify(result);
  const stats = summarize([fixture], [{ id: fixture.id, version: 'v2', repeat: 0, payload: invalidEvidence }]);
  assert.equal(stats.perVersion.v2.valid, 1);
  assert.equal(stats.perVersion.v2.evidenceUnavailable, 1);
  assert.equal(stats.calibrationClaimAllowed, false);
});
