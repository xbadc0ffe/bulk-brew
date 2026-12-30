// The commander's own plan: with no style picked, a Commander deck follows what its commander
// does where the pool fills that with good cards, and is the plain deck it was where it does not.
// Real commanders from the pack; the pools around them are made-up cards.

import { describe, expect, it } from 'vitest';
import { buildDeck } from '../src/builder.ts';
import { deckOptionSearch } from '../src/options.ts';
import { CardIndex } from '../src/pack.ts';
import type { BuildResult, CardRecord, Color, DataPack, Pool } from '../src/types.ts';
import { CONFIG } from './config.test.ts';
import { SETTINGS } from './builder-fixtures.ts';
import { MORE_CARDS, TRIBE_CARDS } from './tribe-cards.ts';
import { OWN_JOBS } from '../src/grow.ts';

const real = (name: string) => [...TRIBE_CARDS, ...MORE_CARDS].find((c) => c.name === name)!;
/** Flying, haste, and a trigger on every instant and sorcery cast: Spellslinger. */
const ADELIZ = real('Adeliz, the Cinder Wind');
const COLORS = ['U', 'R'] as const;

function made(id: string, color: Color, mv: number, more: Partial<CardRecord> = {}): CardRecord {
  return {
    id,
    name: id,
    layout: 'normal',
    mv,
    manaCost: `{${Math.max(0, mv - 1)}}{${color}}`,
    typeLine: 'Creature — Horror',
    text: '',
    colors: [color],
    identity: [color],
    keywords: [],
    types: ['creature'],
    tags: [],
    img: id,
    power: String(mv + 1),
    toughness: String(mv + 1),
    ...more,
  };
}

const SPELL = {
  typeLine: 'Instant',
  types: ['instant' as const],
};

const EARLY_MIN = CONFIG.deckTemplates.templates['100']!.roles.earlyCreature!.min!;

/** Plain creatures at every cost, removal and card draw that also count as spells, and lands. */
function pool(spells: number, payoffs: number, weak = false, lead = ADELIZ) {
  const cards: CardRecord[] = [];
  for (const color of COLORS)
    for (let mv = 1; mv <= 7; mv++)
      for (let i = 0; i < 6; i++) cards.push(made(`${color}-body-${mv}-${i}`, color, mv));
  for (let i = 0; i < spells; i++) {
    const color = COLORS[i % 2]!;
    const mv = 1 + (i % 4);
    // The weak ones do next to nothing for their mana.
    const good = i % 2 ? ['pure-draw', 'draw'] : ['removal-creature', 'removal'];
    cards.push(made(`spell-${i}`, color, mv, { ...SPELL, tags: weak ? [] : good }));
  }
  for (let i = 0; i < payoffs; i++) {
    const mv = 2 + (i % 4);
    const body = weak ? '0' : String(mv + 1);
    cards.push(
      made(`payoff-${i}`, COLORS[i % 2]!, mv, {
        text: 'Whenever you cast an instant or sorcery spell, this creature deals 1 damage to each opponent.',
        power: body,
        toughness: weak ? '1' : body,
      }),
    );
  }
  const basics = COLORS.map((color) =>
    made(color === 'U' ? 'Island' : 'Mountain', color, 0, {
      manaCost: '',
      typeLine: `Basic Land — ${color === 'U' ? 'Island' : 'Mountain'}`,
      types: ['land'],
      colors: [],
      produces: [color],
    }),
  );
  const all = [lead, ...cards, ...basics];
  const pack: DataPack = {
    schema: 2,
    version: 't',
    builtAt: 't',
    cardCount: all.length,
    cards: all,
  };
  const entries = Object.fromEntries([lead, ...cards].map((c) => [c.id, { cardId: c.id, qty: 1 }]));
  return { lead, index: new CardIndex(pack), pool: { entries, updatedAt: 't' } satisfies Pool };
}

type Fixture = ReturnType<typeof pool>;
const build = (f: Fixture, more: { style?: string; requireStyle?: boolean } = {}): BuildResult =>
  buildDeck(
    { size: 100, colors: [], commander: f.lead.id, settings: SETTINGS, ...more },
    f.pool,
    f.index,
    CONFIG,
  );
const copies = (r: BuildResult, prefix: string) =>
  r.deck.cards.reduce((n, c) => n + (c.cardId.startsWith(prefix) ? c.qty : 0), 0);

describe("a commander's own plan", () => {
  const rich = pool(48, 14);

  it('is what best fit builds where the pool fills it with good cards', () => {
    const r = build(rich);
    expect(r.deck.archetype).toBe('spells');
    expect(r.explanation.pick?.plan).toBe(true);
    const serving = copies(r, 'spell-') + copies(r, 'payoff-');
    expect(serving).toBeGreaterThanOrEqual(24);
    expect(copies(r, 'payoff-')).toBeGreaterThanOrEqual(4);
    // The notes say so, with the count the deck holds.
    expect(r.explanation.notes[0]).toMatch(/kept Spellslinger, the plan Adeliz asks for\. Next: /);
    expect(r.explanation.notes[1]).toBe(
      `Built around what Adeliz does: ${serving} cards serve Spellslinger.`,
    );
  });

  it('gives way to a plain deck where the plan cards are weak, or too few', () => {
    for (const f of [pool(48, 14, true), pool(12, 14), pool(48, 0)]) {
      const r = build(f);
      expect(['aggro', 'midrange', 'control']).toContain(r.deck.archetype);
      expect(r.explanation.pick?.plan).toBeUndefined();
      expect(r.explanation.notes.join(' ')).not.toContain('Built around what');
      expect(r.explanation.notes[0]).toContain('the best fit for this bulk list');
    }
  });

  it('is the first option, card for card', () => {
    const req = {
      size: 100 as const,
      colors: [...COLORS],
      commander: ADELIZ.id,
      settings: SETTINGS,
    };
    const search = deckOptionSearch(req, rich.pool, rich.index, CONFIG);
    while (search.step());
    const first = search.state().options[0]!;
    expect(first.result.deck.cards).toEqual(build(rich).deck.cards);
    expect(first.result.explanation.notes[0]).toContain('Built around what Adeliz does');
  });

  it('counts a cheap commander toward the early creatures before calling the deck short', () => {
    // The role fill stops one early creature sooner under it; the notes must too.
    const novice = made('Novice', 'R', 2, {
      typeLine: 'Legendary Creature — Human Wizard',
      text: ADELIZ.text,
      identity: [...COLORS],
    });
    const cheap = pool(48, 14, false, novice);
    const r = build(cheap);
    expect(r.explanation.roles.earlyCreature!.have).toBe(EARLY_MIN - 1);
    expect(r.explanation.notes.filter((n) => n.includes('early creature'))).toEqual([]);
  });

  it('leaves a style the player picks to its own floors', () => {
    const r = build(rich, { style: 'spells', requireStyle: true });
    expect(r.explanation.notes[0]).toBe('Built Spellslinger as asked.');
    expect(r.explanation.pick?.plan).toBeUndefined();
    const plain = build(rich, { style: 'midrange', requireStyle: true });
    expect(plain.deck.archetype).toBe('midrange');
  });

  it('gives the same deck twice', () => {
    expect(build(rich)).toEqual(build(rich));
  });

  it('names only jobs the theme rules have as the ones that lead no plan', () => {
    const styles = CONFIG.themeRules!.styles;
    const jobs = Object.entries(styles).flatMap(([style, s]) =>
      [...s.setup, ...s.payoff].map((j) => `${style}:${j.job}`),
    );
    expect([...OWN_JOBS].filter((j) => !jobs.includes(j))).toEqual([]);
  });
});
