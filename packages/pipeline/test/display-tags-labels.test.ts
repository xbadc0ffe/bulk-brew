// The display tags' label clauses name labels and kinds that labels.json has
// (roleLabelProblems with the display tags, run by npm run config:check).
// Reads committed files only.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { DisplayTagsConfig, LabelsConfig } from '@bulk-brew/core';
import { loadConfigDir, roleLabelProblems } from '../src/check-config.ts';
import { ROOT } from '../src/corpus.ts';

const CONFIG = loadConfigDir(path.join(ROOT, 'config'));
const read = <T>(file: string) =>
  JSON.parse(readFileSync(path.join(ROOT, 'config', file), 'utf8')) as T;
const LABELS = read<LabelsConfig>('labels.json');
const DISPLAY_TAGS = read<DisplayTagsConfig>('display-tags.json');

describe('display tag label clauses', () => {
  it('name only labels and kinds labels.json has', () => {
    expect(DISPLAY_TAGS.tags.some((t) => t.labels?.length)).toBe(true);
    expect(roleLabelProblems(CONFIG, LABELS, DISPLAY_TAGS)).toEqual([]);
  });

  it('report an unknown label and a kind no named label has', () => {
    const tags = structuredClone(DISPLAY_TAGS);
    tags.tags[0]!.labels = [
      { anyLabels: ['removl'] },
      { anyLabels: ['tempo'], kinds: ['bonce'], notSameAbility: { anyLabels: ['pmp'] } },
    ];
    expect(roleLabelProblems(CONFIG, LABELS, tags)).toEqual([
      `display-tags.${tags.tags[0]!.id}.labels[0].anyLabels: no label "removl" in labels.json`,
      `display-tags.${tags.tags[0]!.id}.labels[1]: no label in "tempo" has kind "bonce"`,
      `display-tags.${tags.tags[0]!.id}.labels[1].notSameAbility.anyLabels: no label "pmp" in labels.json`,
    ]);
  });
});
