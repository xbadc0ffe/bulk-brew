// The card score on the reading (card-score.ts, config/card-score.json): its
// config check, that its named parts add up and repeat, and the rules that
// shape it, on real cards read by the labeller as the pack carries them. No
// builder reads the score, so it stays out of the config version.
import { describe, expect, it } from 'vitest';
import cardNeeds from '../../../config/card-needs.json';
import labeller from '../../../config/labeller.json';
import labelsConfig from '../../../config/labels.json';
import {
  cardScore,
  checkCardScore,
  labelValue,
  peerStrengths,
  scoreChoosesWithinSlot,
  scoreView,
  scoreWith,
  type CardScoreConfig,
} from '../src/card-score.ts';
import type { CardNeedsConfig } from '../src/card-needs.ts';
import { configVersion, validateConfig } from '../src/config.ts';
import { cardEffects, fullyRead } from '../src/labeller/effects.ts';
import { compileGrammar, type LabellerConfig } from '../src/labeller/grammar.ts';
import { cardLabels, compileLabels, type LabelsConfig } from '../src/labeller/labels.ts';
import { effectStructure, type EffectAbilityStructure } from '../src/labeller/structure.ts';
import { readWants } from '../src/labeller/wants.ts';
import { CardIndex } from '../src/pack.ts';
import { cardLabelsOf, encodeReadings, placedWants, READING_FORM } from '../src/reading.ts';
import type { CardRecord, DataPack } from '../src/types.ts';
import { CONFIG } from './config.test.ts';
import { LABEL_CARD } from './label-cards.ts';
import { SCORE_CARD } from './score-cards.ts';

const NEEDS = cardNeeds as unknown as CardNeedsConfig;
const LABELLER = labeller as unknown as LabellerConfig;
const GRAMMAR = compileGrammar(LABELLER, NEEDS);
const RULES = compileLabels(labelsConfig as unknown as LabelsConfig, LABELLER);
const SCORE = CONFIG.cardScore!;

/** The fixture cards read by the labeller, in a pack whose index ties them to their reading. */
function readCards(...names: string[]): CardRecord[] {
  const cards = names.map((n) => LABEL_CARD[n] ?? SCORE_CARD[n]!);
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
    reading: { form: READING_FORM, grammar: '4', labels: '1', wants: '1' },
    labelTable: enc.labelTable,
    wantTable: enc.wantTable,
  };
  new CardIndex(pack);
  return out;
}

const score = (c: CardRecord) => cardScore(c, SCORE, CONFIG);
const part = (c: CardRecord, name: string) =>
  score(c).parts.find((p) => p.name === name)?.value ?? 0;

describe('card score config', () => {
  it('passes its check and the config check', () => {
    expect(checkCardScore(SCORE)).toEqual([]);
    expect(validateConfig(CONFIG)).toEqual([]);
  });

  it('names a missing reason, a broken pattern, and a missing modifier', () => {
    const broken = JSON.parse(JSON.stringify(SCORE)) as CardScoreConfig;
    broken.body.why = '';
    broken.limits[0]!.pattern = '(';
    delete (broken.modifiers as Partial<CardScoreConfig['modifiers']>).instant;
    const problems = checkCardScore(broken);
    expect(problems).toContain('body: give a why');
    expect(problems).toContain('limits[0].pattern: not a regular expression');
    expect(problems).toContain('modifiers.instant: missing');
    expect(validateConfig({ ...CONFIG, cardScore: broken })).toContain(
      'cardScore: body: give a why',
    );
  });

  it('names a bad X, view, choice, or unread allowance', () => {
    const broken = JSON.parse(JSON.stringify(SCORE)) as CardScoreConfig;
    delete (broken.x as Partial<CardScoreConfig['x']>).mana;
    broken.views.bodyCap = 0;
    broken.choices.pattern = '(';
    delete (broken.unread.values.creature as Partial<Record<string, number>>).rare;
    const problems = checkCardScore(broken);
    expect(problems).toContain('x.mana: must be a number');
    expect(problems).toContain('views.bodyCap: must be above 0');
    expect(problems).toContain('choices.pattern: not a regular expression');
    expect(problems).toContain('unread.values.creature.rare: must be a number');
  });

  it('ships with the builder switch off, and stays out of the config version while it is', () => {
    expect(SCORE.builder.withinSlot).toBe(false);
    expect(scoreChoosesWithinSlot(SCORE, true)).toBe(false);
    const { cardScore: _score, ...bare } = CONFIG;
    expect(configVersion(bare)).toBe(configVersion(CONFIG));
    // On, builds read it: a deck records that it did.
    const on = { ...SCORE, builder: { ...SCORE.builder, withinSlot: true } };
    expect(configVersion({ ...CONFIG, cardScore: on })).not.toBe(configVersion(CONFIG));
    expect(scoreChoosesWithinSlot(on, true)).toBe(true);
    // A pack without the labeller's reading leaves the builder on strength.
    expect(scoreChoosesWithinSlot(on, false)).toBe(false);
    expect(scoreChoosesWithinSlot(undefined, true)).toBe(false);
  });
});

describe('card score', () => {
  const cards = readCards(
    'Lightning Bolt',
    'Disfigure',
    'Journey to Nowhere',
    'Pacifism',
    'Village Rites',
    'Red Elemental Blast',
    'Angel of Invention',
    'Akroan Horse',
    'Bojuka Bog',
    'Mulldrifter',
    'Soul Warden',
    'Murder',
  );
  const card = (name: string) => cards.find((c) => c.name === name)!;

  it('adds up its named parts, the same every time', () => {
    for (const c of cards) {
      const s = score(c);
      const sum = s.parts.reduce((t, p) => t + p.value, 0);
      expect(Math.abs(sum - s.score)).toBeLessThan(0.01 * (s.parts.length + 1));
      expect(score(c)).toEqual(s);
    }
  });

  it('does not score lands', () => {
    expect(score(card('Bojuka Bog'))).toEqual({ score: 0, role: 0, parts: [] });
  });

  it('values damage by the share of creatures it kills', () => {
    // Both one-mana instants: 3 damage kills more creatures than -2/-2.
    const bolt = part(card('Lightning Bolt'), 'removal (burn)');
    const disfigure = part(card('Disfigure'), 'removal (shrink)');
    const share = SCORE.killShare.byAmount;
    expect(bolt / disfigure).toBeCloseTo(share[3]! / share[2]!, 1);
    expect(score(card('Lightning Bolt')).score).toBeGreaterThan(score(card('Disfigure')).score);
  });

  it('counts damage to any target once: the face damage as a small extra', () => {
    const bolt = card('Lightning Bolt');
    expect(part(bolt, 'player damage (damage)')).toBeGreaterThan(0);
    expect(part(bolt, 'player damage (damage)')).toBeLessThan(
      part(bolt, 'removal (burn)') * SCORE.modifiers.anyTarget.value,
    );
  });

  it('ranks a lasting exile above a stop on attacking and blocking', () => {
    expect(score(card('Journey to Nowhere')).score).toBeGreaterThan(score(card('Pacifism')).score);
  });

  it("charges a spell's additional cost", () => {
    expect(part(card('Village Rites'), 'additional cost')).toBe(
      SCORE.spellCosts.values['sacrifice'],
    );
  });

  it('counts the best mode of a choice whole and the others at the modes share', () => {
    const c = card('Red Elemental Blast');
    const abilities = effectStructure(c, CONFIG).abilities;
    const labels = cardLabelsOf(c);
    const flat = abilities.map(({ parent: _p, ...a }) => a as EffectAbilityStructure);
    const modal = scoreWith(c, labels, SCORE, abilities).score;
    const summed = scoreWith(c, labels, SCORE, flat).score;
    const modes = labels.map((l) => labelValue(c, l, SCORE, abilities[l.ability]));
    const lesser = Math.min(...modes);
    expect(modal).toBeCloseTo(summed - (1 - SCORE.modes.value) * lesser, 1);
  });

  it('values a repeatable trigger by its event', () => {
    const c = card('Soul Warden');
    const l = cardLabelsOf(c).find((x) => x.repeatable)!;
    const ab = effectStructure(c, CONFIG).abilities[l.ability]!;
    const at = (event: string) =>
      labelValue(c, l, SCORE, { ...ab, trigger: { ...ab.trigger!, normalized: event } });
    const factor = (event: string) =>
      SCORE.triggers.find((r) => new RegExp(r.pattern, 'i').test(event))!.factor;
    expect(at('the beginning of your upkeep') / at('~ becomes blocked')).toBeCloseTo(
      factor('the beginning of your upkeep') / factor('~ becomes blocked'),
      5,
    );
    expect(at('something no rule names') / at('the beginning of your upkeep')).toBeCloseTo(
      SCORE.modifiers.repeatTriggered.value / factor('the beginning of your upkeep'),
      5,
    );
  });

  it("reads a creature's body and keywords, its own lifelink once, and defender as a loss", () => {
    const angel = card('Angel of Invention');
    const names = score(angel).parts.map((p) => p.name);
    expect(names).toContain('body 2/1');
    expect(names).toContain('keywords (flying, lifelink, vigilance)');
    expect(names.some((n) => n.startsWith('lifegain'))).toBe(false);
    expect(part(card('Akroan Horse'), 'keywords (defender)')).toBeLessThan(0);
  });

  it('pays for mana value, more for a creature', () => {
    expect(part(card('Murder'), 'mana value 3')).toBeCloseTo(-3 * SCORE.manaValue.noncreature);
    expect(part(card('Mulldrifter'), 'mana value 5')).toBeCloseTo(-5 * SCORE.manaValue.creature);
  });
});

describe('card score rules', () => {
  const cards = readCards(
    'Ovinomancer',
    'Blaze',
    'Stroke of Genius',
    'Spell Burst',
    'Kindred Charge',
    "Razaketh's Rite",
    'Glint-Sleeve Artisan',
    'Assassin Initiate',
    'Nothic',
    'Bonecache Overseer',
    'Thorntooth Witch',
    'Kessig Naturalist // Lord of the Ulvenwald',
    'Hankyu',
    'Sizzling Barrage',
    'Discovery // Dispersal',
    'Fire Imp',
    'Murder',
  );
  const card = (name: string) => cards.find((c) => c.name === name)!;
  const names = (c: CardRecord) => score(c).parts.map((p) => p.name);
  const labelOf = (c: CardRecord, label: string) => cardLabelsOf(c).find((l) => l.label === label)!;
  const valueWith = (c: CardRecord, label: string, cfg: CardScoreConfig) => {
    const l = labelOf(c, label);
    return labelValue(c, l, cfg, effectStructure(c, CONFIG).abilities[l.ability]);
  };
  const modifier = (k: keyof CardScoreConfig['modifiers'], value: number): CardScoreConfig => ({
    ...SCORE,
    modifiers: { ...SCORE.modifiers, [k]: { value, why: 'test' } },
  });

  it('counts an ability whose cost returns the card itself once, whatever the reading says', () => {
    const c = card('Ovinomancer');
    const l = labelOf(c, 'removal');
    expect(l.repeatable).toBe(true);
    const ab = effectStructure(c, CONFIG).abilities[l.ability];
    const once = labelValue(c, { ...l, repeatable: false }, SCORE, ab);
    expect(labelValue(c, l, SCORE, ab)).toBeCloseTo(once, 5);
    expect(labelValue(c, { ...l, cost: ['tap'] }, SCORE, ab)).toBeGreaterThan(once);
  });

  it('reads X as the X a deck usually pays, and charges it', () => {
    const blaze = card('Blaze');
    const x = Math.max(1, Math.floor(SCORE.x.mana - blaze.mv));
    expect(names(blaze)).toContain(`mana value 1 plus X ${x}`);
    expect(part(blaze, 'X (cast small or big)')).toBe(SCORE.x.flex);
    // Draws X cards: the X paid, not the reading's stand-in count.
    const stroke = card('Stroke of Genius');
    const rich = { ...SCORE, x: { ...SCORE.x, mana: 9 } };
    expect(valueWith(stroke, 'card-advantage', rich)).toBeCloseTo(
      (valueWith(stroke, 'card-advantage', SCORE) * Math.min(9 - 3, 4)) / (SCORE.x.mana - 3),
      5,
    );
  });

  it('charges an X that only sets a threshold up to the threshold, and drops its limit', () => {
    const burst = card('Spell Burst');
    expect(labelOf(burst, 'counterspell').limits).toContain('mv=X');
    const x = Math.min(SCORE.x.threshold, Math.floor(SCORE.x.mana - burst.mv));
    expect(names(burst)).toContain(`mana value 1 plus X ${x}`);
    const narrow = SCORE.limits.find((r) => new RegExp(r.pattern).test('mv=3'))!;
    const loose = {
      ...SCORE,
      limits: SCORE.limits.map((r) => (r === narrow ? { ...r, factor: 1 } : r)),
    };
    expect(valueWith(burst, 'counterspell', loose)).toBeCloseTo(
      valueWith(burst, 'counterspell', SCORE),
      5,
    );
  });

  it('counts one effect read as two labels once: a token copy, a search and a tutor', () => {
    const charge = names(card('Kindred Charge'));
    expect(charge.includes('token maker (copy)') !== charge.includes('copy (token)')).toBe(true);
    const rite = names(card("Razaketh's Rite"));
    expect(rite.includes('card advantage (search)') !== rite.includes('tutor (hand)')).toBe(true);
  });

  it('counts the best of the alternatives a choice offers', () => {
    const artisan = names(card('Glint-Sleeve Artisan'));
    expect(artisan.includes('token maker (creature)') !== artisan.includes('counters')).toBe(true);
    // "Your choice of flying, deathtouch, or lifelink": one grant.
    const grants = names(card('Assassin Initiate')).filter((n) =>
      /^(lifegain|pump \(keyword\)|evasion grant)/.test(n),
    );
    expect(grants).toHaveLength(1);
  });

  it('weighs each row of a die by the share of the die it covers', () => {
    const c = card('Nothic');
    const abilities = effectStructure(c, CONFIG).abilities;
    const row = cardLabelsOf(c).find((l) => l.label === 'card-flow')!;
    expect(part(c, 'card flow (draw)')).toBeCloseTo(
      (labelValue(c, row, SCORE, abilities[row.ability]) * 9) / 20,
      1,
    );
  });

  it("counts an activation condition once, on the label and in the reading's wants", () => {
    const c = card('Bonecache Overseer');
    // "Activate only if ...": the label carries it, as the wants do.
    expect(labelOf(c, 'card-advantage').condition).toBe(true);
    const cond = SCORE.modifiers.condition.value;
    expect(
      valueWith(c, 'card-advantage', SCORE) /
        valueWith(c, 'card-advantage', modifier('condition', 1)),
    ).toBeCloseTo(cond, 5);
  });

  it('narrows a trigger by what it watches for', () => {
    const c = card('Thorntooth Witch');
    const rule = SCORE.limits.find((r) => new RegExp(r.pattern).test('subtype:Treefolk'))!;
    const loose = {
      ...SCORE,
      limits: SCORE.limits.map((r) => (r === rule ? { ...r, factor: 1 } : r)),
    };
    expect(valueWith(c, 'removal', SCORE) / valueWith(c, 'removal', loose)).toBeCloseTo(
      rule.factor,
      5,
    );
  });

  it("reads mana a trigger adds as a burst, and a back face's repeat once", () => {
    const c = card('Kessig Naturalist // Lord of the Ulvenwald');
    const attack = SCORE.triggers.find((r) => new RegExp(r.pattern, 'i').test('~ attacks'))!;
    // The reading itself calls it a ritual now: the same worth, once for the two faces.
    expect(part(c, 'ritual')).toBeCloseTo(SCORE.labels['ritual']!.value * attack.factor, 2);
    expect(part(c, 'ramp (mana)')).toBe(0);
  });

  it('needs a creature to carry what an Equipment gives', () => {
    const c = card('Hankyu');
    const bare = {
      ...modifier('equipment', 1),
      modifiers: {
        ...modifier('equipment', 1).modifiers,
        needsCreature: { value: 1, why: 'test' },
      },
    };
    expect(valueWith(c, 'removal', SCORE) / valueWith(c, 'removal', bare)).toBeCloseTo(
      SCORE.modifiers.equipment.value * SCORE.modifiers.needsCreature.value,
      5,
    );
  });

  it('allows unread text what a read ability of its kind and rarity is worth', () => {
    const c = card('Sizzling Barrage');
    expect(cardLabelsOf(c)).toHaveLength(0);
    expect(part(c, 'text the labeller did not read')).toBeCloseTo(
      SCORE.unread.share * SCORE.unread.values.noncreature.common,
      2,
    );
  });

  it('charges a split card the mana of the half it casts', () => {
    const c = card('Discovery // Dispersal');
    expect(c.mv).toBe(7);
    expect(names(c).some((n) => n === 'mana value 2' || n === 'mana value 4')).toBe(true);
  });

  it("gives a role view where the body tapers and a creature pays a spell's rate", () => {
    const imp = score(card('Fire Imp'));
    const of = (kind: string) =>
      imp.parts.filter((p) => p.kind === kind).reduce((t, p) => t + p.value, 0);
    const body = of('body');
    const cap = SCORE.views.bodyCap;
    const mana = card('Fire Imp').mv;
    const expected =
      of('effect') +
      of('cost') +
      (SCORE.manaValue.creature - SCORE.views.creatureMana) * mana +
      cap * (1 - Math.exp(-body / cap));
    expect(imp.role).toBeCloseTo(expected, 1);
    expect(imp.role).toBeLessThan(imp.score);
    // A spell's two views are one.
    const murder = score(card('Murder'));
    expect(murder.role).toBe(murder.score);
    expect(scoreView(imp, 'role')).toBe(imp.role);
    expect(scoreView(imp, 'body')).toBe(imp.score);
  });
});

describe('peer strengths', () => {
  const cards = readCards('Lightning Bolt', 'Disfigure', 'Murder', 'Fire Imp', 'Mulldrifter');
  const strength = [5, 4, 3, 6, 7];
  // Spells and creatures apart; removal ranked in the role view, every slot in the body view.
  const peers = cards.map((card, i) => {
    const kind = card.types.includes('creature') ? 'creature' : 'spell';
    const removal = card.name !== 'Mulldrifter';
    return {
      id: card.id,
      card,
      strength: strength[i]!,
      groups: [
        { key: `slot:${kind}`, view: 'body' as const },
        ...(removal ? [{ key: `removal:${kind}`, view: 'role' as const }] : []),
      ],
    };
  });
  const ranked = peerStrengths(peers, SCORE, CONFIG);

  it("keeps each group's strengths and hands them out in the score's order", () => {
    for (const [key, view] of [
      ['slot:spell', 'body'],
      ['slot:creature', 'body'],
      ['removal:spell', 'role'],
      ['removal:creature', 'role'],
    ] as const) {
      const g = peers.filter((p) => p.groups.some((x) => x.key === key));
      const got = ranked.get(key)!;
      expect(g.map((p) => got.get(p.id)!).sort()).toEqual(g.map((p) => p.strength).sort());
      const byScore = [...g].sort(
        (a, b) => scoreView(score(b.card), view) - scoreView(score(a.card), view),
      );
      const values = byScore.map((p) => got.get(p.id)!);
      expect(values).toEqual([...values].sort((a, b) => b - a));
    }
    // Fire Imp alone among removal creatures keeps its own strength; among creatures it ranks.
    const imp = cards.find((c) => c.name === 'Fire Imp')!;
    expect(ranked.get('removal:creature')!.get(imp.id)).toBe(6);
  });
});
