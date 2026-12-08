export const DROPMIC_RUBRIC_VERSION = 'dropmic-message-v1';
export const DROPMIC_TASK_PROFILE_VERSION = 'dropmic-task-profile-v1';
export const DROPMIC_EVALUATOR_PROMPT_VERSION = 'dropmic-quick-read-prompt-v2';
// Saved v1 results must remain readable after the evaluator instructions change.
export const SUPPORTED_DROPMIC_EVALUATOR_PROMPT_VERSIONS = [
  'dropmic-quick-read-prompt-v1',
  DROPMIC_EVALUATOR_PROMPT_VERSION,
] as const;
export const DROPMIC_RESULT_CONTRACT_VERSION = 'dropmic-rubric-v2';
