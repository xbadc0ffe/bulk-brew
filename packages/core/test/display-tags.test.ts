import { describe, expect, it } from 'vitest';
import cardNeeds from '../../../config/card-needs.json';
import shipped from '../../../config/display-tags.json';
import labeller from '../../../config/labeller.json';
import labelsConfig from '../../../config/labels.json';
import { factsFor } from '../src/candidates.ts';
import type { CardNeedsConfig } from '../src/card-needs.ts';
import {
  displayTagLabels,
  displayTagReferences,
  displayTagsFor,
  validateDisplayTags,
  type DisplayTagDef,
  type DisplayTagsConfig,
} from '../src/display-tags.ts';
import { cardEffects, fullyRead } from '../src/labeller/effects.ts';
import { compileGrammar, type LabellerConfig } from '../src/labeller/grammar.ts';
import { cardLabels, compileLabels, type LabelsConfig } from '../src/labeller/labels.ts';
import { readWants } from '../src/labeller/wants.ts';
import { CardIndex } from '../src/pack.ts';
import { encodeReadings, placedWants, READING_FORM } from '../src/reading.ts';
import type { CardRecord, DataPack } from '../src/types.ts';
import { CONFIG_BUNDLE as CONFIG, PACK } from './builder-fixtures.ts';
import { LABEL_CARD } from './label-cards.ts';

const SHIPPED = shipped as unknown as DisplayTagsConfig;
const index = new CardIndex(PACK);
const labels = (id: string) =>
  displayTagsFor(index.get(id)!, factsFor(index, CONFIG, index.get(id)!), SHIPPED, CONFIG).map(
    (t) => t.label,
  );

describe('display tags', () => {
  it('ships a valid file', () => {
    expect(validateDisplayTags(SHIPPED, CONFIG)).toEqual([]);
    expect(displayTagReferences(SHIPPED).size).toBeGreaterThan(10);
  });

  it('tags cards from roles, styles, and Tagger slugs', () => {
    expect(labels('w-removal-0')).toContain('Removal');
    expect(labels('w-draw-0')).toContain('Card advantage');
    expect(labels('w-dork-0')).toContain('Ramp');
    expect(labels('w-creature-1-0')).toContain('Tokens');
  });

  it('reports unknown roles, styles, and empty tags', () => {
    const bad: DisplayTagsConfig = {
      version: 'x',
      tags: [
        { id: 'a', label: 'A', description: '', roles: ['nope'] },
        { id: 'b', label: 'B', description: '', styles: ['nope'] },
        { id: 'c', label: 'C', description: '' },
        { id: 'a', label: 'A', description: '', roles: ['removal'] },
        // A typo key would otherwise make the clause match every card.
        { id: 'd', label: 'D', description: '', match: [{ anyTag: ['draw'] } as never] },
      ],
    };
    const problems = validateDisplayTags(bad, CONFIG).join('\n');
    expect(problems).toMatch(/unknown role nope/);
    expect(problems).toMatch(/unknown style nope/);
    expect(problems).toMatch(/c: needs roles, styles, or match/);
    expect(problems).toMatch(/duplicate id/);
    expect(problems).toMatch(/d: match\[0\]: unknown key "anyTag"/);
  });
});

// The same fixture cards read by the labeller as a pack carries them (as in roles.test.ts).
const NEEDS = cardNeeds as unknown as CardNeedsConfig;
const LABELLER = labeller as unknown as LabellerConfig;
const GRAMMAR = compileGrammar(LABELLER, NEEDS);
const RULES = compileLabels(labelsConfig as unknown as LabelsConfig, LABELLER);
const NAMES = ['Opt', 'Divination', 'Merfolk Looter', 'Unsummon', 'Murder', 'Llanowar Elves'];

function labelPack(names: string[], labelled: boolean): CardRecord[] {
  const cards = names.map((n) => LABEL_CARD[n]!);
  const enc = encodeReadings(
    cards.map((card) => {
      const e = cardEffects(card, GRAMMAR);
      return {
        labels: cardLabels(e, RULES, card),
        wants: placedWants(readWants(card, e, GRAMMAR)),
        effectsRead: fullyRead(e),
      };
    }),
  );
  const out = cards.map((c, i) => ({ ...c, ...enc.cards[i] }));
  const pack: DataPack = {
    schema: 2,
    version: '2026-12-21',
    builtAt: '2026-12-21T00:00:00Z',
    cardCount: out.length,
    cards: out,
    ...(labelled
      ? {
          reading: { form: READING_FORM, grammar: '4', labels: '1', wants: '1' },
          labelTable: enc.labelTable,
          wantTable: enc.wantTable,
        }
      : {}),
  };
  new CardIndex(pack);
  return out;
}

const tagsOf = (cards: CardRecord[], tags = SHIPPED) => {
  const idx = new CardIndex({ schema: 2, version: '', builtAt: '', cardCount: 0, cards: [] });
  return Object.fromEntries(
    cards.map((c) => [
      c.name,
      displayTagsFor(c, factsFor(idx, CONFIG, c), tags, CONFIG).map((t) => t.label),
    ]),
  );
};
const strip = ({ labels: _l, roleLabels: _r, ...t }: DisplayTagDef): DisplayTagDef => t;
const withoutLabels: DisplayTagsConfig = { ...SHIPPED, tags: SHIPPED.tags.map(strip) };

describe('display tags on the labeller reading', () => {
  it('reads a tag from its label clauses where the pack carries the reading', () => {
    const got = tagsOf(labelPack(NAMES, true));
    // Card advantage gains cards; a cantrip and a looter only move them.
    expect(got['Divination']).toContain('Card advantage');
    expect(got['Divination']).not.toContain('Card flow');
    for (const name of ['Opt', 'Merfolk Looter']) {
      expect(got[name], name).toContain('Card flow');
      expect(got[name], name).not.toContain('Card advantage');
    }
    // Bounce is Control, not Removal, on labels.
    expect(got['Unsummon']).toContain('Control');
    expect(got['Unsummon']).not.toContain('Removal');
    expect(got['Murder']).toContain('Removal');
    expect(got['Llanowar Elves']).toContain('Ramp');
  });

  it('reads every tag from its tag matcher on a pack without the reading', () => {
    const cards = labelPack(Object.keys(LABEL_CARD), false);
    expect(tagsOf(cards)).toEqual(tagsOf(cards, withoutLabels));
    // The split holds on tags too: a cantrip is Card flow, not Card advantage.
    expect(tagsOf(cards)['Opt']).toContain('Card flow');
    expect(tagsOf(cards)['Opt']).not.toContain('Card advantage');
  });

  it('falls back to the tag matcher for a card not read whole', () => {
    const [unsummon] = labelPack(['Unsummon'], true);
    // Unsummon read as giving no labels at all: its bounce tag is Control.
    const blank = { ...unsummon!, L: [] as number[] };
    const unread = { ...blank, unread: 1 };
    new CardIndex({
      schema: 2,
      version: '',
      builtAt: '',
      cardCount: 2,
      cards: [blank, unread],
      reading: { form: READING_FORM, grammar: '4', labels: '1', wants: '1' },
      labelTable: [],
      wantTable: [],
    });
    expect(tagsOf([blank])['Unsummon']).not.toContain('Control');
    expect(tagsOf([unread])['Unsummon']).toContain('Control');
  });

  it('reads a tag without label clauses from its tag matcher on a labelled pack', () => {
    const cards = labelPack(NAMES, true);
    // Card flow and Card advantage left on tags, as a tag that failed its judging stays.
    const tags = {
      ...SHIPPED,
      tags: SHIPPED.tags.map((t) => (['cardFlow', 'cardAdvantage'].includes(t.id) ? strip(t) : t)),
    };
    const onTags = tags.tags.filter((t) => t.match && !displayTagLabels(t, CONFIG));
    expect(onTags.map((t) => t.label)).toEqual(
      expect.arrayContaining(['Card flow', 'Card advantage']),
    );
    const got = tagsOf(cards, tags);
    const want = tagsOf(cards, withoutLabels);
    const on = (labels: string[]) => labels.filter((l) => onTags.some((t) => t.label === l));
    for (const c of cards) expect(on(got[c.name]!), c.name).toEqual(on(want[c.name]!));
  });

  it("reads a roleLabels tag from its role's label clauses, then its own", () => {
    const advantage = SHIPPED.tags.find((t) => t.id === 'cardAdvantage')!;
    const role = CONFIG.roles.roles.find((r) => r.id === 'cardAdvantage')!;
    expect(advantage.roleLabels).toBe('cardAdvantage');
    expect(displayTagLabels(advantage, CONFIG)).toEqual(role.labels);
    const own = { anyLabels: ['card-flow'] };
    expect(displayTagLabels({ ...advantage, labels: [own] }, CONFIG)).toEqual([
      ...role.labels!,
      own,
    ]);
  });
});

describe('earnRoles', () => {
  const tag: DisplayTagsConfig = {
    version: 'x',
    tags: [
      {
        id: 'x',
        label: 'X',
        description: '',
        earnRoles: ['cardAdvantage'],
        match: [{ anyTags: ['draw'] }],
      },
    ],
  };
  const [divination] = labelPack(['Divination'], false);
  const facts = factsFor(index, CONFIG, divination!);
  const shown = (earned?: boolean) =>
    displayTagsFor(
      divination!,
      facts,
      tag,
      CONFIG,
      earned === undefined ? undefined : { earned: () => earned, size: 60 },
    ).length > 0;

  it('never gives a tag, but takes it away in a deck that does not earn the role', () => {
    expect(facts.roles).toContain('cardAdvantage');
    expect(shown()).toBe(true);
    expect(shown(true)).toBe(true);
    expect(shown(false)).toBe(false);
  });
});

describe('display tag validation', () => {
  it('reports label clauses with no match, bad label keys, and unknown earn roles', () => {
    const bad: DisplayTagsConfig = {
      version: 'x',
      tags: [
        {
          id: 'a',
          label: 'A',
          description: '',
          roles: ['removal'],
          labels: [{ anyLabels: ['x'] }],
        },
        {
          id: 'b',
          label: 'B',
          description: '',
          match: [{ anyTags: ['draw'] }],
          labels: [{ anyLabel: ['x'] } as never],
        },
        { id: 'c', label: 'C', description: '', roles: ['removal'], earnRoles: ['nope'] },
        { id: 'd', label: 'D', description: '', roles: ['removal'], roleLabels: 'nope' },
        {
          id: 'e',
          label: 'E',
          description: '',
          match: [{ anyTags: ['draw'] }],
          roleLabels: 'finisher',
        },
        { id: 'f', label: 'F', description: '', roles: ['removal'], roleLabels: 'removal' },
      ],
    };
    const problems = validateDisplayTags(bad, CONFIG).join('\n');
    expect(problems).toMatch(/a: labels need a match to fall back on/);
    expect(problems).toMatch(/d: roleLabels: unknown role nope/);
    expect(problems).toMatch(/e: roleLabels: role finisher has no label clauses/);
    expect(problems).toMatch(/f: labels need a match to fall back on/);
    expect(problems).toMatch(/b: labels\[0\]: unknown key "anyLabel"/);
    expect(problems).toMatch(/c: unknown role nope/);
    expect(problems).toMatch(/c: earnRoles need a match to check/);
  });
});
