import type { SkillPackPracticeContent, SkillPackId } from './skill-packs';

export type SpeakingTopic = {
  id: string;
  prompt: string;
  category: string;
  packId?: SkillPackId;
  difficulty?: 1 | 2 | 3 | 4 | 5;
  challengeReady?: boolean;
};

// The core board contains the 19 owner-approved Solari prompts. Keep their IDs
// stable once shipped: saved takes and challenge links retain the selected ID.
export const TOPIC_CATALOG: readonly SpeakingTopic[] = [
  { id: 'cashless-stores', category: 'Debate', prompt: 'Should cashless stores be allowed? Who loses?' },
  { id: 'clean-energy-cost', category: 'Debate', prompt: 'Would you pay more for clean energy? Why?' },
  { id: 'four-day-week-pay-cut', category: 'Perspective', prompt: 'Would you take a pay cut for a four day week?' },
  { id: 'old-post-job', category: 'Debate', prompt: 'Should an old post cost you your job? Why?' },
  { id: 'ghosting-kind', category: 'Perspective', prompt: 'Is ghosting ever a kind way to end it? Why?' },
  { id: 'ai-texting-date', category: 'Perspective', prompt: 'Would you date a person who uses AI to text you?' },
  { id: 'flirt-with-ai', category: 'Debate', prompt: 'Is it cheating to flirt with an AI bot? Why?' },
  { id: 'deport-grown-up-here', category: 'Debate', prompt: 'Is it fair to deport someone who grew up here?' },
  { id: 'ai-homework', category: 'Debate', prompt: 'Is using AI on homework cheating or smart work? Draw a line' },
  { id: 'school-phone-ban', category: 'Debate', prompt: 'Ban phones in school all day? Safer or too far?' },
  { id: 'train-ai-replacement', category: 'Perspective', prompt: 'Would you train an AI to replace your job? Defend it.' },
  { id: 'ai-art-contest', category: 'Debate', prompt: 'Should AI art be in the same contest as human art?' },
  { id: 'data-center-next-door', category: 'Debate', prompt: 'Would you welcome a data center next door? Why?' },
  { id: 'congress-term-limits', category: 'Debate', prompt: 'Should Congress have term limits? Why?' },
  { id: 'billionaire-wealth-cap', category: 'Debate', prompt: 'Should billionaire wealth be capped? At what?' },
  { id: 'politician-big-donor', category: 'Debate', prompt: 'Can a politician serve you and a big donor?' },
  { id: 'adult-kids-elder-care', category: 'Perspective', prompt: 'Is it fair to expect adult kids to care for parents?' },
  { id: 'gun-rights-rules', category: 'Debate', prompt: 'Can you support gun rights and stricter rules?' },
  { id: 'nuclear-plant-neighbor', category: 'Perspective', prompt: 'Would you live next to a nuclear plant?' },
] as const;

export function getTopicById(topicId: string) {
  return TOPIC_CATALOG.find((topic) => topic.id === topicId) ?? null;
}

/** Selects Pack prompts in a repeatable difficulty progression. */
export function selectNextPackTopic(pack: SkillPackPracticeContent, previousTopicId: string | null, seed = Date.now()): SpeakingTopic {
  if (pack.prompts.length === 0) {
    throw new Error('Skill Pack prompt catalog cannot be empty.');
  }
  const previousIndex = pack.prompts.findIndex((topic) => topic.id === previousTopicId);
  if (previousIndex >= 0) {
    const next = pack.prompts[(previousIndex + 1) % pack.prompts.length];
    return { ...next, packId: pack.id };
  }
  const introductoryPrompts = pack.prompts.filter((topic) => topic.difficulty === 1);
  const startingPrompts = introductoryPrompts.length > 0 ? introductoryPrompts : pack.prompts;
  const index = Math.abs(Math.trunc(seed)) % startingPrompts.length;
  return { ...startingPrompts[index], packId: pack.id };
}

function normalizeSeed(seed: number) {
  return Math.abs(Math.trunc(seed)) % TOPIC_CATALOG.length;
}

export function selectTopic(seed: number, previousTopicId?: string | null): SpeakingTopic {
  if (TOPIC_CATALOG.length === 0) {
    throw new Error('Topic catalog cannot be empty.');
  }

  let index = normalizeSeed(seed);
  if (TOPIC_CATALOG[index].id === previousTopicId) {
    index = (index + 1) % TOPIC_CATALOG.length;
  }

  return TOPIC_CATALOG[index];
}

/** Uniformly selects from eligible core prompts; no immediate repeat. */
export function selectNextTopic(previousTopicId: string | null, seed?: number) {
  const eligible = TOPIC_CATALOG.filter((topic) => topic.id !== previousTopicId);
  if (eligible.length === 0) {
    throw new Error('Topic catalog cannot be empty.');
  }
  const index = seed === undefined
    ? Math.floor(Math.random() * eligible.length)
    : Math.abs(Math.trunc(seed)) % eligible.length;
  return eligible[index];
}
