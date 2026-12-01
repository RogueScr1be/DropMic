import { afterEach, describe, expect, it, jest } from '@jest/globals';

import { TOPIC_CATALOG, selectNextTopic, selectTopic } from './topic-catalog';

describe('topic catalog', () => {
  afterEach(() => { jest.restoreAllMocks(); });

  it('contains exactly the owner-approved Solari core prompts', () => {
    expect(TOPIC_CATALOG).toHaveLength(19);
    expect(TOPIC_CATALOG.map((topic) => topic.prompt)).toEqual([
      'Should cashless stores be allowed? Who loses?',
      'Would you pay more for clean energy? Why?',
      'Would you take a pay cut for a four day week?',
      'Should an old post cost you your job? Why?',
      'Is ghosting ever a kind way to end it? Why?',
      'Would you date a person who uses AI to text you?',
      'Is it cheating to flirt with an AI bot? Why?',
      'Is it fair to deport someone who grew up here?',
      'Is using AI on homework cheating or smart work? Draw a line',
      'Ban phones in school all day? Safer or too far?',
      'Would you train an AI to replace your job? Defend it.',
      'Should AI art be in the same contest as human art?',
      'Would you welcome a data center next door? Why?',
      'Should Congress have term limits? Why?',
      'Should billionaire wealth be capped? At what?',
      'Can a politician serve you and a big donor?',
      'Is it fair to expect adult kids to care for parents?',
      'Can you support gun rights and stricter rules?',
      'Would you live next to a nuclear plant?',
    ]);
    expect(new Set(TOPIC_CATALOG.map((topic) => topic.id)).size).toBe(19);
  });

  it('selects deterministically from a seed', () => {
    expect(selectTopic(4)).toEqual(selectTopic(4));
    expect(selectTopic(4).id).toBe(TOPIC_CATALOG[4].id);
  });

  it('avoids immediately repeating the previous topic', () => {
    const first = selectTopic(2);
    const next = selectNextTopic(first.id, 2);

    expect(next.id).not.toBe(first.id);
  });

  it('keeps seeded New Drop selection local and repeatable', () => {
    const previous = TOPIC_CATALOG[1];

    expect(selectNextTopic(previous.id, 17)).toEqual(selectNextTopic(previous.id, 17));
    expect(selectNextTopic(previous.id, 17).id).not.toBe(previous.id);
  });

  it('uses a fresh random draw per New Drop from every other core prompt', () => {
    const previous = TOPIC_CATALOG[1];
    const random = jest.spyOn(Math, 'random');
    const eligible = TOPIC_CATALOG.filter((topic) => topic.id !== previous.id);
    eligible.forEach((expected, index) => {
      random.mockReturnValue((index + 0.25) / eligible.length);
      expect(selectNextTopic(previous.id)).toBe(expected);
    });
    expect(random).toHaveBeenCalledTimes(eligible.length);
  });

  it('normalizes negative and decimal seeds', () => {
    expect(selectTopic(-1)).toEqual(selectTopic(1));
    expect(selectTopic(2.9)).toEqual(selectTopic(2));
  });
});
