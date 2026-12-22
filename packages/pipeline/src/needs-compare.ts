// Card needs on the labeller's reading against card needs on the text reader
// (config/card-needs.json `wants`, packages/core/src/needs-wants.ts). For each
// family of resources, every card of the labelled pack falls on one side for
// what it needs from the rest of the deck, and again for what it supplies:
// both readers agree, the text reader only ("old"), or the wants and labels
// only ("new"), as a deck reads them (a card whose wants were not read whole
// keeps the text reader's needs of a family its wants give nothing of; one
// whose effects were not read whole keeps its text supply beside). A card
// where the two disagree on what it needs falls in both groups, and is drawn
// in the first only. Each one-sided group gets a seeded sample of SAMPLE_SIZE
// cards, commons and uncommons first, judged blind: does the card depend on
// the thing named from the rest of the deck (or supply it)? A yes on an
// old-only card says the old reader was right; a no says the new one is. The
// answers live in eval/needs-on-wants.json; the tables go to eval/needs-on-wants.md.
//
// Usage: npm run needs:compare                 counts and verdicts into eval/needs-on-wants.md
//        npm run needs:compare -- --packets    blind packets for the judges in data/review/needs-wants/
//        npm run needs:compare -- --collect    the judges' answers into eval/needs-on-wants.json
// With --packets: --items a,b writes only those items (need-<family>, supply-<family>); --seed s
// draws them a fresh sample with that seed, whose answers replace the item's old ones on --collect;
// --unjudged packs only the sampled cards no judge has answered yet.

import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  CardIndex,
  cardIsRead,
  castOf,
  cardNeeds,
  needFamilyOf,
  needsOnWants,
  parsePack,
  supplyOnFamilies,
  validateConfig,
  type BulkBrewConfig,
  type CardNeeds,
  type CardRecord,
  type NeedFamily,
} from '@bulk-brew/core';
import { PACK_FILE } from './build.ts';
import { loadConfigDir } from './check-config.ts';
import { ROOT } from './corpus.ts';
import { table } from './labels-report.ts';
import {
  arg,
  CLEAR_RATIO,
  isBulk,
  LabelCheck,
  option,
  SAMPLE_SIZE,
  type Drawn,
} from './on-labels.ts';

const PACK_PATH = path.join(ROOT, 'data', 'packs', PACK_FILE);
const SUMMARY = path.join(ROOT, 'eval', 'needs-on-wants.md');
const SEED = 'needs-on-wants-1';
const SIZE = 60;
const check = new LabelCheck({
  seed: SEED,
  verdicts: path.join(ROOT, 'eval', 'needs-on-wants.json'),
  work: path.join(ROOT, 'data', 'review', 'needs-wants'),
  field: 'items',
  answers: 'data/review/needs-wants/answers',
});

const COLOR_WORD: Record<string, string> = {
  W: 'white',
  U: 'blue',
  B: 'black',
  R: 'red',
  G: 'green',
  C: 'colorless',
  multi: 'multicolored',
};

/** A resource id in plain words, as the judges read it. */
export function resourceWords(r: string): string {
  const [head, ...rest] = r.split(':');
  const tail = rest.join(':');
  switch (head) {
    case 'lifegain':
      return 'you gaining life';
    case 'death':
      return 'creatures dying';
    case 'sacrifice':
      return 'you sacrificing permanents';
    case 'tokens':
      return 'tokens';
    case 'draw':
      return 'you drawing cards';
    case 'discard':
      return 'you discarding cards';
    case 'spells':
      return 'instant and sorcery spells';
    case 'creatures':
      return 'creatures';
    case 'power':
      return 'creatures with power 4 or greater';
    case 'commander':
      return 'your commander';
    case 'counters':
      return tail === 'any' ? 'counters on your permanents' : `${tail} counters`;
    case 'tribe':
      return `cards of the creature type ${tail}`;
    case 'land':
      return tail === 'basic' ? 'basic lands' : `lands with the land type ${tail}`;
    case 'subtype':
      return `cards with the subtype ${tail}`;
    case 'keyword':
      return tail === 'cycling' ? 'cards with cycling' : `creatures with ${tail}`;
    case 'colored':
      return `${COLOR_WORD[tail] ?? tail} cards`;
    case 'mv':
      return `cards with mana value ${tail} or more`;
    case 'graveyard':
      return tail === 'any'
        ? 'cards in your graveyard'
        : `${typeWords(tail, true)} in your graveyard`;
    case 'cast':
      return `${typeWords(tail, false, true)} spells`;
    case 'type':
      return typeWords(tail, false);
    default:
      return r;
  }
}

/**
 * A card type in words: "creature cards" in a graveyard, "creatures" on the
 * battlefield, "creature" before "spells".
 */
function typeWords(t: string, cards: boolean, adjective = false): string {
  const tail = cards ? ' cards' : '';
  if (t.startsWith('tribe:')) return `${t.slice(6)}${tail}`;
  if (t.startsWith('subtype:')) return `${t.slice(8)}${tail}`;
  if (t.startsWith('colored:')) return `${COLOR_WORD[t.slice(8)] ?? t}${tail}`;
  if (t.startsWith('mv:')) return `mana value ${t.slice(3)} or more`;
  if (t === 'instant-sorcery')
    return cards
      ? 'instant and sorcery cards'
      : adjective
        ? 'instant and sorcery'
        : 'instants and sorceries';
  if (t === 'noncreature') return adjective ? 'noncreature' : 'noncreature permanents or spells';
  if (adjective) return t.split('&').join(' ');
  if (t === 'legendary' || t === 'snow') return `${t} ${cards ? 'cards' : 'permanents'}`;
  if (t === 'historic') return 'historic permanents (artifacts, legendaries, and Sagas)';
  const words = t.split('&').filter((w) => !w.startsWith('colored'));
  const noun = words.pop() ?? t;
  return `${[...words, noun].join(' ')}${cards ? ' cards' : 's'}`;
}

/** What a card supplies, where the need's words would mislead: every spell ends in the graveyard. */
const SUPPLY_WORDS: Record<string, string> = {
  'graveyard:any':
    'cards put into your graveyard (other than the card itself going there after it is cast)',
  'graveyard:land': 'land cards put into your graveyard',
};

/** Resources in words, as alternatives: "a or b". */
const or = (rs: string[], supply = false) =>
  [...new Set(rs.map((r) => (supply && SUPPLY_WORDS[r]) || resourceWords(r)))].join(' or ');

/**
 * A resource as a deck counts it (castOf): "spells" and "type:instant-sorcery"
 * are the one need, and so are "cast:tribe:Elf" (Elf spells) and "tribe:Elf".
 */
function norm(r: string): string {
  if (r === 'creatures') return 'type:creature';
  return castOf(r);
}

/** What a card needs of a family from the rest of the deck, by one reading: its open need refs' resources. */
function needRefs(n: CardNeeds, family: string, config: BulkBrewConfig): string[][] {
  const out: string[][] = [];
  for (const a of n.abilities)
    for (const r of a.refs) {
      if (r.kind !== 'need' || (r.self && !r.selfVia)) continue;
      if (needFamilyOf(r.anyOf[0] ?? '', config) !== family) continue;
      out.push(r.anyOf.map(norm));
    }
  return out;
}

/** The refs of one side that share no resource with any ref of the other: what it alone needs. */
function alone(a: string[][], b: string[][]): string[] {
  const other = new Set(b.flat());
  return [...new Set(a.filter((r) => !r.some((x) => other.has(x))).flat())];
}

/** The text reader's "graveyard:*" marks a mill within one card; no deck counts it. */
const COUNTED = (r: string) => r !== 'graveyard:*';

function supplyRefs(list: readonly string[], family: string, config: BulkBrewConfig): string[][] {
  return [
    ...new Set(list.filter((r) => COUNTED(r) && needFamilyOf(r, config) === family).map(norm)),
  ].map((r) => [r]);
}

interface Split {
  id: string;
  family: NeedFamily;
  side: 'need' | 'supply';
  both: CardRecord[];
  old: CardRecord[];
  new: CardRecord[];
  /** Each one-sided card's resources the other side lacks. */
  what: Map<string, string[]>;
}

function main(): number {
  const pack = parsePack(readFileSync(PACK_PATH, 'utf8'));
  const index = new CardIndex(pack);
  if (!index.read) {
    console.error(
      'data/packs/cards.json carries no reading this build reads; run npm run labels:apply first',
    );
    return 1;
  }
  const config: BulkBrewConfig = loadConfigDir(path.join(ROOT, 'config'));
  const problems = validateConfig(config);
  if (problems.length) {
    console.error('config problems:', problems);
    return 1;
  }
  const families = (config.cardNeeds.wants?.families ?? []).filter((f) => f.id !== 'other');
  const verdicts = check.load();
  const only = option('items')?.split(',');
  check.initSeeds(verdicts, only, option('seed'));
  const cards = pack.cards.filter((c) => !c.unset && cardIsRead(c));
  const none = new Set<string>();
  const splits: Split[] = [];
  for (const f of families)
    for (const side of ['need', 'supply'] as const)
      splits.push({
        id: `${side}-${f.id}`,
        family: f,
        side,
        both: [],
        old: [],
        new: [],
        what: new Map(),
      });
  for (const card of cards) {
    const oldNeeds = cardNeeds(card, config);
    const oldSupply = supplyOnFamilies(card, config, SIZE, none);
    for (const s of splits) {
      const one = new Set([s.family.id]);
      const [o, n] =
        s.side === 'need'
          ? [
              needRefs(oldNeeds, s.family.id, config),
              needRefs(needsOnWants(card, oldNeeds, config, one), s.family.id, config),
            ]
          : [
              supplyRefs(oldSupply, s.family.id, config),
              supplyRefs(supplyOnFamilies(card, config, SIZE, one), s.family.id, config),
            ];
      const oldOnly = alone(o, n);
      const newOnly = alone(n, o);
      if (o.length && n.length) s.both.push(card);
      if (oldOnly.length) {
        s.old.push(card);
        s.what.set(`old|${card.id}`, oldOnly);
      }
      if (newOnly.length) {
        s.new.push(card);
        s.what.set(`new|${card.id}`, newOnly);
      }
    }
  }
  // A card on both sides (they disagree on what) is drawn in the old-only sample only.
  const drawn: Drawn[] = splits.map((s) => {
    const d = check.draw(s.id, s.old, []);
    const taken = new Set(d.tags.map((c) => c.id));
    const rest = s.new.filter((c) => !taken.has(c.id));
    return { ...d, labels: check.sample(s.id, rest), allLabels: s.new };
  });
  const byId = new Map(splits.map((s) => [s.id, s]));
  const chosen = (only ? drawn.filter((d) => only.includes(d.id)) : drawn).filter(
    (d) => d.tags.length + d.labels.length > 0,
  );
  if (arg('packets'))
    return check.writePackets(
      chosen,
      index.dataVersion,
      arg('unjudged') ? verdicts : undefined,
      (id) => header(byId.get(id)!.side),
      (id, card) => {
        const s = byId.get(id)!;
        const d = drawn.find((x) => x.id === id)!;
        const side = d.tags.some((c) => c.id === card.id) ? 'old' : 'new';
        const what = or(s.what.get(`${side}|${card.id}`) ?? [], s.side === 'supply');
        return s.side === 'need'
          ? `Does this card depend on ${what} from the rest of the deck to do its job?`
          : `Does this card supply ${what} for the other cards in the deck?`;
      },
    );
  if (arg('collect')) return check.collect(drawn, index.dataVersion, verdicts);

  const out: string[] = [
    '# Card needs on wants',
    '',
    `Written by \`npm run needs:compare\` from \`config/card-needs.json\` version ${config.cardNeeds.version} on data ${index.dataVersion}. For each family of resources in the pairing (\`config/README.md\`, "card-needs.json", \`wants\`), what each card needs from the rest of the deck and what it supplies at 60 cards, read by the text reader ("old") and by the labeller's wants and labels ("new", with the fallback a deck reads: a card whose wants were not read whole keeps the text reader's needs of a family its wants give nothing of, and one whose effects were not read whole keeps the text reader's supply beside its labels'), over every read card of the labelled pack outside the Un-sets. A card where the two name different resources counts on both sides. Bulk is commons and uncommons.`,
    '',
    '## Cards per family',
    '',
    table(
      ['Item', 'Both', 'Old only', 'New only', 'Bulk both', 'Bulk old only', 'Bulk new only'],
      splits.map((s) => [
        s.id,
        s.both.length,
        s.old.length,
        s.new.length,
        s.both.filter(isBulk).length,
        s.old.filter(isBulk).length,
        s.new.filter(isBulk).length,
      ]),
    ),
    '',
    '## Verdicts',
    '',
    `Each one-sided group got a seeded sample of up to ${SAMPLE_SIZE} cards, commons and uncommons first (\`${SEED}\`, or the item's own seed where it was judged again: ${
      drawn
        .filter((s) => check.seeds.has(s.id))
        .map((s) => `${s.id} \`${check.seedOf(s.id)}\``)
        .join(', ') || 'none'
    }); a card on both sides is drawn in the old-only group only. A fresh judge per item read each card's printed text and one question naming what the one side says and the other does not ("Does this card depend on X from the rest of the deck to do its job?", or "Does this card supply X for the other cards in the deck?"), without knowing which side said it, and answered yes, no, or arguable. On an old-only card a no means the new reading is right and a yes that the old one was; on a new-only card the other way round. A family's needs read wants when its need item passes, and its supply reads labels when its supply item passes: in each group with cards, "new right" is at least ${CLEAR_RATIO} times "old right" (and above 0). An item that failed was fixed by principle and judged again on a fresh seed, at most three rounds in all. The answers, with a reason for each, are in \`eval/needs-on-wants.json\`.`,
    '',
  ];
  const reads = (id: string) => {
    const s = byId.get(id)!;
    const moved = s.side === 'need' ? s.family.needs === 'wants' : s.family.supply === 'labels';
    return moved ? ('labels' as const) : ('tags' as const);
  };
  const { rows, notes, bad } = check.verdicts(
    drawn,
    verdicts,
    (id) => id,
    reads,
    'card-needs.json',
  );
  out.push(
    table(
      ['Item', 'Group', 'Sampled', 'Judged', 'New right', 'Old right', 'Arguable', 'Rule', 'Reads'],
      rows.map((r) => [
        r[0]!,
        r[1] === 'tags only' ? 'old only' : 'new only',
        ...r.slice(2, 8),
        r[8] === 'labels'
          ? r[0] === undefined || String(r[0]).startsWith('need')
            ? 'wants'
            : 'labels'
          : 'text',
      ]),
    ),
    '',
    '## Decisions',
    '',
    ...families.map((f) => `- **${f.id}** (needs on ${f.needs}, supply on ${f.supply}): ${f.why}`),
    '',
    '## Judged answers by item',
    '',
    ...(notes.filter((n) => n.startsWith('  ')).length
      ? notes.map(plainNote)
      : ['No answer yet says the old reader was right.']),
    '',
  );
  writeFileSync(SUMMARY, out.join('\n'));
  console.log(`wrote ${path.relative(ROOT, SUMMARY)}`);
  check.writeSamples('Card needs on wants', drawn, verdicts, (id) => id, true);
  return bad ? 1 : 0;
}

/** The shared notes in this page's words: old and new for the two sides, and where each item reads. */
function plainNote(n: string): string {
  return n
    .replace(/\((tags|labels) only: /g, (_, g: string) => `(${g === 'tags' ? 'old' : 'new'} only: `)
    .replace(
      /^(- \*\*(need|supply)-[a-z]+\*\*) \((labels|tags)\):/,
      (_, head: string, side: string, r: string) =>
        `${head} (${r === 'labels' ? (side === 'need' ? 'wants' : 'labels') : 'text'}):`,
    );
}

function header(side: 'need' | 'supply'): string[] {
  const rule =
    side === 'need'
      ? [
          '# Does each card depend on the thing named, from the rest of the deck?',
          '',
          'Each card below comes with one question naming one thing (a kind of card, or something happening in the game). Answer "yes" when one of the card\'s abilities does nothing without that thing coming from other cards in the deck, or does clearly more the more of it the deck provides (a lord, a "for each" count, a trigger on it, a cost paid with it). Answer "no" when the card does its job without it: when only a small extra or rider uses it, when the card provides the thing to itself, or when only the opponents\' cards provide it. Answer "arguable" when reasonable players would split.',
          '',
          'Ordinary play gives every deck some things on its own, turn by turn, without help from its other cards: you draw a card each turn and play a land, and you cast creature spells and attack with them. A card that only waits for such an event (a trigger on it, or a check whether it happened this turn) works in any deck of its kind, so answer "no" for it, unless it asks for more than ordinary play gives: several at once ("your second card each turn"), or the event made on purpose (a sacrifice). A creature dying is not ordinary play: it waits on trades and the opponent\'s removal, so a card whose ability waits on creatures dying depends on deaths, which the deck\'s sacrifice outlets provide, unless that ability is only a rider on a card that does its job without it. A card that also fires on its own death, or pays a little for each death ("this or another creature dies", "for each creature that died this turn"), still depends on deaths, though a deck of many creatures gives it some. A limit on what the event names (a nontoken creature, another Goblin) asks for what the limit names as well. A card provides a thing to itself when one of it is enough, or when a repeatable ability of its own keeps making the creature type or subtype it counts (Pack Rat copies itself), but not when it only adds to tokens other cards make. A lord or a count of its own kind wants others of that kind where the count is the card\'s job ("Slivers you control get +1/+1" on a Sliver, an enters ability dealing damage equal to the number of Wizards you control); where another ability of the card holds a job without it (flash and flying beside "where X is the number of Faeries", lifelink beside counters on each Vampire), the count is a rider, so answer "no".',
        ]
      : [
          '# Does each card supply the thing named to the rest of the deck?',
          '',
          'Each card below comes with one question naming one thing (a kind of card, or something happening in the game). Answer "yes" when the card gives the other cards in the deck that thing: it is one, it creates one, or it makes the event happen for you (for example: makes you gain life, makes your creatures die by sacrificing them, puts counters on your creatures, makes you draw or discard, puts cards into your graveyard), as a regular part of what it does. Answer "no" when it does not, when only the opponents get it, or when it does so only as a rare side effect. Answer "arguable" when reasonable players would split.',
        ];
  return [
    ...rule,
    '',
    'Read each card by its printed text and the question under it, nothing else, as it plays in a typical game in a 60-card or Commander deck of its colors. Give one short reason in plain words for each answer.',
    '',
  ];
}

process.exitCode = main();
