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

const NEEDS = cardNeeds as unknown as CardNeedsConfig;
const LABELLER = labeller as unknown as LabellerConfig;
const GRAMMAR = compileGrammar(LABELLER, NEEDS);
const RULES = compileLabels(labelsConfig as unknown as LabelsConfig, LABELLER);
const SCORE = CONFIG.cardScore!;

/** The fixture cards read by the labeller, in a pack whose index ties them to their reading. */
function readCards(...names: string[]): CardRecord[] {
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

  it('stays out of the config version, since no builder reads it', () => {
    const { cardScore: _score, ...bare } = CONFIG;
    expect(configVersion(bare)).toBe(configVersion(CONFIG));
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
    expect(score(card('Bojuka Bog'))).toEqual({ score: 0, parts: [] });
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
