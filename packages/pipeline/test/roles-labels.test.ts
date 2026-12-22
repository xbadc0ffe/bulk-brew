// The roles' label clauses name labels and kinds that labels.json has
// (roleLabelProblems, run by npm run config:check). Reads committed files only.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { LabelsConfig } from '@bulk-brew/core';
import { loadConfigDir, roleLabelProblems } from '../src/check-config.ts';
import { ROOT } from '../src/corpus.ts';

const CONFIG = loadConfigDir(path.join(ROOT, 'config'));
const LABELS = JSON.parse(
  readFileSync(path.join(ROOT, 'config', 'labels.json'), 'utf8'),
) as LabelsConfig;

describe('roleLabelProblems', () => {
  it('finds none in the committed config', () => {
    expect(roleLabelProblems(CONFIG, LABELS)).toEqual([]);
  });

  it('names an unknown label and a kind no named label has', () => {
    const c = structuredClone(CONFIG);
    c.roles.roles[0]!.labels = [
      { anyLabels: ['removl'] },
      { anyLabels: ['tempo'], kinds: ['bonce'] },
      // card-advantage gets its kinds from a reader, so they are not checked.
      { anyLabels: ['card-advantage'], kinds: ['anything'], sameAbility: { anyLabels: ['pmp'] } },
    ];
    expect(roleLabelProblems(c, LABELS)).toEqual([
      'roles.removal.labels[0].anyLabels: no label "removl" in labels.json',
      'roles.removal.labels[1]: no label in "tempo" has kind "bonce"',
      'roles.removal.labels[2].sameAbility.anyLabels: no label "pmp" in labels.json',
    ]);
  });
});
