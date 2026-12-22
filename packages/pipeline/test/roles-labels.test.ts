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

  it("checks the card needs pairing's supply labels and its wants' events and states", () => {
    const c = structuredClone(CONFIG);
    const w = c.cardNeeds.wants!;
    w.supply[0]!.labels = [{ anyLabels: ['token-makr'] }];
    w.pairs[0]!.want = { events: ['gain-lif'] };
    w.pairs[1]!.want = { states: ['controls'] };
    const wants = (
      JSON.parse(readFileSync(path.join(ROOT, 'config', 'labeller.json'), 'utf8')) as {
        wants: Parameters<typeof roleLabelProblems>[3];
      }
    ).wants;
    expect(roleLabelProblems(CONFIG, LABELS, undefined, wants)).toEqual([]);
    expect(roleLabelProblems(c, LABELS, undefined, wants)).toEqual([
      'card-needs.wants.supply[0].labels[0].anyLabels: no label "token-makr" in labels.json',
      'card-needs.wants.pairs[0].want.events: no event "gain-lif" in the wants',
      'card-needs.wants.pairs[1].want.states: no state "controls" in the wants',
    ]);
  });
});
