// A label rule doing a tag rule's job carries that rule's `repeatable` and
// `priority` marks: they set the repeatable floor and the setup-or-payoff pick,
// so a label side without them builds other decks for reasons the card check
// never sees. Reads the committed theme rules and the candidates.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ThemeRulesFile, ThemeStyleRules } from '@bulk-brew/core';
import { ROOT } from '../src/corpus.ts';

type Side = 'setup' | 'payoff';
type Rule = { job: string; repeatable?: boolean; priority?: number };
type Sides = Partial<Record<Side, Rule[]>>;

const RULES = JSON.parse(
  readFileSync(path.join(ROOT, 'config', 'theme-rules.json'), 'utf8'),
) as ThemeRulesFile;
const CANDIDATES = (
  JSON.parse(readFileSync(path.join(ROOT, 'eval', 'themes-on-labels.json'), 'utf8')) as {
    themes: Record<string, { themeCandidate?: Sides }>;
  }
).themes;

function styleOf(id: string): ThemeStyleRules | undefined {
  return id === 'tribes' ? RULES.tribes : RULES.styles[id];
}

/** Label rules whose marks differ from the tag rules of the same job. */
function markProblems(where: string, tags: ThemeStyleRules, labels: Sides): string[] {
  const out: string[] = [];
  for (const side of ['setup', 'payoff'] as const) {
    const tagRules = (tags[side] ?? []) as Rule[];
    for (const l of labels[side] ?? []) {
      const same = tagRules.filter((t) => t.job === l.job);
      if (same.length === 0) continue;
      const repeatable = same.some((t) => t.repeatable === true);
      const priority = same.find((t) => t.priority !== undefined)?.priority;
      if (repeatable !== (l.repeatable === true) || priority !== l.priority)
        out.push(`${where} ${side} "${l.job}"`);
    }
  }
  return out;
}

describe('label rule marks', () => {
  it('match the tag rules of the same job in the theme rules', () => {
    const problems = [...Object.keys(RULES.styles), 'tribes'].flatMap((id) => {
      const s = styleOf(id);
      return s?.labels ? markProblems(id, s, s.labels as Sides) : [];
    });
    expect(problems).toEqual([]);
  });

  it('match them in every candidate', () => {
    const problems = Object.entries(CANDIDATES).flatMap(([key, v]) => {
      const s = styleOf(key.replace(/-(setup|payoff)$/, ''));
      return v.themeCandidate && s ? markProblems(key, s, v.themeCandidate) : [];
    });
    expect(problems).toEqual([]);
  });

  it('finds a missing mark', () => {
    const tags = { setup: [{ job: 'looter', weight: 2, repeatable: true, priority: 1 }] };
    const labels = { setup: [{ job: 'looter' }] };
    expect(markProblems('x', tags as unknown as ThemeStyleRules, labels)).toEqual([
      'x setup "looter"',
    ]);
  });
});
