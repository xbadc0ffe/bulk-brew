// The land rules on the labeller's reading against the land rules on tags
// (config/land-rules.json `labels`, packages/core/src/lands.ts). For each
// land rule with label clauses, every card of the labelled pack it could
// apply to falls on one side: both, tags only, or labels only (labels as the
// mana base reads them: a card the labeller did not read whole keeps what its
// tags give). Each one-sided group gets a seeded sample of SAMPLE_SIZE cards,
// commons and uncommons first, judged blind against the rule's purpose. A yes
// on a tags-only card says the tags were right; a no says the labels are. The
// answers live in eval/lands-on-labels.json; the tables go to
// eval/lands-on-labels.md.
//
// Usage: npm run lands:compare                 counts and verdicts into eval/lands-on-labels.md
//        npm run lands:compare -- --packets    blind packets for the judges in data/review/lands/
//        npm run lands:compare -- --collect    the judges' answers into eval/lands-on-labels.json
// With --packets: --items a,b writes only those items; --seed s draws them a fresh sample with
// that seed, whose answers replace the item's old ones on --collect; --unjudged packs only the
// sampled cards no judge has answered yet.
// A rule left on tags keeps the clauses it was judged with as `candidate` in the verdict file.

import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  CardIndex,
  cardIsRead,
  cardReadWhole,
  isBasicLand,
  isLand,
  isMdfcLand,
  labelClauseMatches,
  manaSourceKind,
  manaSourceOf,
  parsePack,
  validateConfig,
  type BulkBrewConfig,
  type CardRecord,
  type LabelClause,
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
  type VerdictFile,
} from './on-labels.ts';

const PACK_PATH = path.join(ROOT, 'data', 'packs', PACK_FILE);
const SUMMARY = path.join(ROOT, 'eval', 'lands-on-labels.md');
const SEED = 'lands-on-labels-1';
const check = new LabelCheck({
  seed: SEED,
  verdicts: path.join(ROOT, 'eval', 'lands-on-labels.json'),
  work: path.join(ROOT, 'data', 'review', 'lands'),
  field: 'items',
  answers: 'data/review/lands/answers',
});

/** A nonbasic land the mana base scores (`chooseManaBase`): not a basic, not a spell with a land back. */
const nonbasic = (c: CardRecord) => isLand(c) && !isBasicLand(c) && !isMdfcLand(c);

interface LandItem {
  id: string;
  /** Where the rule sits in land-rules.json `labels`. */
  where: string;
  /** The cards the rule can apply to. */
  pool: (c: CardRecord) => boolean;
  /** The rule on tags. */
  tags: (c: CardRecord, config: BulkBrewConfig) => boolean;
  /** The rule's label clauses in the config, if it reads them. */
  clauses: (config: BulkBrewConfig) => LabelClause[] | undefined;
  /** What the rule is for, as the judges read it; never which side gave a card the rule. */
  purpose: string;
}

const planItem = (style: string, purpose: string): LandItem => ({
  id: `plan.${style}`,
  where: `plan.${style}`,
  pool: nonbasic,
  tags: (c, config) =>
    (config.landRules.mono.planTags[style] ?? []).some((t) => c.tags.includes(t)),
  clauses: (config) => config.landRules.labels?.plan?.[style],
  purpose,
});

const ITEMS: LandItem[] = [
  {
    id: 'manaSource',
    where: 'manaSource',
    pool: (c) => !isLand(c),
    tags: (c) => manaSourceKind(c) !== undefined,
    clauses: (config) => {
      const m = config.landRules.labels?.manaSource;
      return m && [...m.land, ...m.mana];
    },
    purpose:
      'A nonland card with mana value 3 or less that gives you lasting extra mana, so a deck running it can play fewer lands: a mana creature, a mana rock, an Aura or other permanent that makes your lands or creatures add more mana every turn, an ability that untaps your lands for more mana every turn, or a spell or ability that puts an extra land from your library onto the battlefield. Mana you may spend only on creature spells counts. Does not count: one-shot mana (a ritual, a Treasure or other mana token made once, a creature or permanent that sacrifices itself for mana), putting a land from your hand onto the battlefield or playing an extra land (they need more lands, not fewer), mana you may spend only on narrow things (artifacts, instants and sorceries, abilities), mana or lands every player gets alike, mana that only an opponent gets, or a card costing more than 3.',
  },
  {
    id: 'utility',
    where: 'utility',
    pool: nonbasic,
    tags: (c) => c.tags.includes('utility-land'),
    clauses: (config) => config.landRules.labels?.utility,
    purpose:
      'A land with an ability that does something a basic land does not, for a deck of two or more colors: drawing or looking at cards, making tokens, pumping or protecting creatures, becoming a creature, dealing damage, tapping or destroying permanents, returning cards, gaining life, granting abilities, and the like, including what the land does as it enters (gaining 1 life, scry 1) and what its mana ability does beyond its mana. Does not count: making mana of any colors or amount (with or without a life or damage cost), entering tapped, searching for a land or landcycling, sacrificing the land itself or other lands for mana or as a cost, returning a land to hand, keeping the land safe (indestructible), making every land a basic type, no maximum hand size, opening-hand text, or a harm it does only to you.',
  },
  planItem(
    'graveyard',
    'For a one-color deck whose plan fills its own graveyard: a land with an ability that puts cards from the top of your own library into your graveyard, by milling you, letting you mill yourself, surveil, or explore. Does not count: an ability that can mill only opponents, scry, putting cards from your hand into your graveyard (discard), or returning cards from the graveyard.',
  ),
  planItem(
    'flyers',
    "For a one-color deck whose plan is evasive creatures: a land with an ability that makes your other creatures hard to block: flying or another evasion keyword (menace, fear, intimidate, shadow, landwalk), can't be blocked, or can't be blocked by some creatures. Does not count: an ability only for the land itself (a land that becomes a flying creature), a pump or hexproof that gives no evasion, or protection from a color or from artifacts (it keeps a creature safe from those things; that they cannot block it is a side effect).",
  ),
];

/**
 * Land rules that read tags and have no label clauses: why each stays on tags.
 * Kept here, beside the rules that were compared, so the page lists every tag read.
 */
const NOT_COMPARED: { id: string; why: string }[] = [
  {
    id: 'fetch lands (mana fixing)',
    why: "`isFetch` and `fetchColors` read `fetchland` and `tutor-land-*`. No label says a land finds a land: the labeller's ramp is from a card that is not a land, and its tutor finds a card that is not only a land (`config/labels.json`), so a fetch land carries at most its life gain. Stays on tags.",
  },
  {
    id: 'drawback (one color)',
    why: '`mono.drawbackTags` (`drawback`, `sacrifice-cost-land`). The labeller gives nothing on a land a drawback, by its own definition (`docs/guides/labels.md`, "drawback"), and a bounce land\'s return of a land reads only as a want with no harm in it, so no clause can say it. Stays on tags.',
  },
  {
    id: 'creature lands (Aggro, Midrange, Control plans)',
    why: '`mono.planTags` `creatureland`, with lands the text test (`LAND_ANIMATE`) adds. No label says a land becomes a creature: the reading labels what the animated land then does (its flying, its pump), not the animation. Stays on tags and text.',
  },
  {
    id: 'draft-only lands',
    why: '`draftOnly` reads `draft-matters` or the text "as you draft". No label says it, and the text test already catches Paliano, the High City, the pack\'s only land with the tag. Stays as it is.',
  },
  {
    id: 'lands that enter tapped',
    why: "No tag read: the pack's `entersTapped` and the card needs reader's `landEntryReading` decide, on either pack. Nothing to move.",
  },
];

/** The label clauses an item is compared with: its own, or the candidate it was judged with. */
function clausesOf(
  item: LandItem,
  config: BulkBrewConfig,
  verdicts: VerdictFile | undefined,
): LabelClause[] | undefined {
  return item.clauses(config) ?? check.items(verdicts)?.[item.id]?.candidate;
}

interface Split {
  item: LandItem;
  both: CardRecord[];
  /** Of `both`, cards whose labels miss the rule and an unread sentence keeps it from the tags. */
  fallback: CardRecord[];
  tags: CardRecord[];
  labels: CardRecord[];
}

function splitItem(
  cards: CardRecord[],
  item: LandItem,
  clauses: LabelClause[],
  config: BulkBrewConfig,
): Split {
  const s: Split = { item, both: [], fallback: [], tags: [], labels: [] };
  for (const card of cards) {
    if (!item.pool(card)) continue;
    const t = item.tags(card, config);
    const viaLabels = clauses.some((c) => labelClauseMatches(card, c));
    const l = viaLabels || (!cardReadWhole(card).effects && t);
    if (t && l) {
      s.both.push(card);
      if (!viaLabels) s.fallback.push(card);
    } else if (t) s.tags.push(card);
    else if (l) s.labels.push(card);
  }
  return s;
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
  const verdicts = check.load();
  const only = option('items')?.split(',');
  check.initSeeds(verdicts, only, option('seed'));
  const cards = pack.cards.filter((c) => !c.unset && cardIsRead(c));
  const splits: Split[] = [];
  const drawn: Drawn[] = [];
  for (const item of ITEMS) {
    const clauses = clausesOf(item, config, verdicts);
    if (!clauses) continue;
    const split = splitItem(cards, item, clauses, config);
    splits.push(split);
    drawn.push(check.draw(item.id, split.tags, split.labels));
  }

  const chosen = only ? drawn.filter((s) => only.includes(s.id)) : drawn;
  if (arg('packets'))
    return check.writePackets(
      chosen,
      index.dataVersion,
      arg('unjudged') ? verdicts : undefined,
      (id) => [
        '# Does each card fit the description below?',
        '',
        `The description: ${ITEMS.find((i) => i.id === id)!.purpose}`,
        '',
        'Read each card below by its printed text and the description above, nothing else: what the card does in a typical game in a deck of its colors, in a 60-card or Commander deck. For each card answer "yes" (it fits), "no" (it does not), or "arguable" (reasonable players would split, or it depends on something the description does not settle), with one short reason in plain words.',
        '',
      ],
    );
  if (arg('collect')) return check.collect(drawn, index.dataVersion, verdicts);

  // Where the land count's credit kind differs between the two readings, on cards both give one.
  const kinds = cards.filter((c) => {
    const t = manaSourceKind(c);
    const l = manaSourceOf(c, config);
    return t && l && t !== l;
  });
  const out: string[] = [
    '# Land rules on labels',
    '',
    `Written by \`npm run lands:compare\` from \`config/land-rules.json\` version ${config.landRules.version} on data ${index.dataVersion}. Each land rule's label clauses (\`config/README.md\`, "land-rules.json") against its tag reads, over every card of the labelled pack outside the Un-sets that the rule applies to: nonland cards for the land count's mana sources, nonbasic lands for the rest. "Labels" is the rule as the mana base reads it: a card the labeller did not read whole keeps what its tags give and its labels miss ("by fallback"). Bulk is commons and uncommons.`,
    '',
    '## Cards per rule',
    '',
    table(
      [
        'Rule',
        'Both',
        'Of them by fallback',
        'Tags only',
        'Labels only',
        'Bulk both',
        'Bulk tags only',
        'Bulk labels only',
      ],
      splits.map((s) => [
        s.item.id,
        s.both.length,
        s.fallback.length,
        s.tags.length,
        s.labels.length,
        s.both.filter(isBulk).length,
        s.tags.filter(isBulk).length,
        s.labels.filter(isBulk).length,
      ]),
    ),
    '',
    `Mana sources both readings give a credit with a different kind (rock, dork, land ramp): ${kinds.length ? kinds.map((c) => `${c.name} (${manaSourceKind(c)} on tags, ${manaSourceOf(c, config)} on labels)`).join(', ') : 'none'}.`,
    '',
    '## Verdicts',
    '',
    `Each one-sided group got a seeded sample of up to ${SAMPLE_SIZE} cards, commons and uncommons first (\`${SEED}\`, or the rule's own seed where it was judged again: ${
      drawn
        .filter((s) => check.seeds.has(s.id))
        .map((s) => `${s.id} \`${check.seedOf(s.id)}\``)
        .join(', ') || 'none'
    }). A fresh judge per rule read each card's printed text against the rule's purpose below, without knowing which side gave it the rule, and answered yes, no, or arguable. On a tags-only card a no means the new reading is right and a yes that the old one was; on a labels-only card the other way round. A rule moves to labels when, in each group with cards, "new right" is at least ${CLEAR_RATIO} times "old right" (and above 0). The answers, with a reason for each, are in \`eval/lands-on-labels.json\`.`,
    '',
  ];
  const onLabels = (id: string) =>
    ITEMS.find((i) => i.id === id)!.clauses(config) ? 'labels' : 'tags';
  const { rows, notes, bad } = check.verdicts(
    drawn,
    verdicts,
    (id) => id,
    onLabels,
    'land-rules.json',
  );
  out.push(
    table(
      [
        'Rule',
        'Group',
        'Sampled',
        'Judged',
        'New right',
        'Old right',
        'Arguable',
        'Rule check',
        'Land-rules.json',
      ],
      rows,
    ),
    '',
    '## Decisions',
    '',
    ...notes,
    '',
    '## Tag reads not compared',
    '',
    ...NOT_COMPARED.map((n) => `- **${n.id}**: ${n.why}`),
    '',
    '## Purposes the judges read',
    '',
    ...splits.map((s) => `- **${s.item.id}**: ${s.item.purpose}`),
    '',
  );
  writeFileSync(SUMMARY, out.join('\n'));
  console.log(`wrote ${path.relative(ROOT, SUMMARY)}`);
  check.writeSamples('Land rules on labels', drawn, verdicts, (id) => id, true);
  return bad ? 1 : 0;
}

process.exitCode = main();
