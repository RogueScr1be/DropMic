import { describe, expect, it } from '@jest/globals';

import {
  parseFeedbackResponse,
  parseQuickReadResult,
  shapeQuickReadResponse,
} from '../../../supabase/functions/_shared/quick-read-contract';
import {
  RUBRIC_ANCHORS,
  RUBRIC_CRITERION_IDS,
  RUBRIC_DRILLS,
  summarizeRubric,
  type RubricAssessment,
} from '../../../supabase/functions/_shared/dropmic-rubric';

const transcript = 'My main idea is school should start later because tired students cannot focus.';

function validAssessment(): RubricAssessment {
  return Object.fromEntries(RUBRIC_CRITERION_IDS.map((id) => [id, {
    score: 2,
    evidence: transcript,
    rationale: 'You connect your recommendation to a reason the listener can follow.',
    reasonCode: 'none',
  }])) as RubricAssessment;
}

function providerResponse(criteria: Record<string, unknown>) {
  const providerCriteria = Object.fromEntries(Object.entries(criteria).map(([id, value]) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return [id, value];
    const { reasonCode: _reasonCode, ...judgment } = value as Record<string, unknown>;
    return [id, judgment];
  }));
  return { choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ criteria: providerCriteria }) } }] };
}

function providerResponseWithReasonCodes(criteria: Record<string, unknown>) {
  return { choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ criteria }) } }] };
}

describe('DropMic rubric contract', () => {
  it('defines 16 anchored checks across the four equal dimensions', () => {
    expect(RUBRIC_CRITERION_IDS).toHaveLength(16);
    expect(Object.values(RUBRIC_ANCHORS)).toHaveLength(16);
  });

  it('converts legacy stored results without exposing old style labels', () => {
    const result = parseQuickReadResult({
      clarity: 0.8,
      structure: 0.7,
      specificity: 0.6,
      concision: 0.9,
      strength: 'A clear opening.',
      improvement: 'Add one concrete example.',
      nextDrill: 'Answer again with one example and a closing sentence.',
      speaker_vibe: 'The Explorer',
    });
    expect(result).toEqual({
      clarity: 0.8,
      structure: 0.7,
      specificity: 0.6,
      concision: 0.9,
      strength: 'A clear opening.',
      improvement: 'Add one concrete example.',
      nextDrill: 'Answer again with one example and a closing sentence.',
    });
  });

  it('scores each criterion from exact transcript evidence and derives dimensions in code', () => {
    const parsed = parseFeedbackResponse(providerResponse(validAssessment()), transcript);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    if (!parsed.evidence) throw new Error('Expected verified evidence');
    expect(parsed.result).toMatchObject({
      clarity: 1,
      structure: 1,
      specificity: 1,
      concision: 1,
      rubricVersion: 'dropmic-message-v1',
      taskMet: true,
      strength: 'The central message is identifiable without guessing.',
      nextDrill: 'On your next Drop, add one useful counterpoint and connect it to your main point.',
    });
    expect(parsed.result.rubricScores).toBeDefined();
    expect(Object.keys(parsed.evidence)).toHaveLength(16);
    expect(parsed.evidence.main_message.reasonCode).toBe('none');
  });

  it('replays saved v1 evaluations after prompt v2 without rewriting their provenance', () => {
    const parsed = parseFeedbackResponse(providerResponse(validAssessment()), transcript);
    if (!parsed.ok) throw new Error('Expected a valid evaluation');
    expect(parsed.result.evaluatorPromptVersion).toBe('dropmic-quick-read-prompt-v2');
    const historical = { ...parsed.result, evaluatorPromptVersion: 'dropmic-quick-read-prompt-v1' };
    expect(parseQuickReadResult(historical)?.evaluatorPromptVersion).toBe('dropmic-quick-read-prompt-v1');
    expect(parseQuickReadResult(parsed.result)?.evaluatorPromptVersion).toBe('dropmic-quick-read-prompt-v2');
    expect(parseQuickReadResult({ ...historical, evaluatorPromptVersion: 'unknown-prompt' })).toBeNull();
  });

  it('derives reason codes from server anchors, not provider text', () => {
    const criteria = validAssessment();
    criteria.relevant_content = { score: 0, evidence: transcript, rationale: 'You move to a detail that does not serve the point.', reasonCode: 'none' };
    criteria.support = { score: 1, evidence: transcript, rationale: 'You give a reason, but it needs more explanation.', reasonCode: 'none' };
    const parsed = parseFeedbackResponse(providerResponse(criteria), transcript);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    if (!parsed.evidence) throw new Error('Expected verified evidence');
    expect(parsed.evidence.relevant_content.reasonCode).toBe('content_off_topic');
    expect(parsed.evidence.support.reasonCode).toBe('support_incomplete');
  });

  it('rejects provider-authored reason codes as unexpected fields', () => {
    expect(parseFeedbackResponse(providerResponseWithReasonCodes(validAssessment()), transcript)).toMatchObject({
      ok: false,
      code: 'invalid_model_schema',
      diagnostics: { field: 'main_message', reason: 'unexpected_field' },
    });
  });

  it('keeps every deterministic Drop Drill within the server coaching word limit', () => {
    const countWords = (value: string) => value.trim().split(/\s+/u).length;
    for (const id of RUBRIC_CRITERION_IDS) {
      const assessment = validAssessment();
      assessment[id] = {
        score: 0,
        evidence: transcript,
        rationale: 'You do not show this behavior in the response.',
        reasonCode: RUBRIC_ANCHORS[id].reasons[0],
      };
      const summary = summarizeRubric(assessment, id === 'repetition'
        ? 'I would rather visit the future. I would rather visit the past.'
        : transcript);
      expect(summary.nextDrill).toBe(RUBRIC_DRILLS[id]);
      expect(countWords(summary.nextDrill)).toBeLessThanOrEqual(28);
      expect(summary.nextDrill).not.toMatch(/\b(?:30|60|90) seconds\b/u);
    }
    expect(countWords(summarizeRubric(validAssessment()).nextDrill)).toBeLessThanOrEqual(28);
  });

  it('selects one fix by rubric priority and withholds the overall score for unmet task', () => {
    const criteria = validAssessment();
    criteria.task_alignment = { score: 0, evidence: transcript, rationale: 'You do not answer the requested task.', reasonCode: 'task_mismatch' };
    criteria.main_message = { score: 1, evidence: transcript, rationale: 'You offer a point, but another idea competes with it.', reasonCode: 'competing_ideas' };
    const parsed = parseFeedbackResponse(providerResponse(criteria), transcript);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.result.taskMet).toBe(false);
    expect(parsed.result.improvement).toBe('Does not address the requested task.');
  });

  it('never pairs a no-repetition finding with a remove-repetition drill', () => {
    const criteria = validAssessment();
    criteria.repetition = {
      score: 0,
      evidence: transcript,
      rationale: 'No unnecessary restatement detected; no evident repetition.',
      reasonCode: 'repetition_unhelpful',
    };
    const parsed = parseFeedbackResponse(providerResponse(criteria), transcript);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.result.rubricScores?.repetition).toBe(0);
    expect(parsed.result.improvement).toContain('No specific improvement was verified');
    expect(parsed.result.nextDrill).not.toMatch(/repeated|repetition/iu);
  });

  it('selects repetition only when the transcript contains a repeated four-word phrase', () => {
    const repeatedTranscript = 'I would rather visit the future. I would rather visit the past.';
    const criteria = validAssessment();
    criteria.repetition = {
      score: 0,
      evidence: repeatedTranscript,
      rationale: 'No repetition was detected.',
      reasonCode: 'repetition_unhelpful',
    };
    const parsed = parseFeedbackResponse(providerResponse(criteria), repeatedTranscript);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.result.improvement).toBe(RUBRIC_ANCHORS.repetition.zero);
    expect(parsed.result.nextDrill).toBe(RUBRIC_DRILLS.repetition);
  });

  it('offers a duration-neutral drill after 30, 60 and 90 second attempts', () => {
    for (const seconds of [30, 60, 90]) {
      const assessment = validAssessment();
      assessment.support = { score: 1, evidence: transcript, rationale: `You have limited support in ${seconds} seconds.`, reasonCode: 'support_incomplete' };
      const summary = summarizeRubric(assessment, transcript);
      expect(summary.fixCriterion).toBe('support');
      expect(summary.nextDrill).toBe(RUBRIC_DRILLS.support);
      expect(summary.nextDrill).not.toContain('60 seconds');
      expect(summary.improvement).toBe(RUBRIC_ANCHORS.support.one);
    }
  });

  it('rejects missing criteria and unscorable judgments but completes valid scores without a quote', () => {
    const missing: Record<string, unknown> = { ...validAssessment() };
    delete missing.focus;
    expect(parseFeedbackResponse(providerResponse(missing), transcript)).toMatchObject({
      ok: false,
      code: 'invalid_model_schema',
      diagnostics: { field: 'focus', reason: 'missing_field' },
    });

    const unscorable = {
      ...validAssessment(),
      main_message: { score: -1, evidence: transcript, rationale: 'The transcript is too unreliable to judge this.', reasonCode: 'no_clear_message' },
    };
    expect(parseFeedbackResponse(providerResponse(unscorable), transcript)).toMatchObject({ ok: false, code: 'unscorable_evaluation' });

    const invalidEvidence = validAssessment();
    invalidEvidence.main_message = { score: 2, evidence: 'invented quote', rationale: 'You connect the point to a useful reason.', reasonCode: 'none' };
    expect(parseFeedbackResponse(providerResponse(invalidEvidence), transcript)).toMatchObject({
      ok: true,
      result: { rubricScores: expect.any(Object) },
      evidence: null,
      evidenceDiagnostics: [{ field: 'main_message', reason: 'invalid_evidence', subreason: 'unmatched' }],
    });
  });

  it.each([
    ['case and punctuation', 'my main idea is school should start later, because tired students cannot focus', 'My main idea is school should start later because tired students cannot focus'],
    ['whitespace', 'My main idea is school   should start later', 'My main idea is school should start later'],
    ['outer quotation marks', '“My main idea is school should start later”', 'My main idea is school should start later'],
  ])('resolves %s differences to an exact transcript span', (_label, quoted, exactSpan) => {
    const criteria = validAssessment();
    criteria.understandable_meaning = { score: 2, evidence: quoted, rationale: 'You make the central idea understandable.', reasonCode: 'none' };
    const parsed = parseFeedbackResponse(providerResponse(criteria), transcript);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    if (!parsed.evidence) throw new Error('Expected verified evidence');
    expect(parsed.evidence.understandable_meaning.excerpt).toBe(exactSpan);
    expect(transcript.includes(parsed.evidence.understandable_meaning.excerpt)).toBe(true);
  });

  it('resolves smart apostrophes and dashes without changing spoken words', () => {
    const spoken = 'I don’t think it’s clear—then I explain why.';
    const criteria = validAssessment();
    for (const id of RUBRIC_CRITERION_IDS) {
      criteria[id].evidence = "i don't think it's clear then i explain why";
    }
    const parsed = parseFeedbackResponse(providerResponse(criteria), spoken);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    if (!parsed.evidence) throw new Error('Expected verified evidence');
    expect(parsed.evidence.understandable_meaning.excerpt).toBe('I don’t think it’s clear—then I explain why');
    expect(spoken.includes(parsed.evidence.understandable_meaning.excerpt)).toBe(true);
  });

  it('withholds ambiguous evidence without failing the core result', () => {
    const spoken = 'We should act. We should act!';
    const criteria = validAssessment();
    for (const id of RUBRIC_CRITERION_IDS) criteria[id].evidence = spoken;
    criteria.understandable_meaning.evidence = 'we should act';
    const rejected = parseFeedbackResponse(providerResponse(criteria), spoken);
    expect(rejected).toMatchObject({
      ok: true,
      evidence: null,
      evidenceDiagnostics: [{ field: 'understandable_meaning', reason: 'invalid_evidence', subreason: 'ambiguous' }],
    });
    expect(JSON.stringify(rejected)).not.toContain('we should act');
  });

  it('keeps Free and Plus core results identical when a quote is unavailable', () => {
    const baseline = parseFeedbackResponse(providerResponse(validAssessment()), transcript);
    const criteria = validAssessment();
    criteria.main_message.evidence = 'PRIVATE_FABRICATED_QUOTE';
    const parsed = parseFeedbackResponse(providerResponse(criteria), transcript);
    expect(baseline.ok).toBe(true);
    expect(parsed.ok).toBe(true);
    if (!baseline.ok || !parsed.ok) return;
    expect(parsed.result).toEqual(baseline.result);
    expect(parsed.evidence).toBeNull();
    const free = shapeQuickReadResponse(parsed.result, 'dropmic-rubric-v2', parsed.evidence, false);
    const plus = shapeQuickReadResponse(parsed.result, 'dropmic-rubric-v2', parsed.evidence, true);
    expect(free).toEqual(plus);
    expect(free).toMatchObject({ status: 'completed', result: { rubricScores: baseline.result.rubricScores } });
    expect(free.result).not.toHaveProperty('rubricEvidence');
    expect(parseQuickReadResult(free.result)).toEqual(baseline.result);
    expect(JSON.stringify(free)).not.toContain('PRIVATE_FABRICATED_QUOTE');
  });

  it('accepts adjacent words that uniquely identify a repeated phrase and stores the exact transcript slice', () => {
    const spoken = 'We should act today. We should act tomorrow.';
    const criteria = validAssessment();
    for (const id of RUBRIC_CRITERION_IDS) criteria[id].evidence = spoken;
    criteria.understandable_meaning.evidence = 'we should act tomorrow';
    const parsed = parseFeedbackResponse(providerResponse(criteria), spoken);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    if (!parsed.evidence) throw new Error('Expected verified evidence');
    expect(parsed.evidence.understandable_meaning.excerpt).toBe('We should act tomorrow');
    expect(spoken.includes(parsed.evidence.understandable_meaning.excerpt)).toBe(true);
  });

  it('accepts 28-word rationales and rejects 29-word rationales without returning their text', () => {
    const rationale28 = ['You', ...Array(27).fill('speak')].join(' ');
    const rationale29 = `${rationale28} PRIVATE_WORD`;
    const criteria = validAssessment();
    criteria.progression.rationale = rationale28;
    const accepted = parseFeedbackResponse(providerResponse(criteria), transcript);
    expect(accepted.ok).toBe(true);
    if (!accepted.ok) return;
    if (!accepted.evidence) throw new Error('Expected verified evidence');
    expect(accepted.evidence.progression.rationale).toBe(rationale28);

    criteria.progression.rationale = rationale29;
    const rejected = parseFeedbackResponse(providerResponse(criteria), transcript);
    expect(rejected).toEqual({
      ok: false,
      code: 'invalid_model_schema',
      diagnostics: { field: 'progression', reason: 'invalid_text' },
    });
    expect(JSON.stringify(rejected)).not.toContain('PRIVATE_WORD');
  });

  it.each([
    'school should end later',
    'school later start should',
    'school tired students',
    'student',
    'invented quote',
  ])('withholds fabricated or noncontiguous evidence without returning it: %s', (quoted) => {
    const criteria = validAssessment();
    criteria.understandable_meaning = { score: 2, evidence: quoted, rationale: 'You make the central idea understandable.', reasonCode: 'none' };
    const parsed = parseFeedbackResponse(providerResponse(criteria), transcript);
    expect(parsed).toMatchObject({
      ok: true,
      evidence: null,
      evidenceDiagnostics: [{ field: 'understandable_meaning', reason: 'invalid_evidence', subreason: 'unmatched' }],
    });
    expect(JSON.stringify(parsed)).not.toContain(quoted);
  });

  it('keeps rejection diagnostics limited to fixed field and reason codes', () => {
    const criteria = validAssessment();
    criteria.understandable_meaning = { score: 2, evidence: 'PRIVATE_DO_NOT_REPORT', rationale: 'You make the central idea understandable.', reasonCode: 'none' };
    const rejected = parseFeedbackResponse(providerResponse(criteria), transcript);
    expect(rejected).toMatchObject({
      ok: true,
      evidence: null,
      evidenceDiagnostics: [{ field: 'understandable_meaning', reason: 'invalid_evidence', subreason: 'unmatched' }],
    });
    expect(JSON.stringify(rejected)).not.toContain('PRIVATE_DO_NOT_REPORT');

    const unknownCriterion = { ...validAssessment(), PRIVATE_FIELD_DO_NOT_REPORT: { score: 2, evidence: transcript, rationale: 'Private text.' } };
    const unknownRejected = parseFeedbackResponse(providerResponse(unknownCriterion), transcript);
    expect(unknownRejected).toMatchObject({ diagnostics: { field: 'output', reason: 'unexpected_field' } });
    expect(JSON.stringify(unknownRejected)).not.toContain('PRIVATE_FIELD_DO_NOT_REPORT');
  });

  it('withholds non-text and overlong evidence instead of truncating or quoting it', () => {
    const criteria = validAssessment();
    const providerCriteria: Record<string, Record<string, unknown>> = Object.fromEntries(Object.entries(criteria).map(([id, judgment]) => [id, { ...judgment }]));
    providerCriteria.understandable_meaning.evidence = transcript.repeat(3);
    expect(parseFeedbackResponse(providerResponse(providerCriteria), transcript)).toMatchObject({
      ok: true, evidence: null,
      evidenceDiagnostics: [{ field: 'understandable_meaning', reason: 'invalid_evidence', subreason: 'overlong' }],
    });
    providerCriteria.understandable_meaning.evidence = { text: transcript };
    expect(parseFeedbackResponse(providerResponse(providerCriteria), transcript)).toMatchObject({
      ok: true, evidence: null,
      evidenceDiagnostics: [{ field: 'understandable_meaning', reason: 'invalid_evidence', subreason: 'non_text' }],
    });
  });

  it.each([
    ['non-text', { private: 'PRIVATE_VALUE' }, transcript, transcript, 'non_text'],
    ['empty', '  ', transcript, transcript, 'empty'],
    ['missing', undefined, transcript, transcript, 'non_text'],
    ['punctuation without words', '“”', transcript, transcript, 'empty'],
    ['overlong input', 'PRIVATE_VALUE'.repeat(20), transcript, transcript, 'overlong'],
    ['unmatched words', 'PRIVATE_UNMATCHED_WORDS', transcript, transcript, 'unmatched'],
    ['ambiguous words', 'we should act', 'We should act. We should act!', 'We should act. We should act!', 'ambiguous'],
    ['overlong transcript span', 'start finish', `start${'.'.repeat(181)}finish`, 'start', 'overlong'],
  ])('reports a fixed private-safe subreason for %s evidence', (_case, evidence, spoken, validEvidence, subreason) => {
    const criteria = validAssessment();
    for (const id of RUBRIC_CRITERION_IDS) criteria[id].evidence = validEvidence;
    const providerCriteria: Record<string, Record<string, unknown>> = Object.fromEntries(
      Object.entries(criteria).map(([id, judgment]) => [id, { ...judgment }]),
    );
    providerCriteria.progression.evidence = evidence;
    const rejected = parseFeedbackResponse(providerResponse(providerCriteria), spoken);
    expect(rejected).toMatchObject({
      ok: true,
      evidence: null,
      evidenceDiagnostics: [{ field: 'progression', reason: 'invalid_evidence', subreason }],
    });
    if (!rejected.ok) throw new Error('Expected valid core result');
    expect(Object.keys(rejected.evidenceDiagnostics[0])).toEqual(['field', 'reason', 'subreason']);
    expect(shapeQuickReadResponse(rejected.result, 'dropmic-rubric-v2', rejected.evidence, true).result).not.toHaveProperty('rubricEvidence');
    expect(JSON.stringify(rejected)).not.toContain('PRIVATE_');
  });

  it('classifies an assessable all-zero answer as task not met without showing an overall score', () => {
    const allZero = Object.fromEntries(RUBRIC_CRITERION_IDS.map((id) => [id, {
      score: 0,
      evidence: transcript,
      rationale: 'You do not show this behavior in the response.',
      reasonCode: RUBRIC_ANCHORS[id].reasons[0],
    }]));
    const parsed = parseFeedbackResponse(providerResponse(allZero), transcript);
    expect(parsed).toMatchObject({ ok: true, result: { taskMet: false } });
    if (!parsed.ok) return;
    expect(shapeQuickReadResponse(parsed.result, 'legacy')).toEqual({ status: 'failed', error: 'task_not_met' });
    expect(shapeQuickReadResponse(parsed.result, 'dropmic-rubric-v2')).toMatchObject({
      status: 'completed', result: { taskMet: false, strength: expect.stringContaining('No specific strength was verified') },
    });
  });

  it('derives a concern reason from a zero score instead of trusting a model enum', () => {
    const assessment = validAssessment();
    assessment.repetition = { score: 0, evidence: transcript, rationale: 'You repeat a point without adding meaning.', reasonCode: 'none' };
    const parsed = parseFeedbackResponse(providerResponse(assessment), transcript);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    if (!parsed.evidence) throw new Error('Expected verified evidence');
    expect(parsed.evidence.repetition.reasonCode).toBe('repetition_unhelpful');
  });

  it('keeps the legacy response shape for installed clients and gates unmet tasks without returning a score', () => {
    const parsed = parseFeedbackResponse(providerResponse(validAssessment()), transcript);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    if (!parsed.evidence) throw new Error('Expected verified evidence');
    expect(shapeQuickReadResponse(parsed.result, 'legacy')).toEqual({
      status: 'completed',
      result: {
        clarity: 1, structure: 1, specificity: 1, concision: 1,
        strength: expect.any(String), improvement: expect.any(String), nextDrill: expect.any(String),
      },
    });
    const offTask = { ...parsed.result, taskMet: false };
    expect(shapeQuickReadResponse(offTask, 'legacy')).toEqual({ status: 'failed', error: 'task_not_met' });
    expect(shapeQuickReadResponse(offTask, 'dropmic-rubric-v1')).toMatchObject({ status: 'completed', result: { taskMet: false } });
  });

  it('returns rubric evidence only to a server-verified Plus result-contract-v2 response', () => {
    const criteria = validAssessment();
    criteria.understandable_meaning.evidence = 'my main idea is school should start later';
    const parsed = parseFeedbackResponse(providerResponse(criteria), transcript);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    if (!parsed.evidence) throw new Error('Expected verified evidence');
    const freeResponse = shapeQuickReadResponse(parsed.result, 'dropmic-rubric-v2', parsed.evidence, false);
    const plusResponse = shapeQuickReadResponse(parsed.result, 'dropmic-rubric-v2', parsed.evidence, true);
    if (freeResponse.status !== 'completed' || plusResponse.status !== 'completed') throw new Error('Expected completed result');
    const free = freeResponse.result;
    const plus = plusResponse.result;
    expect(free).not.toHaveProperty('rubricEvidence');
    expect(plus).toHaveProperty('rubricEvidence');
    expect(free.rubricScores).toEqual(plus.rubricScores);
    expect(plus).toHaveProperty('rubricEvidence.understandable_meaning.excerpt', 'My main idea is school should start later');
    expect(shapeQuickReadResponse(parsed.result, 'dropmic-rubric-v1', parsed.evidence, true).result).not.toHaveProperty('rubricEvidence');

    const resultWithEvidence = { ...parsed.result, rubricEvidence: parsed.evidence };
    expect(shapeQuickReadResponse(resultWithEvidence, 'dropmic-rubric-v2', parsed.evidence, false).result).not.toHaveProperty('rubricEvidence');
    expect(shapeQuickReadResponse(resultWithEvidence, 'dropmic-rubric-v2', null, true).result).not.toHaveProperty('rubricEvidence');
    expect(shapeQuickReadResponse(resultWithEvidence, 'dropmic-rubric-v1', parsed.evidence, true).result).not.toHaveProperty('rubricEvidence');
  });

  it('parses bounded Plus evidence and rejects unknown evidence fields', () => {
    const parsed = parseFeedbackResponse(providerResponse(validAssessment()), transcript);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.evidence).not.toBeNull();
    if (!parsed.evidence) return;
    const candidate = {
      ...parsed.result,
      rubricEvidence: parsed.evidence,
    };
    expect(parseQuickReadResult(candidate)?.rubricEvidence).toEqual(parsed.evidence);
    expect(parseQuickReadResult({
      ...candidate,
      rubricEvidence: { ...parsed.evidence, main_message: { ...parsed.evidence.main_message, privateField: 'drop' } },
    })).toBeNull();
  });
});
