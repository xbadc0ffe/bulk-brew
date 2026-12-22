// The wants reader on shapes it once misread: expectations written from each card's printed
// text (the guideline is docs/guides/wants.md), never from the reader's output.
import { describe, expect, it } from 'vitest';
import cardNeeds from '../../../config/card-needs.json';
import labeller from '../../../config/labeller.json';
import type { CardNeedsConfig } from '../src/card-needs.ts';
import { cardEffects } from '../src/labeller/effects.ts';
import { compileGrammar, type LabellerConfig } from '../src/labeller/grammar.ts';
import { cardWants, type CardWant } from '../src/labeller/wants.ts';
import type { CardRecord } from '../src/types.ts';
import { WANTS_PASS_CARDS } from './wants-pass-cards.ts';

const GRAMMAR = compileGrammar(
  labeller as unknown as LabellerConfig,
  cardNeeds as unknown as CardNeedsConfig,
);

function card(name: string): CardRecord {
  const c = WANTS_PASS_CARDS[name];
  if (!c) throw new Error(`no fixture record for ${name}`);
  return c;
}

function wantsOf(name: string): CardWant[] {
  const c = card(name);
  return cardWants(c, cardEffects(c, GRAMMAR), GRAMMAR);
}

const subtypes = (w: CardWant) =>
  [...(w.object?.limits ?? []), ...(w.object?.alts ?? []).flatMap((a) => a.limits)]
    .filter((l) => l.startsWith('subtype:'))
    .map((l) => l.slice(8));

describe('wants pass', () => {
  it('reads a harm to the player a kind hits as the kind of yours hitting an opponent', () => {
    // "Whenever a Goblin deals combat damage to a player, that player discards a card."
    const [w] = wantsOf('Cabal Slaver').filter((x) => x.event === 'damage');
    expect(w).toMatchObject({ from: 'trigger', who: 'you', strength: 'needs' });
    expect(w!.object?.whose).toBe('yours');
    expect(subtypes(w!)).toEqual(['Goblin']);
    expect(w!.opponents).toBeUndefined();
  });

  it('holds "self" per alternative: another of a kind, or a type the card is not', () => {
    // A Merfolk itself, but it asks for another Merfolk or an Island.
    const [w] = wantsOf("Kumena's Speaker").filter((x) => x.from === 'condition');
    expect(w).toMatchObject({ state: 'control', strength: 'needs' });
    expect(w!.self).toBeUndefined();
    expect(subtypes(w!).sort()).toEqual(['Island', 'Merfolk']);
    // "Other Ninja and Rogue creatures": "other" heads both kinds, and the Rat Ninja is not one.
    const [lord] = wantsOf('Silver-Fur Master').filter((x) => x.threshold === 'each');
    expect(lord!.object?.limits).toContain('another');
    expect(lord!.object?.alts?.flatMap((a) => a.limits)).not.toContain('another');
    expect(lord!.self).toBeUndefined();
  });

  it('reads "cast this spell only if" as a condition the card needs', () => {
    // "Cast this spell only if you control two or more Vampires."
    const conds = wantsOf('Feast of Blood').filter((x) => x.from === 'condition');
    expect(conds).toHaveLength(1);
    expect(conds[0]).toMatchObject({ state: 'control', strength: 'needs', threshold: 2 });
    expect(subtypes(conds[0]!)).toEqual(['Vampire']);
  });

  it('reads a legendary sorcery as needing a legendary creature or planeswalker of yours', () => {
    const conds = wantsOf("Jaya's Immolating Inferno").filter((x) => x.from === 'condition');
    expect(conds).toHaveLength(1);
    expect(conds[0]).toMatchObject({ state: 'control', who: 'you', strength: 'needs' });
    expect(conds[0]!.object?.limits).toContain('supertype:legendary');
  });

  it('gives mana spent only on a kind "another" only where the card could be one', () => {
    // A land is no Eldrazi spell, so the sources it wants need not be other than itself.
    const spend = wantsOf('Eldrazi Temple').filter((x) => x.from === 'effect' && x.state);
    expect(spend.length).toBeGreaterThan(0);
    for (const w of spend) expect(w.object?.limits ?? []).not.toContain('another');
  });

  it("marks the enchanted creature dying as the Aura's own event", () => {
    // "When enchanted creature dies, create a 3/3 green Elephant creature token."
    const [w] = wantsOf('Elephant Guide').filter((x) => x.event === 'dies');
    expect(w).toMatchObject({ from: 'trigger', who: 'you', self: true });
  });

  it('lists a repeatable maker of the counted kind among its makers', () => {
    // "{3}, {T}: Create X 1/1 white Human Soldier creature tokens, where X is the number of
    // Humans you control": the enter trigger makes the first Human, and each use makes more.
    const [w] = wantsOf('Horn of Gondor').filter((x) => x.threshold === 'each');
    expect(w).toMatchObject({ state: 'control', self: true, madeBy: [0, 1] });
  });

  it('reads no want from a count that raises a cost', () => {
    // "This ability costs {1} more to activate for each card in your hand."
    expect(wantsOf("Loreseeker's Stone").filter((x) => x.state === 'hand')).toEqual([]);
  });

  it('does not count what the card makes from the graveyard toward a want it has in play', () => {
    // Exiling it from the graveyard finds a Desert, but then the card is not there to have flash.
    const [w] = wantsOf('Colossal Rattlewurm').filter((x) => x.from === 'condition');
    expect(w).toMatchObject({ state: 'control', who: 'you' });
    expect(subtypes(w!)).toEqual(['Desert']);
    expect(w!.self).toBeUndefined();
  });
});
