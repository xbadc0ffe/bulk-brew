import { describe, expect, it } from 'vitest';
import { listCandidates, maxCopiesFor } from '../src/candidates.ts';
import { templateFor } from '../src/config.ts';
import {
  BuildError,
  buildClassic,
  buildDeck,
  compareCandidates,
  curveTargets,
  styleCounts,
} from '../src/builder.ts';
import { commitDeck, newDeckId, returnDeck } from '../src/decks.ts';
import { deckToDecklist, pairPackets } from '../src/export.ts';
import { planLandCount } from '../src/lands.ts';
import { CardIndex } from '../src/pack.ts';
import { poolSize } from '../src/pool.ts';
import { scanPool } from '../src/scan.ts';
import type { Deck, DeckSize } from '../src/types.ts';
import {
  bigPool,
  CONFIG_BUNDLE as CONFIG,
  HAND_CONFIG,
  creaturePool,
  PACK,
  SETTINGS,
  thinPool,
} from './builder-fixtures.ts';

const index = new CardIndex(PACK);

describe('listCandidates', () => {
  it('keeps only cards whose identity fits, skips Un-sets, and caps copies', () => {
    const cands = listCandidates(bigPool(6), index, CONFIG, SETTINGS, 'W', 60);
    const ids = cands.map((c) => c.facts.card.id);
    expect(ids).not.toContain('u-creature');
    expect(ids).not.toContain('wu-creature');
    expect(ids).not.toContain('w-unset');
    expect(ids).toContain('c-artifact');
    expect(ids).not.toContain('plains');
    expect(cands.every((c) => c.available <= 4)).toBe(true);
    expect(ids).toEqual([...ids].sort());
  });

  it('includes Un-sets and tracked basics when the settings say so', () => {
    const cands = listCandidates(
      bigPool(),
      index,
      CONFIG,
      { ...SETTINGS, includeUnsets: true, unlimitedBasics: false },
      'W',
      60,
    );
    const ids = cands.map((c) => c.facts.card.id);
    expect(ids).toContain('w-unset');
    expect(cands.find((c) => c.facts.card.id === 'plains')?.available).toBe(30);
  });

  it('uses the template copy limit when the setting is absent', () => {
    expect(maxCopiesFor({ ...SETTINGS, maxCopies: {} as never }, CONFIG, 20)).toBe(2);
    expect(maxCopiesFor(SETTINGS, CONFIG, 20)).toBe(2);
  });
});

describe('scanPool', () => {
  it('reports viability and near-miss notes', () => {
    const big = scanPool(bigPool(), index, CONFIG, SETTINGS, 60, 'W');
    expect(big.possible).toBe(true);
    const tokens = big.archetypes.find((a) => a.archetype === 'tokens')!;
    expect(tokens.viable).toBe(true);
    expect(tokens.enablers.have).toBeGreaterThanOrEqual(tokens.enablers.want);

    const thin = scanPool(thinPool(), index, CONFIG, SETTINGS, 60, 'W');
    expect(thin.possible).toBe(false);
    expect(thin.notes[0]).toMatch(/more spells/);
    expect(thin.archetypes.every((a) => !a.viable)).toBe(true);
    const lifegain = big.archetypes.find((a) => a.archetype === 'lifegain')!;
    expect(lifegain.viable).toBe(false);
    expect(lifegain.notes.join(' ')).toMatch(/needs \d+ more Lifegain/);
  });

  it('counts the copies that could earn each role the template asks a minimum of', () => {
    const big = scanPool(bigPool(), index, CONFIG, SETTINGS, 60, 'W');
    // Six one-mana tricks and three two-mana removal spells, four copies each.
    expect(big.roles['cheapInteraction']).toBe(36);
    expect(Object.keys(big.roles).sort()).toEqual(
      Object.entries(CONFIG.deckTemplates.templates['60']!.roles)
        .filter(([, q]) => (q.min ?? 0) > 0)
        .map(([id]) => id)
        .sort(),
    );
    // The plain shapes read the same counts: Midrange is short of no role here.
    expect(big.archetypes.find((a) => a.archetype === 'midrange')!.notes).toEqual([]);
    const creatures = scanPool(creaturePool(), index, CONFIG, SETTINGS, 60, 'W');
    expect(creatures.roles['cheapInteraction']).toBe(0);
  });

  it('is empty for a color the pool lacks', () => {
    const blue = scanPool(bigPool(), index, CONFIG, SETTINGS, 40, 'U');
    // Four blue creatures plus four colorless rocks.
    expect(blue.candidates).toBe(8);
    expect(blue.possible).toBe(false);
  });
});

describe('planLandCount', () => {
  it('applies base, slope, credits, rounding, and clamping', () => {
    const t = templateFor(CONFIG, 60);
    const facts = (id: string) =>
      listCandidates(bigPool(), index, CONFIG, SETTINGS, 'W', 60).find(
        (c) => c.facts.card.id === id,
      )!.facts;
    // Reference average with no sources gives the base count.
    const flat = planLandCount(t, [
      { facts: facts('w-creature-3-0'), qty: 18 },
      { facts: facts('w-creature-3-1'), qty: 18 },
    ]);
    expect(flat.averageMv).toBe(3);
    expect(flat.count).toBe(
      Math.round(t.baseLands + t.landFormula.slopePerMv * (3 - t.landFormula.referenceMv)),
    );
    // Cheap dorks earn credit.
    const dorky = planLandCount(t, [
      { facts: facts('w-creature-3-0'), qty: 30 },
      { facts: facts('w-dork-0'), qty: 4 },
    ]);
    expect(dorky.cheapManaSources).toBe(4);
    expect(dorky.credits).toBeCloseTo(4 * t.landFormula.credits.dorkCheap, 5);
    expect(dorky.count).toBeLessThanOrEqual(flat.count);
    // Clamp.
    const heavy = planLandCount(t, [{ facts: facts('w-creature-6-0'), qty: 36 }]);
    expect(heavy.count).toBe(t.landFormula.max);
  });
});

describe('compareCandidates', () => {
  const cands = listCandidates(bigPool(), index, CONFIG, SETTINGS, 'W', 60);
  const by = (id: string) => cands.find((c) => c.facts.card.id === id)!;
  it('follows the configured tiebreak order', () => {
    const cheap = by('w-creature-1-1');
    const beefy = by('w-creature-5-1');
    expect(compareCandidates(cheap, beefy, ['lowerMv', 'name'], () => 0)).toBeGreaterThan(0);
    expect(compareCandidates(beefy, cheap, ['statsPerMana', 'lowerMv'], () => 0)).toBeLessThan(0);
    expect(
      compareCandidates(beefy, cheap, ['themeTagHits', 'lowerMv'], (c) => (c === beefy ? 1 : 0)),
    ).toBeGreaterThan(0);
    // Ids break the final tie both ways, so sorting is total.
    expect(compareCandidates(cheap, beefy, [], () => 0)).toBe(
      -compareCandidates(beefy, cheap, [], () => 0),
    );
  });
});

describe('curveTargets', () => {
  it('rounds to exactly the slot count', () => {
    const shape = [0.2, 0.33, 0.25, 0.14, 0.06, 0.02, 0];
    for (const slots of [36, 23, 12, 1]) {
      const targets = curveTargets(shape, slots);
      expect(targets).toHaveLength(8);
      expect(targets[0]).toBe(0);
      expect(targets.reduce((a, b) => a + b, 0)).toBe(slots);
    }
  });
});

function build(size: DeckSize, style?: string, config = CONFIG) {
  const base = { size, colors: ['W' as const], settings: SETTINGS, id: 'test', createdAt: 't' };
  return buildDeck(style ? { ...base, style } : base, bigPool(), index, config);
}

/** The classic builder alone, which buildDeck now sends only secondary styles and tribes. */
function classic(size: DeckSize, style?: string, config = CONFIG) {
  const base = { size, colors: ['W' as const], settings: SETTINGS, id: 'test', createdAt: 't' };
  return buildClassic(style ? { ...base, style } : base, bigPool(), index, config);
}

function total(deck: Deck): number {
  return (
    deck.cards.reduce((n, c) => n + c.qty, 0) +
    Object.values(deck.basics).reduce((a, b) => a + (b ?? 0), 0)
  );
}

describe("the card score's builder switch", () => {
  const on = {
    ...CONFIG,
    cardScore: {
      ...CONFIG.cardScore!,
      builder: { ...CONFIG.cardScore!.builder, withinSlot: true },
    },
  };
  const { cardScore: _score, ...bare } = CONFIG;
  const cards = (r: ReturnType<typeof build>) => r.deck.cards.map((c) => `${c.qty} ${c.cardId}`);

  it('leaves the decks as strength builds them while it is off, and on a pack without the reading', () => {
    for (const size of [60, 40, 20] as const) {
      const shipped = build(size);
      expect(cards(build(size, undefined, bare))).toEqual(cards(shipped));
      expect(cards(build(size, undefined, on))).toEqual(cards(shipped));
      const old = classic(size);
      expect(cards(classic(size, undefined, bare))).toEqual(cards(old));
      expect(cards(classic(size, undefined, on))).toEqual(cards(old));
    }
  });
});

describe('buildDeck', () => {
  it('builds exact-size, legal, deterministic decks for every size', () => {
    for (const size of [60, 40, 20] as const) {
      const a = build(size);
      const b = build(size);
      expect(total(a.deck)).toBe(size);
      expect(a).toEqual(b);
      const t = templateFor(CONFIG, size);
      expect(a.explanation.lands.count).toBeGreaterThanOrEqual(t.landFormula.min);
      expect(a.explanation.lands.count).toBeLessThanOrEqual(t.landFormula.max);
      const limit = maxCopiesFor(SETTINGS, CONFIG, size);
      for (const dc of a.deck.cards) {
        const card = index.get(dc.cardId)!;
        expect(card.identity.every((c) => c === 'W')).toBe(true);
        expect(card.unset).toBeUndefined();
        expect(dc.qty).toBeLessThanOrEqual(limit);
        expect(dc.why).toBeTruthy();
      }
      expect(a.deck.basics.W).toBeGreaterThan(0);
      expect(a.explanation.curve).toHaveLength(8);
    }
  });

  it('meets role minimums when the pool allows and honors a viable style', () => {
    const r = build(60, 'tokens');
    expect(r.deck.archetype).toBe('tokens');
    for (const [role, count] of Object.entries(r.explanation.roles)) {
      const min = templateFor(CONFIG, 60).roles[role]?.min ?? 0;
      expect(count.have, role).toBeGreaterThanOrEqual(min);
    }
    expect(r.deck.cards.some((c) => /^(Setup|Payoff): /.test(c.why ?? ''))).toBe(true);
  });

  it('keeps a picked style at its minimums through the swaps', () => {
    for (const size of [60, 40, 20] as const) {
      const [tokens, ...rest] = styleCounts(build(size, 'tokens').deck, index, CONFIG);
      expect(rest).toEqual([]);
      expect(tokens).toMatchObject({ id: 'tokens', label: 'Tokens', tribal: false });
      expect(tokens!.enablers.have, `${size} enablers`).toBeGreaterThanOrEqual(
        tokens!.enablers.want,
      );
      expect(tokens!.payoffs.have, `${size} payoffs`).toBeGreaterThanOrEqual(tokens!.payoffs.want);
    }
  });

  it('falls back with a note when the style is not viable, or drops the plan', () => {
    // The classic builder builds the best fit instead.
    const r = classic(20, 'lifegain');
    expect(r.deck.archetype).not.toBe('lifegain');
    expect(r.explanation.notes.join(' ')).toMatch(/not viable/);
    // A style not asked for by name is one plan of a list: the grow builder refuses it.
    expect(() => build(60, 'lifegain')).toThrow(
      'Not enough cards to build Lifegain: your bulk list has few cards that gain life (0 of 10).',
    );
    expect(() => build(20, 'lifegain')).toThrow(
      'Not enough cards to build Lifegain: your bulk list has few cards that gain life (0 of 5).',
    );
  });

  it('throws a plain-language error on a thin pool', () => {
    expect(() =>
      buildDeck({ size: 60, colors: ['W'], settings: SETTINGS }, thinPool(), index, CONFIG),
    ).toThrow(BuildError);
    expect(() =>
      buildDeck({ size: 60, colors: ['U'], settings: SETTINGS }, bigPool(), index, CONFIG),
    ).toThrow(/Blue/);
  });

  it('builds creature-only pools at every size by relaxing type caps in the last pass', () => {
    for (const size of [60, 40, 20] as const) {
      const r = buildDeck(
        { size, colors: ['W'], settings: SETTINGS, id: 't', createdAt: 't' },
        creaturePool(),
        index,
        CONFIG,
      );
      expect(total(r.deck)).toBe(size);
      expect(r.deck.cards.every((c) => index.get(c.cardId)!.types.includes('creature'))).toBe(true);
      const scan = scanPool(creaturePool(), index, CONFIG, SETTINGS, size, 'W');
      expect(scan.possible).toBe(true);
    }
  });

  it('uses good nonbasic lands and skips bad ones', () => {
    const r = build(60);
    const ids = r.deck.cards.map((c) => c.cardId);
    expect(ids).toContain('w-good-land');
    expect(r.explanation.lands.nonbasics).toBeGreaterThan(0);
    const landNotes = r.deck.cards.filter((c) => c.why?.startsWith('Land:'));
    expect(landNotes.length).toBeGreaterThan(0);
  });
});

describe('commit and return', () => {
  it('round-trips the pool, including basics only when tracked', () => {
    const pool = bigPool();
    const r = build(40);
    const { pool: after, deck: committed } = commitDeck(
      pool,
      r.deck,
      SETTINGS,
      index,
      CONFIG,
      'now',
    );
    expect(poolSize(after)).toBe(poolSize(pool) - r.deck.cards.reduce((n, c) => n + c.qty, 0));
    expect(after.entries['plains']?.qty).toBe(30);
    expect(committed.committed).toBe(true);
    expect(committed.basicsTaken).toBeUndefined();
    const back = returnDeck(after, committed, index, CONFIG, 'later');
    expect(poolSize(back)).toBe(poolSize(pool));

    // Tracked basics leave the pool and come back even if the setting flips later.
    const tracked = { ...SETTINGS, unlimitedBasics: false };
    const t = commitDeck(pool, r.deck, tracked, index, CONFIG, 'now');
    expect(t.pool.entries['plains']?.qty).toBe(30 - (r.deck.basics.W ?? 0));
    expect(t.deck.basicsTaken).toBe(true);
    const restored = returnDeck(t.pool, t.deck, index, CONFIG, 'later');
    expect(restored.entries['plains']?.qty).toBe(30);
  });

  it('makes stable ids from a seed', () => {
    expect(newDeckId('abc')).toBe(newDeckId('abc'));
    expect(newDeckId('abc')).not.toBe(newDeckId('abd'));
    expect(newDeckId('x')).toMatch(/^d[0-9a-f]{8}$/);
  });
});

describe('export', () => {
  it('groups by type with headers and basics last', () => {
    const r = build(40);
    const text = deckToDecklist(r.deck, index, CONFIG);
    expect(text.startsWith(`// ${r.deck.name}\n// 40 cards, White\n`)).toBe(true);
    expect(text).toMatch(/\/\/ Creatures \(\d+\)/);
    expect(text.trimEnd().split('\n').at(-1)).toMatch(/^\d+ Plains$/);
    const counted = text
      .split('\n')
      .filter((l) => /^\d+ /.test(l))
      .reduce((n, l) => n + Number(l.split(' ')[0]), 0);
    expect(counted).toBe(40);
  });

  it('pairs two packets of different colors and rejects the rest', () => {
    const w = build(20).deck;
    const other: Deck = { ...w, id: 'other', color: 'U', basics: { U: 8 } };
    const ok = pairPackets(w, other, index, CONFIG);
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.deck.size).toBe(40);
      expect(ok.deck.colors).toEqual(['W', 'U']);
      expect(ok.text).toContain('// 40 cards, White and Blue\n');
      expect(ok.deck.basics).toEqual({ W: w.basics.W, U: 8 });
    }
    expect(pairPackets(w, w, index, CONFIG)).toMatchObject({ ok: false });
    const sixty = build(60).deck;
    expect(pairPackets(w, sixty, index, CONFIG)).toMatchObject({ ok: false });
  });
});

describe('best fit', () => {
  it('at 60 keeps the plan with the highest picker score, naming the runners-up', () => {
    const r = build(60);
    expect(r.explanation.builder).toBe('grow');
    const pick = r.explanation.pick!;
    expect(pick.ranked![0]!.style).toBe(r.deck.archetype);
    const note = r.explanation.notes[0]!;
    expect(note).toMatch(
      /^Compared \d+ archetypes and kept .*, the best fit for this bulk list\. Next: /,
    );
    expect(note).not.toMatch(/\d+\.\d/);
    // Each runner-up built on its own scores what best fit recorded for it, and no more.
    for (const { style, score } of pick.ranked!.slice(1)) {
      const other = build(60, style).explanation.pick!.score;
      expect(Math.round(other * 1000) / 1000).toBe(score);
      expect(other).toBeLessThanOrEqual(pick.score);
    }
    expect(build(60).deck).toEqual(r.deck);
  });

  it('without learned plans (classic, 20 cards), picks the highest score among the archetypes it tried', () => {
    const build60 = (style?: string) => classic(20, style, HAND_CONFIG);
    const r = build60();
    const score = r.explanation.score;
    expect(score).toBeDefined();
    expect(score!.total).toBeGreaterThan(0);
    expect(score!.total).toBeLessThanOrEqual(100);
    const note = r.explanation.notes.find((n) => n.startsWith('Compared '));
    expect(note).toBeDefined();
    // Scores stay out of the note; rebuild each runner-up it names and compare.
    expect(note).not.toMatch(/\d+\.\d/);
    const others = note!
      .split('Next: ')[1]!
      .replace(/\.$/, '')
      .split(', ')
      .filter((label) => !label.endsWith(' more'))
      .map((label) => CONFIG.archetypes.archetypes.find((a) => a.label === label)!.id);
    expect(others.length).toBeGreaterThan(0);
    for (const id of others) {
      expect(build60(id).explanation.score!.total).toBeLessThanOrEqual(score!.total);
    }
  });

  it('with learned plans (classic, 20 cards), picks the plan the pool leans to and fills its theme toward real decks', () => {
    const r = classic(20);
    const note = r.explanation.notes.find((n) => n.startsWith('Compared '));
    expect(note).toMatch(/the plan this bulk list leans to most/);
    expect(note).not.toMatch(/\d+\.\d/);
    // Deterministic: the same pool and config give the same plan and deck.
    expect(classic(20).deck).toEqual(r.deck);
  });

  it('builds only the requested style when it is viable', () => {
    const r = build(60, 'tokens');
    expect(r.deck.archetype).toBe('tokens');
    expect(r.explanation.notes.some((n) => n.startsWith('Compared '))).toBe(false);
  });
});

describe('copy guidelines', () => {
  it('keeps legendary cards at two copies unless the pool runs out of other cards', () => {
    const legends = Array.from({ length: 6 }, (_, i) => ({
      ...PACK.cards.find((c) => c.id === 'w-creature-2-0')!,
      id: `legend-${i}`,
      name: `Legend ${i}`,
      typeLine: 'Legendary Creature — Human',
      mv: (i % 3) + 1,
    }));
    const pack = { ...PACK, cards: [...PACK.cards, ...legends], cardCount: PACK.cards.length + 6 };
    const idx = new CardIndex(pack);
    const entries = Object.fromEntries(legends.map((c) => [c.id, { cardId: c.id, qty: 4 }]));

    const cands = listCandidates({ entries, updatedAt: 't' }, idx, CONFIG, SETTINGS, 'W', 40);
    expect(cands.every((c) => c.available === 4 && c.preferred === 2)).toBe(true);

    // Six legends with four copies each: 24 copies for 23 spell slots, so the guideline bends.
    const tight = buildDeck(
      { size: 40, colors: ['W'], settings: SETTINGS, id: 't', createdAt: 't' },
      { entries, updatedAt: 't' },
      idx,
      CONFIG,
    );
    expect(tight.deck.cards.some((c) => c.qty > 2)).toBe(true);
    expect(tight.explanation.notes.join(' ')).toMatch(/more than the usual 2/);

    // With the full fixture pool beside them, no legend needs a third copy.
    const roomy = buildDeck(
      { size: 40, colors: ['W'], settings: SETTINGS, id: 't', createdAt: 't' },
      { entries: { ...bigPool().entries, ...entries }, updatedAt: 't' },
      idx,
      CONFIG,
    );
    for (const c of roomy.deck.cards.filter((c) => c.cardId.startsWith('legend-'))) {
      expect(c.qty).toBeLessThanOrEqual(2);
    }
  });
});

describe('rarity filter', () => {
  it('leaves out unchecked rarities but never basics or cards with no known rarity', () => {
    const rare = {
      ...PACK.cards.find((c) => c.id === 'w-creature-2-0')!,
      id: 'r1',
      name: 'Rare One',
      rarity: 'rare' as const,
    };
    const common = { ...rare, id: 'c1', name: 'Common One', rarity: 'common' as const };
    const unknown = { ...rare, id: 'x1', name: 'Unknown One' };
    delete (unknown as { rarity?: string }).rarity;
    const plains = PACK.cards.find((c) => c.name === 'Plains')!;
    const pack = {
      ...PACK,
      cards: [...PACK.cards, rare, common, unknown],
      cardCount: PACK.cards.length + 3,
    };
    const idx = new CardIndex(pack);
    const entries = Object.fromEntries(
      [rare, common, unknown, plains].map((c) => [c.id, { cardId: c.id, qty: 4 }]),
    );
    const tracked = { ...SETTINGS, unlimitedBasics: false, rarities: ['common' as const] };
    const ids = listCandidates({ entries, updatedAt: 't' }, idx, CONFIG, tracked, 'W', 60).map(
      (c) => c.facts.card.id,
    );
    expect(ids).toContain('c1');
    expect(ids).toContain('x1');
    expect(ids).toContain(plains.id);
    expect(ids).not.toContain('r1');
    const all = listCandidates({ entries, updatedAt: 't' }, idx, CONFIG, SETTINGS, 'W', 60);
    expect(all.map((c) => c.facts.card.id)).toContain('r1');
  });
});

describe('legendary lands', () => {
  it('play at most two copies of a legendary land while basics cover the rest', () => {
    const castle = {
      ...PACK.cards.find((c) => c.id === 'w-good-land')!,
      id: 'legend-land',
      name: 'Legendary Meadow',
      typeLine: 'Legendary Land',
    };
    const pack = { ...PACK, cards: [...PACK.cards, castle], cardCount: PACK.cards.length + 1 };
    const pool = bigPool();
    pool.entries['legend-land'] = { cardId: 'legend-land', qty: 4 };
    const r = buildDeck(
      { size: 60, colors: ['W'], settings: SETTINGS, id: 't', createdAt: 't' },
      pool,
      new CardIndex(pack),
      CONFIG,
    );
    const land = r.deck.cards.find((c) => c.cardId === 'legend-land');
    expect(land?.qty).toBe(2);
  });
});
