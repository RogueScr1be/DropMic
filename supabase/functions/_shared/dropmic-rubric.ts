// @ts-ignore Deno requires explicit extensions for local function imports.
import { DROPMIC_RUBRIC_VERSION } from './quick-read-versions.ts';

export { DROPMIC_RUBRIC_VERSION };

export const RUBRIC_DIMENSIONS = {
  clarity: ['main_message', 'task_alignment', 'understandable_meaning', 'internal_consistency'],
  structure: ['orientation', 'progression', 'connections', 'completion'],
  specificity: ['concrete_detail', 'support', 'explanation', 'sufficient_development'],
  concision: ['relevant_content', 'repetition', 'economy_of_wording', 'focus'],
} as const;

export type RubricDimension = keyof typeof RUBRIC_DIMENSIONS;
export type RubricCriterionId = (typeof RUBRIC_DIMENSIONS)[RubricDimension][number];
export type RubricScore = 0 | 1 | 2;
export type RubricScoreMap = Record<RubricCriterionId, RubricScore>;
export type RubricDimensionScores = Record<RubricDimension, number>;

export type RubricJudgment = {
  score: RubricScore;
  evidence: string;
  rationale: string;
  reasonCode: string;
};

export type RubricAssessment = Record<RubricCriterionId, RubricJudgment>;

export const RUBRIC_ANCHORS: Record<RubricCriterionId, { name: string; zero: string; one: string; two: string; reasons: readonly string[] }> = {
  main_message: { name: 'Main message', zero: 'No identifiable central message.', one: 'The message can be inferred, but competing ideas obscure it.', two: 'The central message is identifiable without guessing.', reasons: ['no_clear_message', 'competing_ideas', 'none'] },
  task_alignment: { name: 'Task alignment', zero: 'Does not address the requested task.', one: 'Addresses part of it or drifts substantially.', two: 'Directly addresses the task throughout the substantive response.', reasons: ['task_mismatch', 'partial_or_drifting', 'none'] },
  understandable_meaning: { name: 'Understandable meaning', zero: 'Key statements cannot be interpreted from context.', one: 'Some unclear wording requires reconstruction.', two: 'Key statements communicate understandable meaning.', reasons: ['meaning_unintelligible', 'meaning_ambiguous', 'none'] },
  internal_consistency: { name: 'Internal consistency', zero: 'An unresolved contradiction undermines the message.', one: 'An apparent tension or ambiguity weakens the message.', two: 'Claims fit together, or changes in position are explained.', reasons: ['contradiction_unresolved', 'tension_unresolved', 'none'] },
  orientation: { name: 'Orientation', zero: 'The listener lacks context needed to follow.', one: 'Context arrives late or remains incomplete.', two: 'The opening gives enough direction or context.', reasons: ['context_missing', 'context_late', 'none'] },
  progression: { name: 'Progression', zero: 'Ideas are disconnected.', one: 'The order is followable but contains an unexplained jump.', two: 'Ideas develop in a logical or purposeful sequence.', reasons: ['ideas_disconnected', 'sequence_jump', 'none'] },
  connections: { name: 'Connections', zero: 'Necessary relationships between ideas are missing.', one: 'Some relationships must be inferred.', two: 'Reasons, examples, contrasts, or events connect clearly.', reasons: ['relationship_missing', 'relationship_implicit', 'none'] },
  completion: { name: 'Completion', zero: 'Stops before resolving the central thought.', one: 'The main thought is answered, but the ending is loose.', two: 'Ends with an answer, outcome, takeaway, or intentional resolution.', reasons: ['thought_unresolved', 'ending_loose', 'none'] },
  concrete_detail: { name: 'Concrete detail', zero: 'Remains entirely general.', one: 'Includes a detail that adds limited understanding.', two: 'Includes a relevant example, observation, action, scenario, or precise explanation.', reasons: ['detail_general', 'detail_limited', 'none'] },
  support: { name: 'Support', zero: 'The central claim or message lacks needed support.', one: 'Support is relevant but weak or incomplete.', two: 'Support meaningfully develops the central message.', reasons: ['support_missing', 'support_incomplete', 'none'] },
  explanation: { name: 'Explanation', zero: 'Gives support without explaining its significance.', one: 'The connection to the message is partly explained.', two: 'Makes clear how or why the support matters.', reasons: ['significance_unexplained', 'significance_partial', 'none'] },
  sufficient_development: { name: 'Sufficient development', zero: 'Too little development to understand the message.', one: 'Understandable, with an important explanatory gap.', two: 'Enough development for this task and duration.', reasons: ['development_insufficient', 'development_gap', 'none'] },
  relevant_content: { name: 'Relevant content', zero: 'Substantial content does not serve the message.', one: 'Contains a removable detour.', two: 'Substantive content serves the message.', reasons: ['content_off_topic', 'detour', 'none'] },
  repetition: { name: 'Repetition', zero: 'Repeats ideas without adding meaning.', one: 'Some avoidable restatement.', two: 'Repetition adds purpose or is absent.', reasons: ['repetition_unhelpful', 'restatement_avoidable', 'none'] },
  economy_of_wording: { name: 'Economy of wording', zero: 'Unnecessary phrasing obscures the message.', one: 'Some phrases could be shortened without losing meaning.', two: 'Wording carries meaning efficiently.', reasons: ['wording_obscures', 'wording_redundant', 'none'] },
  focus: { name: 'Focus', zero: 'Unfinished side threads overwhelm the message.', one: 'A side thread distracts from the message.', two: 'Maintains a manageable scope and resolves necessary threads.', reasons: ['side_threads_overwhelm', 'side_thread_distracts', 'none'] },
};

export const RUBRIC_CRITERION_IDS = Object.values(RUBRIC_DIMENSIONS).flat() as RubricCriterionId[];

export function calculateRubricDropScore(scores: RubricScoreMap) {
  const totalPoints = RUBRIC_CRITERION_IDS.reduce((sum, id) => sum + scores[id], 0);
  return Math.round((totalPoints / 32) * 100);
}

export function calculateRubricDimensionScores(scores: RubricScoreMap): RubricDimensionScores {
  return Object.fromEntries(Object.entries(RUBRIC_DIMENSIONS).map(([dimension, ids]) => [
    dimension,
    ids.reduce((sum, id) => sum + scores[id as RubricCriterionId], 0) / 8,
  ])) as RubricDimensionScores;
}

export const RUBRIC_DRILLS: Record<RubricCriterionId, string> = {
  main_message: 'On your next Drop, state your main point early, then support it with one reason.',
  task_alignment: 'On your next Drop, answer the prompt directly before adding a reason.',
  understandable_meaning: 'On your next Drop, explain one idea using plain, complete sentences.',
  internal_consistency: 'On your next Drop, state one position and show how each reason fits it.',
  orientation: 'On your next Drop, open with the context a listener needs.',
  progression: 'On your next Drop, explain one idea, then build to its result in a clear order.',
  connections: 'On your next Drop, connect each reason or example to your main point.',
  completion: 'On your next Drop, resolve your main thought in one closing sentence.',
  concrete_detail: 'On your next Drop, develop one relevant example or observation.',
  support: 'On your next Drop, support your main claim with one relevant reason or example.',
  explanation: 'On your next Drop, explain how your example supports your point.',
  sufficient_development: 'On your next Drop, develop one point with a reason and explanation.',
  relevant_content: 'On your next Drop, keep each sentence connected to your main point.',
  repetition: 'On your next Drop, replace one repeated phrase with a new supporting detail.',
  economy_of_wording: 'On your next Drop, shorten one phrase without losing its meaning.',
  focus: 'On your next Drop, choose one main thread and resolve it.',
};

export type TaskMode = 'cold_take' | 'freestyle' | 'interview_basics' | 'student_basics' | 'challenge_response' | 'unknown';
export type DurationProfile = 30 | 60 | 90 | 'unknown';

export function describeTaskProfile(mode: TaskMode, duration: DurationProfile) {
  const modeDescription: Record<TaskMode, string> = {
    cold_take: 'Cold Take: assess a direct response to a supplied speaking prompt; a clear position, relevant reasoning, and one useful illustration can fully develop one idea.',
    freestyle: 'Freestyle: assess the purpose the speaker establishes for themself; do not invent an external task or require a formula.',
    interview_basics: 'Interview Basics: assess whether the answer responds to the interview question with relevant context, the speaker’s action or reasoning, and an outcome or learning when the question calls for it.',
    student_basics: 'Student Basics: assess whether the explanation or answer fits the learning prompt, develops its key idea, and makes reasoning understandable; do not grade subject-matter correctness.',
    challenge_response: 'Challenge response: assess a direct response to the creator’s prompt using the same message-effectiveness criteria as every other mode.',
    unknown: 'General Drop: assess the task context stored with the attempt; do not infer a task from speaking style.',
  };
  const durationDescription = duration === 30
    ? '30 seconds: one developed idea can earn full credit.'
    : duration === 60
      ? '60 seconds: develop enough explanation for the task without padding.'
      : duration === 90
        ? '90 seconds: sustain development without unnecessary expansion.'
        : 'Duration unknown: do not infer a duration expectation.';
  return `${modeDescription[mode]} ${durationDescription}`;
}

// Used when no criterion scored low enough with verified evidence to anchor a
// personalized fix. Exported so clients can withhold "Practice this fix" for
// this generic text rather than presenting it as a verified improvement cue.
export const GENERIC_FALLBACK_NEXT_DRILL = 'On your next Drop, add one useful counterpoint and connect it to your main point.';

const COACHING_PRIORITY: readonly RubricCriterionId[] = [
  'task_alignment', 'main_message', 'understandable_meaning', 'connections', 'support', 'explanation', 'completion',
  'progression', 'orientation', 'concrete_detail', 'sufficient_development', 'internal_consistency', 'relevant_content',
  'focus', 'repetition', 'economy_of_wording',
];

function hasRepeatedFourWordPhrase(transcript: string): boolean {
  const words = (transcript.toLocaleLowerCase('en').match(/[\p{L}\p{N}]+/gu) ?? []);
  const firstPosition = new Map<string, number>();
  for (let index = 0; index + 4 <= words.length; index += 1) {
    const phrase = words.slice(index, index + 4).join(' ');
    const first = firstPosition.get(phrase);
    if (first !== undefined && index - first >= 4) return true;
    if (first === undefined) firstPosition.set(phrase, index);
  }
  return false;
}

/**
 * Named (not inline) so the client can tell "a specific weakness was
 * verified" apart from "nothing could be verified this time" without the
 * server adding a new response field — comparing `nextDrill` against this
 * exact string is how `src/features/quick-read/practice-fix.ts` decides
 * whether to offer the free "Practice this fix" continuation. Changing this
 * string's wording without also updating that comparison would silently
 * break that feature.
 */
export const UNVERIFIED_FIX_DRILL = 'On your next Drop, add one useful counterpoint and connect it to your main point.';
export const UNVERIFIED_STRENGTH_TEXT = 'No specific strength was verified for this read. Your saved Drop is available to practice again.';
export const UNVERIFIED_IMPROVEMENT_TEXT = 'No specific improvement was verified for this read. Try one new challenge on your next Drop.';

export function summarizeRubric(assessment: RubricAssessment, transcript = '') {
  const scores = Object.fromEntries(RUBRIC_CRITERION_IDS.map((id) => [id, assessment[id].score])) as RubricScoreMap;
  const dimensionScores = calculateRubricDimensionScores(scores);
  const totalPoints = RUBRIC_CRITERION_IDS.reduce((sum, id) => sum + scores[id], 0);
  const orderedFixes = [...COACHING_PRIORITY].sort((a, b) => {
    if (a === 'task_alignment' && scores[a] === 0) return -1;
    if (b === 'task_alignment' && scores[b] === 0) return 1;
    if (a === 'main_message' && scores[a] === 0) return -1;
    if (b === 'main_message' && scores[b] === 0) return 1;
    return scores[a] - scores[b] || COACHING_PRIORITY.indexOf(a) - COACHING_PRIORITY.indexOf(b);
  });
  // A model rationale can contradict its own score. Use the server's anchor
  // for the selected fix, and do not assert a problem without a verified span.
  const selectedFix = orderedFixes.find((id) =>
    scores[id] < 2 && assessment[id].evidence.trim() &&
    (id !== 'repetition' || hasRepeatedFourWordPhrase(transcript))) ?? null;
  const strength = [...RUBRIC_CRITERION_IDS]
    .sort((a, b) => scores[b] - scores[a] || RUBRIC_CRITERION_IDS.indexOf(a) - RUBRIC_CRITERION_IDS.indexOf(b))[0];
  return {
    rubricVersion: DROPMIC_RUBRIC_VERSION,
    rubricScores: scores,
    dimensionScores,
    totalPoints,
    dropScore: calculateRubricDropScore(scores),
    taskMet: scores.task_alignment > 0,
    scoreAvailable: scores.task_alignment > 0,
    strengthCriterion: strength,
    fixCriterion: selectedFix,
    strength: scores[strength] === 2
      ? RUBRIC_ANCHORS[strength].two
      : UNVERIFIED_STRENGTH_TEXT,
    improvement: selectedFix
      ? RUBRIC_ANCHORS[selectedFix][scores[selectedFix] === 0 ? 'zero' : 'one']
      : UNVERIFIED_IMPROVEMENT_TEXT,
    nextDrill: selectedFix
      ? RUBRIC_DRILLS[selectedFix]
      : UNVERIFIED_FIX_DRILL,
  };
}
