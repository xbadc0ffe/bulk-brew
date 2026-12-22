import { describe, expect, it } from 'vitest';
import {
  learnedPlanFor,
  learnedSize,
  parseLearnedData,
  trimLearned,
  validateLearnedConfig,
  type LearnedConfig,
  type LearnedDataFile,
} from '../src/learned.ts';
import { configVersion, validateConfig } from '../src/config.ts';
import { CONFIG } from './config.test.ts';

const FILE: LearnedDataFile = {
  schema: 1,
  version: 'abc',
  sources: { corpus: '2026-11-03.s2' },
  ids: ['a', 'b', 'c'],
  fit: { tokens: [[0, 2.5]] },
  commanders: [],
  pairs: [[0, 1, 1.8]],
  combos: [['1-2', [0, 1], -1, [13], 'C', 3]],
  results: { '13': 'Infinite damage' },
};

const LEARNED: LearnedConfig = {
  plans: {
    version: 'p1',
    bulkShare: { tokens: { W: 0.08, C: 0.02 } },
    tribeShare: { Elf: { G: 0.05 } },
    sizes: {
      '60': {
        features: ['theme enablers', 'creatures'],
        all: [null, [0.5, 0.6, 0.7]],
        plans: {
          tokens: {
            decks: 8,
            source: 'plan',
            q: [
              [0.2, 0.25, 0.3],
              [0.5, 0.6, 0.7],
            ],
            lands: [24, 25, 25],
          },
        },
      },
    },
  },
  tags: { version: 'g1', fit: { tokens: { 'synergy-token': 3 } }, pairs: [['a', 'b', 2]] },
};

describe('learned card data', () => {
  it('reads plan fit, pairs both ways, and combos', () => {
    const { data, problems } = parseLearnedData(JSON.stringify(FILE));
    expect(problems).toEqual([]);
    expect(data!.version).toBe('abc');
    expect(data!.fit.get('tokens')!.get('a')).toBe(2.5);
    expect(data!.pairs.get('b')!.get('a')).toBe(1.8);
    const combo = data!.combosByCard.get('b')![0]!;
    expect(combo).toMatchObject({ id: '1-2', cards: ['a', 'b'], results: ['Infinite damage'] });
    expect(combo.commanderLegal && combo.vintageLegal).toBe(true);
  });

  it('loads an older file that still lists commanders, and ignores them', () => {
    const old = { ...FILE, commanders: [[2, { tokens: 0.4 }, [[0, 0.3]]]] };
    const { data, problems } = parseLearnedData(JSON.stringify(old));
    expect(problems).toEqual([]);
    expect(data!.fit.get('tokens')!.get('a')).toBe(2.5);
    expect(trimLearned(data!.file, new Set(['a', 'c'])).commanders).toEqual([]);
  });

  it('refuses a file with bad card references, another schema, or broken JSON', () => {
    expect(parseLearnedData('{').data).toBeUndefined();
    expect(parseLearnedData(JSON.stringify({ ...FILE, schema: 2 })).data).toBeUndefined();
    expect(parseLearnedData(JSON.stringify({ ...FILE, fit: { x: [null] } })).data).toBeUndefined();
    const bad = { ...FILE, pairs: [[0, 9, 1.5]] };
    const { data, problems } = parseLearnedData(JSON.stringify(bad));
    expect(data).toBeUndefined();
    expect(problems).toContain('pairs: bad entry');
  });
});

describe('trimLearned', () => {
  it('keeps only what a pool of the given cards can use', () => {
    const t = trimLearned(FILE, new Set(['a', 'c']));
    expect(t.ids).toEqual(['a']);
    expect(t.pairs).toEqual([]);
    expect(t.combos).toEqual([]);
    expect(t.commanders).toEqual([]);
    expect(parseLearnedData(JSON.stringify(t)).problems).toEqual([]);
  });
});

describe('learned config', () => {
  it('validates and joins the config version', () => {
    expect(validateLearnedConfig(LEARNED, new Set(['tokens']))).toEqual([]);
    const withLearned = { ...CONFIG, learned: LEARNED };
    expect(validateConfig(withLearned)).toEqual([]);
    const { learned: _shipped, ...bare } = CONFIG;
    expect(configVersion(withLearned)).toBe(`${configVersion(bare)}.pp1.gg1`);
  });

  it('flags unknown styles and broken spreads', () => {
    const broken: LearnedConfig = {
      ...LEARNED,
      plans: {
        ...LEARNED.plans,
        sizes: {
          '60': {
            ...LEARNED.plans.sizes['60']!,
            plans: {
              nope: { decks: 1, source: 'plan', q: [null, [0.7, 0.6, 0.5]], lands: [1, 2, 3] },
            },
          },
        },
      },
    };
    const problems = validateLearnedConfig(broken, new Set(['tokens']));
    expect(problems.some((p) => p.includes('nope: unknown style'))).toBe(true);
    expect(problems.some((p) => p.includes('[q1, median, q3]'))).toBe(true);
  });
});

describe('learned profiles on labels', () => {
  const plans = LEARNED.plans;
  const block = plans.sizes['60']!;
  const ON_LABELS: LearnedConfig = {
    ...LEARNED,
    plans: {
      ...plans,
      sizes: {
        '60': {
          features: ['theme enablers', 'role removal', 'creatures'],
          all: [null, [0.1, 0.12, 0.15], [0.5, 0.6, 0.7]],
          plans: {
            tokens: {
              ...block.plans.tokens!,
              q: [
                [0.2, 0.25, 0.3],
                [0.1, 0.11, 0.12],
                [0.5, 0.6, 0.7],
              ],
            },
          },
          bias: { tokens: 1 },
          labels: {
            features: ['role removal'],
            all: [[0.05, 0.08, 0.1]],
            plans: { tokens: [[0.04, 0.05, 0.06]] },
            bias: { tokens: 2 },
          },
        },
      },
    },
  };
  const config = { ...CONFIG, learned: ON_LABELS };

  it('takes the role spreads and weights learned on labels only for a deck that reads them', () => {
    expect(validateLearnedConfig(ON_LABELS, new Set(['tokens']))).toEqual([]);
    const tags = learnedSize(config, 60, false)!;
    expect(tags.all[1]).toEqual([0.1, 0.12, 0.15]);
    expect(tags.bias).toEqual({ tokens: 1 });
    const read = learnedSize(config, 60, true)!;
    expect(read.labels).toBeUndefined();
    expect(read.all).toEqual([null, [0.05, 0.08, 0.1], [0.5, 0.6, 0.7]]);
    expect(read.bias).toEqual({ tokens: 2 });
    // Features that read no role stay as learned once.
    expect(learnedPlanFor(config, 'tokens', 60, true)!.q).toEqual([
      [0.2, 0.25, 0.3],
      [0.04, 0.05, 0.06],
      [0.5, 0.6, 0.7],
    ]);
    expect(learnedPlanFor(config, 'tokens', 60, false)!.q[1]).toEqual([0.1, 0.11, 0.12]);
    // A file learned before the block existed reads on tags either way.
    const old = { ...CONFIG, learned: LEARNED };
    expect(learnedSize(old, 60, true)).toBe(LEARNED.plans.sizes['60']);
  });

  it('flags a labels block that does not line up with its size', () => {
    const l = ON_LABELS.plans.sizes['60']!.labels!;
    const broken: LearnedConfig = {
      ...ON_LABELS,
      plans: {
        ...ON_LABELS.plans,
        sizes: {
          '60': {
            ...ON_LABELS.plans.sizes['60']!,
            labels: { ...l, features: ['role nope'], plans: { other: [null] }, bias: { x: NaN } },
          },
        },
      },
    };
    const problems = validateLearnedConfig(broken, new Set(['tokens']));
    expect(problems).toContain(
      'learned.plans.sizes.60.labels.features: must list features of the size',
    );
    expect(problems).toContain(
      'learned.plans.sizes.60.labels.plans.tokens: needs one spread per feature',
    );
    expect(problems).toContain('learned.plans.sizes.60.labels.plans.other: no such plan');
    expect(problems).toContain('learned.plans.sizes.60.labels.bias.x: must be a number');
  });
});
