import { readdirSync } from 'node:fs';
import { describe, expect, it } from '@jest/globals';

describe('bundled automatic audio assets', () => {
  it('uses URL-safe names for Metro development asset requests', () => {
    const names = readdirSync('assets/audio');
    expect(names.length).toBeGreaterThan(0);
    expect(names).toEqual(expect.arrayContaining(['completion-bell.mp3', 'solari-board-sound.m4a']));
    for (const name of names) {
      expect(name).toMatch(/^[a-z0-9-]+\.(mp3|m4a)$/);
    }
  });
});
