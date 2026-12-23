// Misreads the fresh card checks of the consumers found, each fixed by a rule shared by every
// card of its shape (docs/guides/labels.md), on real cards (fresh-checks-cards.ts).
import { describe, expect, it } from 'vitest';
import cardNeeds from '../../../config/card-needs.json';
import labeller from '../../../config/labeller.json';
import labelsConfig from '../../../config/labels.json';
import type { CardNeedsConfig } from '../src/card-needs.ts';
import { cardEffects, fullyRead } from '../src/labeller/effects.ts';
import { compileGrammar, type LabellerConfig } from '../src/labeller/grammar.ts';
import {
  cardLabels,
  compileLabels,
  type CardLabel,
  type LabelsConfig,
} from '../src/labeller/labels.ts';
import { readWants } from '../src/labeller/wants.ts';
import { CardIndex } from '../src/pack.ts';
import { encodeReadings, placedWants, READING_FORM } from '../src/reading.ts';
import { cardHasRole } from '../src/roles.ts';
import { cardHasEffect, cardStrength } from '../src/strength.ts';
import { CONFIG } from './config.test.ts';
import { FRESH_CARD } from './fresh-checks-cards.ts';

const GRAMMAR = compileGrammar(
  labeller as unknown as LabellerConfig,
  cardNeeds as unknown as CardNeedsConfig,
);
const RULES = compileLabels(
  labelsConfig as unknown as LabelsConfig,
  labeller as unknown as LabellerConfig,
);

function labelsOf(name: string, label?: string): CardLabel[] {
  const c = FRESH_CARD[name];
  if (!c) throw new Error(`no fixture card ${name}`);
  return cardLabels(cardEffects(c, GRAMMAR), RULES, c).filter((l) => !label || l.label === label);
}

describe('answers', () => {
  it('reads damage prevented from a target named only in an amount as tempo', () => {
    expect(labelsOf('Dazzling Reflection', 'tempo')[0]).toMatchObject({
      kind: 'prevent',
      side: 'opponents',
      object: ['creature'],
    });
  });

  it('gives no steal for control an opponent gains', () => {
    const steals = labelsOf('Captivating Glance', 'steal');
    expect(steals).toHaveLength(1);
    expect(steals[0]?.condition).toBe('if you win');
  });

  it('reads an exchange of control as its own kind of steal', () => {
    expect(labelsOf('Switcheroo', 'steal')).toMatchObject([
      { kind: 'exchange', side: 'opponents' },
    ]);
  });

  it('gives no steal for an exchange you gain nothing from or may not pick', () => {
    // "Two target creatures you don't control": neither comes to you.
    expect(labelsOf('Visions of Duplicity', 'steal')).toEqual([]);
    // "Its controller chooses ... those permanents": an opponent may pick both.
    expect(labelsOf('Confusion in the Ranks', 'steal')).toEqual([]);
  });

  it('lets Equipment attached to the target ride with its removal', () => {
    expect(labelsOf('Blastfire Bolt', 'sweeper')).toEqual([]);
    expect(labelsOf('Blastfire Bolt', 'removal')[0]?.kind).toBe('burn');
  });

  it('reads a toughness loss that leaves the creature alive as a pump', () => {
    expect(labelsOf('Blood Lust', 'removal')).toEqual([]);
    expect(labelsOf('Blood Lust', 'pump').map((l) => l.stats)).toEqual(['+4/-4', '+4/-X']);
  });

  it('reads counters put on whatever a trigger names as on all of them', () => {
    expect(labelsOf('Temporal Distortion', 'lockdown')).toEqual([]);
    expect(labelsOf('Temporal Distortion', 'stax')[0]).toMatchObject({
      kind: 'freeze',
      scope: 'all',
      side: 'both',
    });
  });

  it('reads a return of your own permanent on a branch as a blink of yours', () => {
    expect(labelsOf('Unyielding Gatekeeper', 'removal')[0]?.side).toBe('opponents');
    expect(labelsOf('Unyielding Gatekeeper', 'blink')[0]).toMatchObject({ side: 'yours' });
    expect(labelsOf('Unyielding Gatekeeper', 'blink')[0]?.condition).toBeUndefined();
    expect(labelsOf('Unyielding Gatekeeper', 'token-maker')[0]?.side).toBe('opponents');
    expect(labelsOf('Parting Gust', 'blink')[0]).toMatchObject({
      side: 'yours',
      choice: "if the gift wasn't promised",
    });
  });
});

describe('cards', () => {
  it('counts the half of a pile split you keep', () => {
    expect(labelsOf('Fact or Fiction', 'card-advantage')[0]?.cards).toEqual({
      gained: 3,
      spent: 0,
    });
    expect(labelsOf('Steam Augury', 'card-advantage')[0]?.cards).toEqual({ gained: 2, spent: 0 });
    expect(labelsOf('Split the Spoils', 'card-advantage')[0]).toMatchObject({
      kind: 'regrowth',
      cards: { gained: 2, spent: 0 },
    });
    expect(labelsOf('Truth or Tale', 'card-flow')[0]?.cards).toEqual({ gained: 1, spent: 0 });
  });

  it('counts an enter draw given to every Sliver once', () => {
    expect(labelsOf('Dormant Sliver', 'card-advantage')).toEqual([]);
    expect(labelsOf('Dormant Sliver', 'card-flow')[0]?.cards).toEqual({ gained: 1, spent: 0 });
  });

  it('leaves a sure return unconditional beside its backup draw', () => {
    const l = labelsOf('Roots of Wisdom', 'card-advantage')[0];
    expect(l?.kind).toBe('regrowth');
    expect(l?.condition).toBeUndefined();
  });

  it("reads a draw on the card's own mutating as once", () => {
    expect(labelsOf('Dreamtail Heron', 'card-flow')[0]?.repeatable).toBe(false);
  });

  it('spends no card on a discard you may leave after a draw, but does on an optional loot', () => {
    expect(labelsOf('Serum-Core Chimera', 'card-advantage')).toMatchObject([
      { repeatable: true, cards: { gained: 1, spent: 0 } },
    ]);
    // "You may draw a card, then discard a card": the "may" is the whole loot's.
    expect(labelsOf('Visitor from Planet Q', 'card-advantage')).toEqual([]);
    expect(labelsOf('Visitor from Planet Q', 'card-flow')[0]?.cards).toEqual({
      gained: 1,
      spent: 1,
    });
  });
});

describe('the consumers on these readings', () => {
  const cards = Object.values(FRESH_CARD);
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
  const read = new Map(cards.map((c, i) => [c.name, { ...c, ...enc.cards[i]! }]));
  new CardIndex({
    schema: 2,
    version: '2026-12-22',
    builtAt: '2026-12-22T00:00:00Z',
    cardCount: read.size,
    cards: [...read.values()],
    reading: { form: READING_FORM, grammar: '10', labels: '8', wants: '5' },
    labelTable: enc.labelTable,
    wantTable: enc.wantTable,
  });
  const card = (name: string) => read.get(name)!;
  const removalRole = CONFIG.roles.roles.find((r) => r.id === 'removal')!;
  const effect = (label: string) => CONFIG.cardStrength.effects.find((e) => e.label === label)!;
  const parts = (name: string) =>
    cardStrength(card(name), CONFIG.cardStrength).parts.map((p) => p.label);

  it('keeps a targeted answer removal beside a sweeper in another ability', () => {
    // Chandra Nalaar's -X burns one creature; only her -8 hits them all.
    for (const name of ['Chandra Nalaar', 'Savage Alliance']) {
      expect(cardHasRole(card(name), removalRole), name).toBe(true);
      expect(parts(name), name).toEqual(expect.arrayContaining(['removal', 'sweeper']));
    }
  });

  it('gives the role to a targeted answer that can sweep, and the score one effect for it', () => {
    // Overload turns the one ability's "target" into "each": the card answers one creature or all.
    expect(cardHasRole(card('Mizzium Mortars'), removalRole)).toBe(true);
    expect(parts('Mizzium Mortars')).toContain('sweeper');
    expect(parts('Mizzium Mortars')).not.toContain('removal');
  });

  it('counts an exchange of control you choose as removal', () => {
    expect(cardHasRole(card('Switcheroo'), removalRole)).toBe(true);
    expect(cardHasEffect(card('Switcheroo'), effect('removal'))).toBe(true);
    expect(cardHasRole(card('Visions of Duplicity'), removalRole)).toBe(false);
  });

  it('marks a shrink that comes again as a drawback, and not one paid as the body enters', () => {
    const drawback = effect('drawback');
    // "At the beginning of your upkeep, put a -1/-1 counter on this creature."
    expect(cardHasEffect(card('Wicker Warcrawler'), drawback)).toBe(true);
    // "When this creature enters, put two -1/-1 counters on target creature you control."
    expect(cardHasEffect(card('Plague Belcher'), drawback)).toBe(false);
  });

  it("marks a gift to an opponent as a drawback, unless it is the card's own exile handed back", () => {
    const drawback = effect('drawback');
    expect(cardHasEffect(card('Phantasmal Sphere'), drawback)).toBe(true);
    expect(cardHasEffect(card('Skyclave Apparition'), drawback)).toBe(false);
  });
});

describe('mana and bodies', () => {
  it("reads a Heartwood token's mana as ramp", () => {
    expect(labelsOf('Heartwood Crafter // Soul Tether', 'ramp').some((l) => l.face === 1)).toBe(
      true,
    );
  });

  it('gives no ramp for mana stored in counters bought with more mana', () => {
    expect(labelsOf('Iceberg', 'ramp')).toEqual([]);
  });

  it('reads haste the turn the card enters as one turn', () => {
    const haste = labelsOf('Keldon Strike Team', 'pump')[0];
    expect(haste).toMatchObject({ repeatable: false, duration: 'end-of-turn' });
    expect(haste?.condition).toBeUndefined();
  });

  it('reads counters a card returns with as once', () => {
    expect(labelsOf('Phoenix Chick', 'counters')[0]?.repeatable).toBe(false);
    expect(labelsOf('Phoenix Chick', 'recursion')[0]?.repeatable).toBe(true);
  });
});
