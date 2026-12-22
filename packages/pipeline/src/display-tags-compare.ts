// Display tags on the labeller's reading against display tags on tags
// (config/display-tags.json, packages/core/src/display-tags.ts). For each
// display tag with label clauses, every card of the labelled pack falls on
// one side: both, tags only, or labels only. Both sides count the tag's roles
// and styles alike; "tags" adds its tag matcher, "labels" its label clauses
// as the app reads them (a card the labeller did not read whole keeps what
// the matcher gives). Each one-sided group gets a seeded sample of
// SAMPLE_SIZE cards, commons and uncommons first, judged blind against what
// the tag is meant to tell a player: should the card show it? A yes on a
// tags-only card says the tags were right; a no says the labels are. The
// answers live in eval/display-tags-on-labels.json; the tables go to
// eval/display-tags-on-labels.md. Modelled on roles-compare.ts.
//
// Usage: npm run display-tags:compare                 counts and verdicts into the page
//        npm run display-tags:compare -- --packets    blind packets in data/review/display-tags/
//        npm run display-tags:compare -- --collect    the judges' answers into the verdict file
// With --packets: --tags a,b writes only those tags; --seed s draws them a fresh sample with that
// seed, whose answers replace the tag's old ones on --collect; --unjudged packs only the sampled
// cards no judge has answered yet. A tag left on tags keeps the clauses it was judged with as
// `candidate` in the verdict file.

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  CardIndex,
  cardIsRead,
  cardLabelEntries,
  cardMatches,
  displayTagLabels,
  displayTagsFor,
  factsFor,
  labelClauseMatches,
  parsePack,
  validateConfig,
  validateDisplayTags,
  type BulkBrewConfig,
  type CardRecord,
  type DisplayTagDef,
  type DisplayTagsConfig,
  type LabelClause,
} from '@bulk-brew/core';
import { PACK_FILE } from './build.ts';
import { loadConfigDir } from './check-config.ts';
import { ROOT } from './corpus.ts';
import { table } from './labels-report.ts';

const PACK_PATH = path.join(ROOT, 'data', 'packs', PACK_FILE);
const TAGS_PATH = path.join(ROOT, 'config', 'display-tags.json');
const SUMMARY = path.join(ROOT, 'eval', 'display-tags-on-labels.md');
const VERDICTS = path.join(ROOT, 'eval', 'display-tags-on-labels.json');
const WORK = path.join(ROOT, 'data', 'review', 'display-tags');
const KEY = path.join(WORK, 'key.json');

const SAMPLE_SIZE = 30;
const SEED = 'display-tags-on-labels-1';
/** A tag moves when, in each one-sided group, "new is right" is at least this many times "old was right". */
const CLEAR_RATIO = 2;

/**
 * What each tag tells a player, as the judges read it: the tag's meaning in
 * plain words with the calls on what counts, never which side gave a card the
 * tag. A tag without an entry is judged by its description.
 */
const PURPOSES: Record<string, string> = {
  removal:
    'The card can get rid of an opponent\'s creature or other nonland permanent for good: destroying or exiling it, damage or -N/-N that kills it, putting it into or under its owner\'s library, making its controller sacrifice it, fighting it or having your creature deal damage to it, taking control of it for good, or an Aura that stops it from attacking and blocking or keeps it tapped. An answer limited to one color or one kind of permanent still counts. Does not count: returning it to its owner\'s hand or tapping it (that is "Control"), a "can\'t block" for one turn, an answer that holds only sometimes, destroying lands, damage only to players, a combat ability that only hurts a creature fighting this one, an answer only to tokens, anything that hits only your own things.',
  burn: 'The card deals damage directly with its own text: to creatures, planeswalkers, or players (Lightning Bolt, Pyroclasm, a creature that pings, an enchantment that deals damage to each opponent). Does not count: life loss that is not damage ("loses 2 life", draining), a creature dealing combat damage, a fight or a creature dealing damage equal to its power to another creature, damage only to you or your own things.',
  cardAdvantage:
    'The card gains you cards: you end up with more cards than it cost you. Counts: drawing two or more, a repeatable draw or card engine, returning a card you choose from your graveyard to your hand, searching your library for a nonland card to put into your hand, or exiling cards you may play. Does not count: a cantrip (draws one card once, on a spell or a creature), looting or rummaging (draw then discard), scry or surveil, looking at the top few cards and keeping one once, cycling or landcycling, searching for or returning a land, a draw every player gets alike, a card that only makes an opponent draw.',
  cardFlow:
    'The card moves cards through your hand without gaining any: it draws or puts into your hand one card for itself, once (a cantrip, also on a creature or a permanent that enters, dies, or is sacrificed, or a Clue made once), or swaps cards (looting: draw then discard; rummaging: discard then draw; connive), or looks at the top few cards and puts one into your hand once. Repeatable looting or rummaging counts. Does not count: gaining cards (drawing two or more, a repeatable draw, returning a card from your graveyard to your hand, searching for a nonland card), scry, surveil, or milling alone, cycling or landcycling, a draw every player gets alike, a card that only makes an opponent draw.',
  ramp: 'The card gives you more mana in the turns to come than your lands alone: a mana creature, a mana rock, an Aura on a land that adds mana, a card that puts extra lands onto the battlefield or lets you play extra lands, or a card that keeps making Treasure. Does not count: mana once (a ritual, a creature or artifact you sacrifice for mana once, a Treasure made once), a land itself, fetching a land to your hand, mana or lands every player gets alike.',
  evasion:
    'The creature is hard to block, or the card makes your creatures hard to block, for a turn or for good: flying, menace, "can\'t be blocked", "can\'t be blocked except by ...", landwalk (swampwalk, forestwalk, ...), fear, intimidate, shadow, skulk, horsemanship. Does not count: reach (it blocks flyers), first strike or trample, protection from a color, giving evasion only to an opponent\'s creatures, a card that only makes tokens that fly.',
  control:
    'The card slows the opponent down without destroying anything: it counters spells, taps or freezes opposing permanents ("doesn\'t untap"), returns them to their owner\'s hand or puts them on top of the library, or makes the opponent discard or lose cards from their hand. Does not count: destroying or exiling (that is "Removal"), a "can\'t block" for one turn, taking control, tapping, untapping, or returning your own things, discarding your own cards.',
  pump: 'The card makes your creatures bigger, for a turn (a combat trick) or for good (an anthem, an Aura, an Equipment, a lord), or gives them a combat keyword such as first strike, double strike, deathtouch, trample, or vigilance. Does not count: a creature that only makes itself bigger, +1/+1 counters (that is "+1/+1"), haste alone, protection such as hexproof or indestructible, flying or other evasion, shrinking an opponent\'s creature.',
  protection:
    'The card keeps your creatures or other permanents safe: hexproof, shroud, indestructible, protection from a color, ward, regeneration, phasing out, umbra armor, or preventing damage that would be dealt to them, for a turn or for good. Does not count: a creature that only protects itself, keeping you the player safe, a Fog that prevents all combat damage, a counterspell.',
  tokens:
    'The card makes creature tokens (once or again and again), keeps making other tokens such as Treasure, Clues, or Food turn after turn, or rewards having tokens. Amass counts (it makes an Army token). Does not count: one Treasure, Clue, or Food made once as a side effect, tokens made only for an opponent.',
  plusCounters:
    "The card puts +1/+1 counters on your creatures (itself included), spreads or proliferates them, or rewards creatures that have +1/+1 counters. Does not count: -1/-1 counters, other kinds of counters, counters on an opponent's creatures.",
  lifegain:
    'The card gains you life (lifelink counts, on the card or given to your creatures) or rewards gaining it. Does not count: life an opponent gains, paying or losing life.',
  sacrifice:
    'The card lets you sacrifice your own creatures or other permanents for value (a sacrifice outlet, an additional cost that sacrifices another permanent), or pays off when your creatures die. Does not count: a card that sacrifices only itself, a card that makes an opponent sacrifice (an edict), sacrificing a token the same card just made.',
  graveyard:
    "The card brings cards back from your graveyard (to your hand or onto the battlefield, the card itself included), or uses what is in your graveyard (counts it, casts from it, needs it full). Does not count: a card that only puts cards into your graveyard, exiling an opponent's graveyard.",
  mill: "The card puts cards from an opponent's library into their graveyard, also when every player mills. Does not count: milling only yourself, exiling cards from the top of a library.",
  tutor:
    'The card searches your library for a card you choose, other than only a land, and puts it into your hand, onto the battlefield, or on top of your library. Does not count: searching only for a land, looking at the top few cards.',
  blink:
    "The card exiles a creature or other permanent you control and returns it to the battlefield, so its enter effects happen again. Does not count: exiling something for good, returning something to its owner's hand, a Saga or other card that exiles itself and comes back transformed.",
};

type Group = 'tags' | 'labels';
type Answer = 'yes' | 'no' | 'arguable';

interface JudgedCard {
  name: string;
  group: Group;
  answer: Answer;
  why: string;
}

interface TagVerdicts {
  /** The tag's own sample seed, when it was judged again with a fresh one. */
  seed?: string;
  /** "labels" when the tag moved, "tags" when it stays; `why` says why. */
  decision: 'labels' | 'tags';
  why: string;
  /** For a tag left on tags: the label clauses it was judged with. */
  candidate?: LabelClause[];
  /** By oracle id. */
  cards: Record<string, JudgedCard>;
}

interface VerdictFile {
  seed: string;
  sampleSize: number;
  /** The data version the samples were drawn from. */
  dataVersion: string;
  tags: Record<string, TagVerdicts>;
}

const isBulk = (c: CardRecord) => c.rarity === 'common' || c.rarity === 'uncommon';
/** Each tag's seed: its own, else the file's. Set by main before anything is drawn. */
const seeds = new Map<string, string>();
const seedOf = (tag: string) => seeds.get(tag) ?? SEED;
const rank = (tag: string, id: string, salt = '') =>
  createHash('sha256')
    .update(`${seedOf(tag)}|${tag}|${id}${salt}`)
    .digest('hex');
const arg = (name: string) => process.argv.includes(`--${name}`);
/** The value after `--name`, if given. */
const option = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};

interface Split {
  tag: DisplayTagDef;
  both: CardRecord[];
  /** Of `both`, cards a role or style gives the tag on either side. */
  credited: CardRecord[];
  /** Of `both`, cards whose labels miss the tag and an unread sentence keeps it from the tags. */
  fallback: CardRecord[];
  tags: CardRecord[];
  labels: CardRecord[];
}

function splitTag(
  cards: CardRecord[],
  tag: DisplayTagDef,
  clauses: LabelClause[],
  index: CardIndex,
  config: BulkBrewConfig,
): Split {
  const s: Split = { tag, both: [], credited: [], fallback: [], tags: [], labels: [] };
  // The tag on each side, alone: roles and styles alike, then its matcher or its label clauses.
  const credits: DisplayTagDef = {
    id: tag.id,
    label: tag.label,
    description: tag.description,
    ...(tag.roles ? { roles: tag.roles } : {}),
    ...(tag.styles ? { styles: tag.styles } : {}),
  };
  const match = tag.match!;
  const onTags: DisplayTagsConfig = { version: '', tags: [{ ...credits, match }] };
  const onLabels: DisplayTagsConfig = {
    version: '',
    tags: [{ ...credits, match, labels: clauses }],
  };
  const bare: DisplayTagsConfig = { version: '', tags: [credits] };
  for (const card of cards) {
    const facts = factsFor(index, config, card);
    const t = displayTagsFor(card, facts, onTags, config).length > 0;
    const l = displayTagsFor(card, facts, onLabels, config).length > 0;
    if (t && l) {
      s.both.push(card);
      if (displayTagsFor(card, facts, bare, config).length) s.credited.push(card);
      else if (!clauses.some((c) => labelClauseMatches(card, c)) && cardMatches(card, match))
        s.fallback.push(card);
    } else if (t) s.tags.push(card);
    else if (l) s.labels.push(card);
  }
  return s;
}

/** The seeded sample of a one-sided group: commons and uncommons first, then by hash. */
function sample(tag: string, group: CardRecord[]): CardRecord[] {
  return [...group]
    .sort(
      (a, b) =>
        Number(isBulk(b)) - Number(isBulk(a)) || (rank(tag, a.id) < rank(tag, b.id) ? -1 : 1),
    )
    .slice(0, SAMPLE_SIZE);
}

/** A card as a judge reads it: name, cost, type, stats, and text, face by face. */
function cardText(c: CardRecord): string {
  const faces = c.faces?.length ? c.faces : [c];
  return faces
    .map((f) => {
      const stats =
        f.power !== undefined
          ? ` (${f.power}/${f.toughness})`
          : f.loyalty !== undefined
            ? ` (loyalty ${f.loyalty})`
            : '';
      return [
        `- Name: ${f.name}`,
        `- Cost: ${f.manaCost || 'none'}`,
        `- Type: ${f.typeLine}${stats}`,
        `- Text: ${(f.text ?? '').replace(/\n/g, ' / ') || '(none)'}`,
      ].join('\n');
    })
    .join('\n- Other face:\n');
}

function loadVerdicts(): VerdictFile | undefined {
  return existsSync(VERDICTS)
    ? (JSON.parse(readFileSync(VERDICTS, 'utf8')) as VerdictFile)
    : undefined;
}

interface Tally {
  sampled: number;
  judged: number;
  newRight: number;
  oldRight: number;
  arguable: number;
}

/** How a group's judged sample came out: a yes on a tags-only card says the tags were right. */
function tally(tag: string, group: Group, cards: CardRecord[], v: VerdictFile | undefined): Tally {
  const t: Tally = { sampled: cards.length, judged: 0, newRight: 0, oldRight: 0, arguable: 0 };
  for (const c of cards) {
    const j = v?.tags[tag]?.cards[c.id];
    if (!j || j.group !== group) continue;
    t.judged++;
    if (j.answer === 'arguable') t.arguable++;
    else if ((j.answer === 'yes') === (group === 'labels')) t.newRight++;
    else t.oldRight++;
  }
  return t;
}

/** "Clearly more often": in each group with cards, new right at least CLEAR_RATIO times old right. */
function passes(ts: Tally[]): boolean | undefined {
  const judged = ts.filter((t) => t.sampled > 0);
  if (judged.some((t) => t.judged < t.sampled)) return undefined;
  return judged.every((t) => t.newRight >= CLEAR_RATIO * t.oldRight && t.newRight > 0);
}

interface Drawn {
  split: Split;
  tags: CardRecord[];
  labels: CardRecord[];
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
  const display = JSON.parse(readFileSync(TAGS_PATH, 'utf8')) as DisplayTagsConfig;
  const problems = [...validateConfig(config), ...validateDisplayTags(display, config)];
  if (problems.length) {
    console.error('config problems:', problems);
    return 1;
  }
  const verdicts = loadVerdicts();
  for (const [id, v] of Object.entries(verdicts?.tags ?? {})) if (v.seed) seeds.set(id, v.seed);
  // A fresh seed for the tags named: their packets, and on --collect their answers, use it.
  const only = option('tags')?.split(',');
  const fresh = option('seed');
  if (fresh) for (const id of only ?? []) seeds.set(id, fresh);
  // Collecting reads the answers to the packets as they were drawn.
  if (arg('collect') && existsSync(KEY))
    for (const [id, seed] of Object.entries(
      (JSON.parse(readFileSync(KEY, 'utf8')) as { seeds?: Record<string, string> }).seeds ?? {},
    ))
      seeds.set(id, seed);
  const cards = pack.cards.filter((c) => !c.unset && cardIsRead(c));
  const splits: Drawn[] = [];
  for (const tag of display.tags) {
    const clauses = displayTagLabels(tag, config) ?? verdicts?.tags[tag.id]?.candidate;
    if (!clauses || !tag.match) continue;
    const split = splitTag(cards, tag, clauses, index, config);
    splits.push({ split, tags: sample(tag.id, split.tags), labels: sample(tag.id, split.labels) });
  }

  const chosen = only ? splits.filter((s) => only.includes(s.split.tag.id)) : splits;
  if (arg('packets'))
    return writePackets(chosen, index.dataVersion, arg('unjudged') ? verdicts : undefined);
  if (arg('collect')) return collect(splits, index.dataVersion, verdicts);

  const out: string[] = [
    '# Display tags on labels',
    '',
    `Written by \`npm run display-tags:compare\` from \`config/display-tags.json\` version ${display.version} on data ${index.dataVersion}. Each display tag's label clauses (\`config/README.md\`, "display-tags.json") against its tag matcher, over every card of the labelled pack outside the Un-sets. Both sides count the tag's roles and styles alike ("by a role or style"). "Labels" is the tag as the app reads it: a card the labeller did not read whole keeps the tag its matcher gives and its labels miss ("by fallback"). Bulk is commons and uncommons.`,
    '',
    '## Cards per tag',
    '',
    table(
      [
        'Tag',
        'Both',
        'Of them by a role or style',
        'Of them by fallback',
        'Tags only',
        'Labels only',
        'Bulk both',
        'Bulk tags only',
        'Bulk labels only',
      ],
      splits.map(({ split: s }) => [
        s.tag.label,
        s.both.length,
        s.credited.length,
        s.fallback.length,
        s.tags.length,
        s.labels.length,
        s.both.filter(isBulk).length,
        s.tags.filter(isBulk).length,
        s.labels.filter(isBulk).length,
      ]),
    ),
    '',
    '## Verdicts',
    '',
    `Each one-sided group got a seeded sample of up to ${SAMPLE_SIZE} cards, commons and uncommons first (\`${SEED}\`, or the tag's own seed where it was judged again: ${
      splits
        .filter((s) => seeds.has(s.split.tag.id))
        .map((s) => `${s.split.tag.label} \`${seedOf(s.split.tag.id)}\``)
        .join(', ') || 'none'
    }). A fresh judge per tag read each card's printed text against what the tag is meant to tell a player (below), without knowing which side gave it the tag, and answered whether the card should show it: yes, no, or arguable. On a tags-only card a no means the new reading is right and a yes that the old one was; on a labels-only card the other way round. A tag moves to labels when, in each group with cards, "new right" is at least ${CLEAR_RATIO} times "old right" (and above 0). The answers, with a reason for each, are in \`eval/display-tags-on-labels.json\`.`,
    '',
  ];
  const rows: (string | number)[][] = [];
  const notes: string[] = [];
  let bad = 0;
  for (const s of splits) {
    const id = s.split.tag.id;
    const name = s.split.tag.label;
    const t = tally(id, 'tags', s.tags, verdicts);
    const l = tally(id, 'labels', s.labels, verdicts);
    const pass = passes([t, l]);
    const v = verdicts?.tags[id];
    const now = displayTagLabels(s.split.tag, config) ? 'labels' : 'tags';
    for (const [g, x] of [
      ['tags only', t],
      ['labels only', l],
    ] as const)
      rows.push([
        name,
        g,
        x.sampled,
        x.judged,
        x.newRight,
        x.oldRight,
        x.arguable,
        pass === undefined ? 'not judged' : pass ? 'passes' : 'fails',
        now,
      ]);
    if (now === 'labels' && pass === false) {
      bad++;
      console.error(`${id}: on labels in display-tags.json, but its sample fails`);
    }
    if (v) notes.push(`- **${name}** (${now}): ${v.why}`);
    const old = [...s.tags, ...s.labels]
      .map((c) => ({ c, j: v?.cards[c.id] }))
      .filter(
        ({ j }) => j && j.answer !== 'arguable' && (j.answer === 'yes') !== (j.group === 'labels'),
      );
    if (old.length)
      notes.push(
        `  Old was right on: ${old.map(({ c, j }) => `${c.name} (${j!.group} only: ${j!.why})`).join('; ')}.`,
      );
  }
  // Tags with no clauses to compare: the verdict file says why they stay where they are.
  for (const tag of display.tags) {
    const v = verdicts?.tags[tag.id];
    if (v && !splits.some((s) => s.split.tag.id === tag.id))
      notes.push(`- **${tag.label}** (tags, not compared): ${v.why}`);
  }
  out.push(
    table(
      [
        'Tag',
        'Group',
        'Sampled',
        'Judged',
        'New right',
        'Old right',
        'Arguable',
        'Rule',
        'display-tags.json',
      ],
      rows,
    ),
    '',
    '## Decisions',
    '',
    ...notes,
    '',
    '## What the judges read',
    '',
    ...splits.map(
      ({ split: s }) => `- **${s.tag.label}**: ${PURPOSES[s.tag.id] ?? s.tag.description}`,
    ),
    '',
  );
  writeFileSync(SUMMARY, out.join('\n'));
  console.log(`wrote ${path.relative(ROOT, SUMMARY)}`);

  // Every sampled card with its labels and answer, for reading (not committed).
  mkdirSync(WORK, { recursive: true });
  const list: string[] = ['# Display tags on labels: samples', ''];
  for (const s of splits) {
    list.push(`## ${s.split.tag.label}`, '');
    for (const [g, cs] of [
      ['tags', s.tags],
      ['labels', s.labels],
    ] as const) {
      list.push(
        `### ${g} only (${cs.length} of ${g === 'tags' ? s.split.tags.length : s.split.labels.length})`,
        '',
      );
      for (const c of cs) {
        const j = verdicts?.tags[s.split.tag.id]?.cards[c.id];
        list.push(
          `- ${c.name} [${c.rarity}] ${j ? `${j.answer}: ${j.why}` : 'not judged'}`,
          `  text: ${c.text.replace(/\n/g, ' / ')}`,
          `  labels: ${JSON.stringify(cardLabelEntries(c))} unread ${c.unread ?? 0}`,
          `  tags: ${c.tags.join(' ')}`,
        );
      }
      list.push('');
    }
  }
  writeFileSync(path.join(WORK, 'compare.md'), list.join('\n'));
  return bad ? 1 : 0;
}

/**
 * One blind packet per tag: what it tells a player and its sampled cards in a seeded order,
 * with a key apart. Given the verdicts, only the sampled cards they have no answer for.
 */
function writePackets(splits: Drawn[], dataVersion: string, judged: VerdictFile | undefined) {
  const dir = path.join(WORK, 'packets');
  mkdirSync(dir, { recursive: true });
  mkdirSync(path.join(WORK, 'answers'), { recursive: true });
  const key: Record<string, Record<string, { id: string; group: Group }>> = {};
  for (const s of splits) {
    const id = s.split.tag.id;
    const answered = judged?.tags[id]?.cards ?? {};
    const items = [
      ...s.tags.map((c) => ({ c, group: 'tags' as Group })),
      ...s.labels.map((c) => ({ c, group: 'labels' as Group })),
    ]
      .filter(({ c, group }) => answered[c.id]?.group !== group)
      .sort((a, b) => (rank(id, a.c.id, ':order') < rank(id, b.c.id, ':order') ? -1 : 1));
    if (!items.length) continue;
    key[id] = {};
    const label = s.split.tag.label;
    const body: string[] = [
      `# Should each card show the tag "${label}"?`,
      '',
      `The app shows short tags on cards in a player's bulk list and lets them filter by them. What "${label}" is meant to tell a player looking at a card: ${PURPOSES[id] ?? s.split.tag.description}`,
      '',
      `Read each card below by its printed text and the meaning above, nothing else, and decide whether the card should show the tag "${label}": would a player looking for "${label}" cards want to find it? Answer "yes", "no", or "arguable" (reasonable players would split, or it depends on something the meaning does not settle), with one short reason in plain words.`,
      '',
      `Write your answers as JSON to \`data/review/display-tags/answers/${id}.json\`, an object keyed by card number: \`{ "1": { "answer": "yes", "why": "..." }, ... }\`, one entry for every card. Read no other file.`,
      '',
    ];
    items.forEach(({ c, group }, i) => {
      const n = String(i + 1);
      key[id]![n] = { id: c.id, group };
      body.push(`## Card ${n}`, '', cardText(c), '');
    });
    writeFileSync(path.join(dir, `${id}.md`), body.join('\n'));
  }
  const tagSeeds = Object.fromEntries(Object.keys(key).map((id) => [id, seedOf(id)]));
  writeFileSync(
    KEY,
    JSON.stringify({ seed: SEED, seeds: tagSeeds, dataVersion, key }, null, 2) + '\n',
  );
  console.log(`wrote ${Object.keys(key).length} packets to ${path.relative(ROOT, dir)}`);
  return 0;
}

/**
 * Merge the judges' answers into the verdict file, keeping each tag's decision and candidate.
 * A tag whose packet was drawn with a new seed starts over with its new answers alone.
 */
function collect(splits: Drawn[], dataVersion: string, old: VerdictFile | undefined): number {
  const keyFile = JSON.parse(readFileSync(KEY, 'utf8')) as {
    seeds?: Record<string, string>;
    key: Record<string, Record<string, { id: string; group: Group }>>;
  };
  const out: VerdictFile = {
    seed: SEED,
    sampleSize: SAMPLE_SIZE,
    dataVersion,
    tags: { ...(old?.tags ?? {}) },
  };
  let missing = 0;
  for (const s of splits) {
    const id = s.split.tag.id;
    const file = path.join(WORK, 'answers', `${id}.json`);
    const key = keyFile.key[id];
    if (!key || !existsSync(file)) continue;
    const answers = JSON.parse(readFileSync(file, 'utf8')) as Record<
      string,
      { answer: Answer; why: string }
    >;
    const prev = out.tags[id];
    const seed = keyFile.seeds?.[id] ?? SEED;
    const reseeded = seed !== (prev?.seed ?? SEED);
    const tag: TagVerdicts = {
      ...(seed !== SEED ? { seed } : {}),
      decision: prev?.decision ?? 'labels',
      why: prev?.why ?? '',
      cards: reseeded ? {} : { ...(prev?.cards ?? {}) },
      ...(prev?.candidate ? { candidate: prev.candidate } : {}),
    };
    const names = new Map([...s.tags, ...s.labels].map((c) => [c.id, c.name]));
    for (const [n, { id: cardId, group }] of Object.entries(key)) {
      const a = answers[n];
      if (!a || !['yes', 'no', 'arguable'].includes(a.answer)) {
        missing++;
        console.error(`${id} card ${n}: no valid answer`);
        continue;
      }
      tag.cards[cardId] = {
        name: names.get(cardId) ?? cardId,
        group,
        answer: a.answer,
        why: a.why,
      };
    }
    out.tags[id] = tag;
  }
  writeFileSync(VERDICTS, JSON.stringify(out, null, 2) + '\n');
  console.log(
    `wrote ${path.relative(ROOT, VERDICTS)}${missing ? `, ${missing} answers missing` : ''}`,
  );
  return missing ? 1 : 0;
}

process.exitCode = main();
