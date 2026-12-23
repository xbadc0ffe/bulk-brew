// Theme jobs over the labeller's reading (theme-rules.ts `labels`): the label
// rules' form and checks, matching a read card by them, the fallback to the
// tag and text rules for a pack without the reading and for a card not read
// whole, each form's own exclude rules, and the clause fields the theme rules
// added (costs, token types, X amounts, the ability's wants, at-most wants).
import { describe, expect, it } from 'vitest';
import { typalTypes } from '../src/card-needs.ts';
import { checkLabelMatcher, type LabelClause } from '../src/config.ts';
import { CardIndex } from '../src/pack.ts';
import { READING_FORM } from '../src/reading.ts';
import { labelClauseMatches } from '../src/roles.ts';
import {
  checkThemeRules,
  compileThemeRules,
  matchCard,
  sideRules,
  type ThemeStyleRules,
} from '../src/theme-rules.ts';
import type { CardRecord, PackLabel, PackWant } from '../src/types.ts';
import { CONFIG } from './config.test.ts';

let n = 0;
/** A made-up green creature; tests give it the text, tags, and reading they read. */
function card(partial: Partial<CardRecord> & Pick<CardRecord, 'name'>): CardRecord {
  n++;
  return {
    id: `00000000-0000-4000-9100-${String(n).padStart(12, '0')}`,
    layout: 'normal',
    mv: 2,
    typeLine: 'Creature',
    text: '',
    colors: ['G'],
    identity: ['G'],
    keywords: [],
    types: ['creature'],
    tags: [],
    img: 'x',
    power: '2',
    toughness: '2',
    ...partial,
  };
}

/**
 * The card read as having these labels and wants (each its own entry, all of
 * ability 0), in a labelled pack of its own; `unread` 1 marks its effects not
 * read whole, 2 its wants.
 */
function read(c: CardRecord, labels: PackLabel[], wants: PackWant[] = [], unread = 0): CardRecord {
  const out: CardRecord = {
    ...c,
    L: labels.map((_, i) => i),
    W: wants.map((_, i) => i),
    ...(unread ? { unread } : {}),
  };
  new CardIndex({
    schema: 2,
    version: 'test',
    builtAt: 'test',
    cardCount: 1,
    cards: [out],
    reading: { form: READING_FORM, grammar: 'g', labels: 'l', wants: 'w' },
    labelTable: labels,
    wantTable: wants,
  });
  return out;
}

const STYLE: ThemeStyleRules = {
  resource: 'tokens',
  setup: [{ job: 'old engine', weight: 2, anyTags: ['token-engine'], repeatable: true }],
  payoff: [{ job: 'old anthem', weight: 1, text: 'creatures you control get' }],
  exclude: [{ job: 'old false friend', anyTags: ['joke'] }],
  labels: {
    setup: [
      {
        job: 'engine',
        weight: 2,
        repeatable: true,
        labels: [{ anyLabels: ['token-maker'], repeatable: true }],
      },
      { job: 'Myriad', weight: 1, keywords: ['Myriad'] },
    ],
    payoff: [
      {
        job: 'enters trigger',
        weight: 2,
        labels: [{ want: { events: ['enters'], kinds: ['creature'], from: ['trigger'] } }],
      },
    ],
    exclude: [{ job: 'sweeper', labels: [{ anyLabels: ['sweeper'] }] }],
  },
};
const rulesOf = (style: ThemeStyleRules) =>
  compileThemeRules({ version: 't', styles: { tokens: style } }).styles.get('tokens')!;
const TOKENS = rulesOf(STYLE);

const ENGINE: PackLabel = { l: 'token-maker', k: 'creature', f: 'r' };
const ENTERS: PackWant = { e: 'enters', o: 'creature', g: 'chosen' };

describe('theme rules over the reading', () => {
  it('reads a read card by its label rules and an unread card by its tag and text rules', () => {
    const engine = card({ name: 'Engine', tags: ['token-engine'] });
    // An unlabelled pack: the tags give the job.
    expect(matchCard(engine, TOKENS, 60)).toMatchObject({ as: 'setup', job: 'old engine' });
    expect(sideRules(engine, TOKENS, 'setup').labels).toBe(false);
    // Read whole with the label: the label rule gives it.
    expect(matchCard(read(engine, [ENGINE]), TOKENS, 60)).toMatchObject({ job: 'engine' });
    // Read whole without it: the tag no longer counts.
    expect(matchCard(read(engine, [{ l: 'pump' }]), TOKENS, 60)).toBeUndefined();
  });

  it('falls back to the old rules for a card not read whole where its label rules give nothing', () => {
    const engine = card({ name: 'Half Read', tags: ['token-engine'] });
    expect(matchCard(read(engine, [], [], 1), TOKENS, 60)).toMatchObject({ job: 'old engine' });
    // A label rule that holds wins over the fallback.
    expect(matchCard(read(engine, [ENGINE], [], 1), TOKENS, 60)).toMatchObject({ job: 'engine' });
    // A payoff side reading wants falls back when only the wants were not read whole.
    const anthem = card({ name: 'Anthem', text: 'Creatures you control get +1/+1.' });
    expect(matchCard(read(anthem, [], [], 2), TOKENS, 60)).toMatchObject({ job: 'old anthem' });
    expect(matchCard(read(anthem, [], [], 0), TOKENS, 60)).toBeUndefined();
    // A setup side reading no wants does not; one reading its ability's wants does.
    expect(sideRules(read(engine, [], [], 2), TOKENS, 'setup').labels).toBe(true);
    const fed = rulesOf({
      ...STYLE,
      labels: {
        setup: [
          {
            job: 'fed engine',
            weight: 1,
            labels: [{ anyLabels: ['token-maker'], abilityWant: { events: ['cast'] } }],
          },
        ],
      },
    });
    expect(sideRules(read(engine, [], [], 2), fed, 'setup').labels).toBe(false);
  });

  it('reads wants on the payoff side, and card facts in label form', () => {
    const watcher = read(card({ name: 'Watcher' }), [], [ENTERS]);
    expect(matchCard(watcher, TOKENS, 60)).toMatchObject({ as: 'payoff', job: 'enters trigger' });
    const myriad = read(card({ name: 'Myriad', keywords: ['Myriad'] }), []);
    expect(matchCard(myriad, TOKENS, 60)).toMatchObject({ job: 'Myriad' });
  });

  it('applies each form only its own exclude rules', () => {
    const joke = card({ name: 'Joke', tags: ['token-engine', 'joke'] });
    expect(matchCard(joke, TOKENS, 60)).toMatchObject({ as: 'excluded' });
    // Read, the tag exclude no longer applies, and the label one does.
    expect(matchCard(read(joke, [ENGINE]), TOKENS, 60)).toMatchObject({ job: 'engine' });
    expect(matchCard(read(joke, [ENGINE, { l: 'sweeper' }]), TOKENS, 60)).toEqual({
      as: 'excluded',
      job: 'sweeper',
    });
  });

  it('keeps tags and text out of label rules, labels out of tag rules, and checks the clauses', () => {
    const bad = (labels: unknown, extra: Partial<ThemeStyleRules> = {}): string[] =>
      checkThemeRules(
        { version: 't', styles: { tokens: { ...STYLE, ...extra, labels } } },
        checkLabelMatcher,
      );
    expect(bad(STYLE.labels)).toEqual([]);
    expect(
      bad({ setup: [{ job: 'x', weight: 1, anyTags: ['a'], labels: [{ anyLabels: ['a'] }] }] }),
    ).toEqual([expect.stringMatching(/labels\.setup\[0\].*anyTags/)]);
    expect(bad({ setup: [{ job: 'x', weight: 1, text: 'a' }] })).toEqual([
      expect.stringMatching(/labels\.setup\[0\]: "text" reads tags or text/),
      expect.stringMatching(/labels\.setup\[0\]: give at least one of "labels"/),
    ]);
    expect(
      bad(STYLE.labels, {
        setup: [{ job: 'x', weight: 1, labels: [{ anyLabels: ['a'] }] }] as never,
      }),
    ).toContainEqual(
      expect.stringMatching(/tokens\.setup\[0\]: "labels" belongs in the style's "labels"/),
    );
    // A clause the label matcher rejects (a want field it does not know).
    expect(
      bad({
        payoff: [
          { job: 'x', weight: 1, labels: [{ want: { events: ['dies'], colour: ['blue'] } }] },
        ],
      }),
    ).toEqual([expect.stringMatching(/want: unknown key "colour"/)]);
    expect(bad({ ...STYLE.labels, wings: [] })).toEqual([
      expect.stringMatching(/labels: unknown key "wings"/),
    ]);
  });

  it('validates with the shipped config', () => {
    expect(checkThemeRules(CONFIG.themeRules, checkLabelMatcher)).toEqual([]);
  });
});

describe('the clause fields theme rules read', () => {
  const matches = (labels: PackLabel[], clause: LabelClause, wants: PackWant[] = []) =>
    labelClauseMatches(read(card({ name: 'C' }), labels, wants), clause);

  it('reads cost parts, token types, and an amount of X', () => {
    const tapper: PackLabel = { l: 'removal', f: 'r', p: 'mt', c: 1 };
    expect(matches([tapper], { anyLabels: ['removal'], costs: ['tap'] })).toBe(true);
    expect(matches([tapper], { anyLabels: ['removal'], costs: ['sacrifice'] })).toBe(false);
    const treasure: PackLabel = { l: 'token-maker', t: { t: ['artifact'], b: ['Treasure'] } };
    expect(matches([treasure], { anyLabels: ['token-maker'], tokenTypes: ['artifact'] })).toBe(
      true,
    );
    expect(matches([treasure], { anyLabels: ['token-maker'], tokenSubtypes: ['Elf'] })).toBe(false);
    const cleric: PackLabel = { l: 'token-maker', t: { t: ['creature'], w: ['lifelink'] } };
    expect(matches([cleric], { anyLabels: ['token-maker'], tokenKeywords: ['lifelink'] })).toBe(
      true,
    );
    expect(matches([treasure], { anyLabels: ['token-maker'], tokenKeywords: ['lifelink'] })).toBe(
      false,
    );
    expect(matches([{ l: 'removal', n: 'X' }], { anyLabels: ['removal'], amountX: true })).toBe(
      true,
    );
    expect(matches([{ l: 'removal', n: 2 }], { anyLabels: ['removal'], amountX: true })).toBe(
      false,
    );
    // An X that only counts something is no X spell.
    expect(
      matches([{ l: 'removal', n: 'X', f: 'v' }], { anyLabels: ['removal'], amountX: true }),
    ).toBe(false);
  });

  it('reads temporary and capped tokens, and the uses a card fixes', () => {
    const tm = { anyLabels: ['token-maker'] };
    // Kavaron Harrier's attacker is sacrificed at end of combat; Ophiomancer keeps one Snake.
    const harrier: PackLabel = { l: 'token-maker', f: 'r', t: { t: ['creature'], f: 't' } };
    const snake: PackLabel = { l: 'token-maker', f: 'r', t: { t: ['creature'], m: 1 } };
    const plain: PackLabel = { l: 'token-maker', f: 'r', t: { t: ['creature'] } };
    expect(matches([harrier], { ...tm, tokenTemporary: true })).toBe(true);
    expect(matches([harrier], { ...tm, tokenTemporary: false })).toBe(false);
    expect(matches([plain], { ...tm, tokenTemporary: false })).toBe(true);
    expect(matches([snake], { ...tm, tokenCapped: true })).toBe(true);
    expect(matches([plain], { ...tm, tokenCapped: false })).toBe(true);
    expect(matches([snake], { ...tm, tokenCapped: false })).toBe(false);
    // A Saga's token on two chapters works twice; an open count passes.
    const saga: PackLabel = { ...plain, h: 2 };
    expect(matches([saga], { ...tm, minUses: 3 })).toBe(false);
    expect(matches([saga], { ...tm, minUses: 2 })).toBe(true);
    expect(matches([plain], { ...tm, minUses: 3 })).toBe(true);
    const problems: string[] = [];
    checkLabelMatcher('x', [{ ...tm, tokenTemporary: 'yes', minUses: 'two' }], problems);
    expect(problems).toEqual([
      'x[0].tokenTemporary: must be true or false',
      'x[0].minUses: must be a number',
    ]);
  });

  it("reads the wants of the label's own ability, and wants of at most a number", () => {
    const pump: PackLabel = { l: 'pump', k: 'stats' };
    const cast: PackWant = { e: 'cast', o: 'spell', t: ['instant', 'sorcery'] };
    const onCast = { anyLabels: ['pump'], abilityWant: { events: ['cast'] } };
    expect(matches([pump], onCast, [cast])).toBe(true);
    expect(matches([pump], onCast, [])).toBe(false);
    expect(matches([pump], { anyLabels: ['pump'], notAbilityWant: { events: ['cast'] } })).toBe(
      true,
    );
    // Any one way of a spell, and at least a number of objects.
    const wizard: PackWant = {
      e: 'cast',
      o: 'spell',
      t: ['instant', 'creature'],
      x: [{ t: 'instant' }, { t: 'creature', m: ['subtype:Wizard'] }],
    };
    expect(matches([], { want: { events: ['cast'], types: ['instant'] } }, [wizard])).toBe(false);
    expect(matches([], { want: { events: ['cast'], anyTypes: ['instant'] } }, [wizard])).toBe(true);
    const tapTwo: PackWant = { s: 'control', o: 'creature', n: 2, f: 'P' };
    expect(matches([], { want: { states: ['control'], minThreshold: 2 } }, [tapTwo])).toBe(true);
    expect(matches([], { want: { states: ['control'], minThreshold: 3 } }, [tapTwo])).toBe(false);
    const few: PackWant = { s: 'hand', o: 'card-in-hand', n: 1, f: 'Cm' };
    expect(matches([], { want: { states: ['hand'], atMost: true } }, [few])).toBe(true);
    expect(matches([], { want: { states: ['hand'], atMost: false } }, [few])).toBe(false);
  });

  it('names the creature types a read card limits or makes, for its tribes', () => {
    const lord = read(card({ name: 'Lord', tags: [] }), [
      { l: 'pump', k: 'stats', f: 'a', m: ['subtype:Elf'] },
      { l: 'token-maker', t: { t: ['creature'], b: ['Goblin'] } },
    ]);
    expect(typalTypes(lord, CONFIG)).toEqual(['Elf', 'Goblin']);
    expect(typalTypes(card({ name: 'Unread' }), CONFIG)).toEqual([]);
  });
});

describe('matchCard answers kept per card', () => {
  it('gives a record the answer of its own reading, before and after it is tied to one', () => {
    const engine = card({ name: 'Tied Later', tags: ['token-engine'], L: [0] });
    const pack = {
      schema: 2,
      version: 'test',
      builtAt: 'test',
      cardCount: 1,
      cards: [engine],
      reading: { form: READING_FORM, grammar: 'g', labels: 'l', wants: 'w' },
      labelTable: [{ l: 'pump' }],
      wantTable: [],
    };
    // Not tied yet: the tag rules give the job.
    expect(matchCard(engine, TOKENS, 60)).toMatchObject({ job: 'old engine' });
    // The same record tied to a reading with no token label: no job, not the kept one.
    new CardIndex(pack);
    expect(matchCard(engine, TOKENS, 60)).toBeUndefined();
  });

  it('shares one frozen answer between callers and sizes of a style with no size-limited rule', () => {
    const engine = read(card({ name: 'Shared' }), [ENGINE]);
    const a = matchCard(engine, TOKENS, 60);
    expect(matchCard(engine, TOKENS, 100)).toBe(a);
    expect(Object.isFrozen(a)).toBe(true);
    // A rule limited to one size still tells the sizes apart.
    const sized = rulesOf({
      ...STYLE,
      labels: {
        setup: [
          { job: 'engine at 60', weight: 2, sizes: [60], labels: [{ anyLabels: ['token-maker'] }] },
        ],
      },
    });
    expect(matchCard(engine, sized, 60)).toMatchObject({ job: 'engine at 60' });
    expect(matchCard(engine, sized, 100)).toBeUndefined();
  });
});
