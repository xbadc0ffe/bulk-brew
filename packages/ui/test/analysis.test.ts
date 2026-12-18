import { describe, expect, it } from 'vitest';
import { CardIndex, type ArchetypeReport, type Deck, type ScanReport } from '@bulk-brew/core';
import {
  archetypeViability,
  curveBuckets,
  interactionHint,
  primaryLacks,
  styleChoicesFrom,
  viabilityDetail,
} from '../src/data/analysis.ts';
import { nearestNote } from '../src/data/deckGroups.ts';
import { scanPool } from '@bulk-brew/core';
import {
  bigPool,
  CONFIG_BUNDLE as CONFIG,
  creaturePool,
  PACK,
  SETTINGS,
  thinPool,
} from '../../core/test/builder-fixtures.ts';

const index = new CardIndex(PACK);

const report = (over: Partial<ArchetypeReport>): ArchetypeReport => ({
  archetype: 'tokens',
  label: 'Tokens',
  kind: 'synergy',
  viable: false,
  enablers: { have: 10, want: 10 },
  payoffs: { have: 3, want: 6 },
  margin: -0.5,
  notes: [],
  ...over,
});
const possible = { possible: true } as ScanReport;

describe('archetypeViability', () => {
  it('labels viable, near miss, and not enough', () => {
    expect(archetypeViability(report({ viable: true }), possible, CONFIG)).toBe('viable');
    expect(
      archetypeViability(report({ notes: ['needs 3 more Tokens payoffs'] }), possible, CONFIG),
    ).toBe('near');
    expect(
      archetypeViability(
        report({ notes: ['needs 2 more Tokens enablers', 'needs 2 more Tokens payoffs'] }),
        possible,
        CONFIG,
      ),
    ).toBe('none');
  });

  it('never calls a style near when the pool cannot build the size or the color is wrong', () => {
    const note = report({ notes: ['needs 1 more Tokens payoff'] });
    expect(archetypeViability(note, { possible: false } as ScanReport, CONFIG)).toBe('none');
    const wrongColor = report({
      notes: ['Lifegain does not work in this color', 'needs 1 more Lifegain payoff'],
    });
    expect(archetypeViability(wrongColor, possible, CONFIG)).toBe('none');
    expect(viabilityDetail(wrongColor, possible, 'none')).toBe('does not work in this color');
  });
});

describe('archetypeViability with the theme rules', () => {
  const near = CONFIG.builderWeights.grow.nearMargin;
  const lacks = 'few repeatable ways to fill the graveyard (1 of 2)';
  const ruled = (viable: boolean, margin: number) =>
    // The old fields say viable, so only the rules can make it short or out.
    report({ viable: true, rules: { viable, margin, lacks: viable ? '' : lacks, floors: [] } });

  it('reads the rules where the scan carries them', () => {
    expect(archetypeViability(ruled(true, 1.4), possible, CONFIG)).toBe('viable');
    expect(archetypeViability(ruled(false, near), possible, CONFIG)).toBe('short');
    expect(archetypeViability(ruled(false, near - 0.01), possible, CONFIG)).toBe('none');
  });

  it('reads one field: the scan folds a size it cannot build into the rules', () => {
    const thin = scanPool(thinPool(), index, CONFIG, SETTINGS, 60, ['W']);
    expect(thin.possible).toBe(false);
    for (const r of thin.archetypes) {
      expect(r.rules).toMatchObject({ viable: false, margin: 0 });
      expect(archetypeViability(r, thin, CONFIG)).toBe('none');
    }
  });

  it('says what a short style lacks in a sentence', () => {
    expect(viabilityDetail(ruled(false, near), possible, 'short')).toBe(
      'Few repeatable ways to fill the graveyard (1 of 2)',
    );
    expect(viabilityDetail(ruled(false, 0.1), possible, 'none')).toBe(lacks);
  });
});

describe('styleChoicesFrom', () => {
  const near = CONFIG.builderWeights.grow.nearMargin;
  const scan = (colors: string, archetypes: ArchetypeReport[]) =>
    [colors, { possible: true, colors: [...colors], archetypes } as unknown as ScanReport] as const;
  const rules = (margin: number, lacks = '') => ({
    viable: margin >= 1,
    margin,
    lacks,
    floors: [],
  });
  const at = (archetype: string, over: Partial<ArchetypeReport>) =>
    report({ archetype, label: archetype, ...over });

  it('offers viable, then short, then near styles, and leaves out the rest', () => {
    const scans = new Map([
      scan('WU', [
        at('graveyard', { rules: rules(near + 0.1, 'few graveyard fillers (5 of 8)') }),
        at('tokens', { rules: rules(0.2, 'few cards that make creature tokens (2 of 9)') }),
        at('flyers', { rules: rules(0.1, 'few flyers (1 of 10)') }),
        at('midrange', { kind: 'composition', notes: ['needs 2 more spells'] }),
      ]),
      scan('W', [
        at('graveyard', {
          rules: rules(near + 0.2, 'few cards that fill your graveyard (6 of 8)'),
        }),
        at('tokens', { rules: rules(0.2, 'few cards that make creature tokens (2 of 9)') }),
        at('flyers', { rules: rules(1.5) }),
        at('midrange', { kind: 'composition', notes: ['needs 1 more spell'] }),
      ]),
    ]);
    const choices = styleChoicesFrom(CONFIG, scans);
    expect(choices.map((c) => [c.id, c.state])).toEqual([
      ['flyers', 'viable'],
      ['graveyard', 'short'],
      ['midrange', 'near'],
    ]);
    const label = (id: string) => CONFIG.archetypes.archetypes.find((a) => a.id === id)!;
    expect(choices[0]).toMatchObject({
      label: label('flyers').label,
      description: label('flyers').description,
    });
    // The subset closest to the floors says what is missing.
    expect(choices[1]!.description).toBe('Few cards that fill your graveyard (6 of 8)');
    // A near miss keeps the first subset's note, as before.
    expect(choices[2]!.description).toBe('Needs 2 more spells');
  });

  it('reads real scans: the fixture pool builds Tokens, not Graveyard', () => {
    const pool = bigPool();
    const scans = new Map([['W', scanPool(pool, index, CONFIG, SETTINGS, 60, ['W'])]]);
    const choices = styleChoicesFrom(CONFIG, scans);
    expect(choices.find((c) => c.id === 'tokens')?.state).toBe('viable');
    expect(choices.some((c) => c.id === 'graveyard')).toBe(false);
  });
});

describe('primaryLacks', () => {
  it('reads the fullest subset that can build the size', () => {
    const scan = (colors: string, possible: boolean, lacks: string) =>
      [
        colors,
        {
          possible,
          colors: [...colors],
          archetypes: [report({ rules: { viable: false, margin: 0.2, lacks, floors: [] } })],
        } as unknown as ScanReport,
      ] as const;
    const scans = new Map([
      scan('W', true, 'few cards that make creature tokens (2 of 9)'),
      scan('WUB', false, 'few cards that make creature tokens (0 of 9)'),
      scan('WU', true, 'few cards that make creature tokens (3 of 9)'),
    ]);
    expect(primaryLacks(scans, 'tokens')).toBe('few cards that make creature tokens (3 of 9)');
    expect(primaryLacks(scans, 'graveyard')).toBeUndefined();
  });
});

describe('nearestNote', () => {
  it('says what was asked for, what the bulk list lacks, and what was built', () => {
    const deck = {
      archetype: 'aristocrats',
      explanation: {
        nearest: {
          requested: 'graveyard',
          lacks: 'few repeatable ways to fill the graveyard (1 of 2)',
        },
      },
    } as unknown as Deck;
    expect(nearestNote(CONFIG, deck)).toBe(
      'Asked for Graveyard: your bulk list has few repeatable ways to fill the graveyard (1 of 2). Built Aristocrats instead.',
    );
    expect(nearestNote(CONFIG, { archetype: 'aristocrats' } as Deck)).toBeUndefined();
  });
});

describe('interactionHint', () => {
  const scanOf = (have: number, over: Partial<ScanReport> = {}) =>
    ({
      possible: true,
      size: 60,
      colors: ['W'],
      roles: { cheapInteraction: have },
      ...over,
    }) as unknown as ScanReport;

  it('names cheap interaction below the size minimum, from config', () => {
    // The 60-card template asks at least 2; the role reads mana value 2 or less.
    expect(interactionHint(scanOf(0), CONFIG)).toBe(
      'No cheap interaction in White: your bulk list has no tricks or answers for 2 mana or less, and a 60-card deck wants at least 2.',
    );
    expect(interactionHint(scanOf(1, { colors: ['W', 'U'] }), CONFIG)).toBe(
      'Little cheap interaction in White-Blue: your bulk list has 1 trick or answer for 2 mana or less, and a 60-card deck wants at least 2.',
    );
    // At 40 one is enough.
    expect(interactionHint(scanOf(1, { size: 40 }), CONFIG)).toBeUndefined();
  });

  it('stays quiet when there is enough or the size cannot be built', () => {
    expect(interactionHint(scanOf(2), CONFIG)).toBeUndefined();
    expect(interactionHint(scanOf(0, { possible: false }), CONFIG)).toBeUndefined();
  });

  it('shows for a creature-only bulk list and not for a mixed one', () => {
    for (const size of [60, 40, 20] as const) {
      expect(
        interactionHint(scanPool(creaturePool(), index, CONFIG, SETTINGS, size, 'W'), CONFIG),
      ).toMatch(/^No cheap interaction in White/);
      expect(
        interactionHint(scanPool(bigPool(), index, CONFIG, SETTINGS, size, 'W'), CONFIG),
      ).toBeUndefined();
    }
  });
});

describe('curveBuckets', () => {
  it('folds seven-plus into six-plus', () => {
    expect(curveBuckets([1, 2, 3, 4, 5, 6, 7, 8])).toEqual([1, 2, 3, 4, 5, 6, 15]);
  });
});
