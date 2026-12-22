// Roles on the labeller's reading against roles on tags (config/roles.json,
// packages/core/src/roles.ts). For each role with label clauses, every card
// of the labelled pack falls on one side: both, tags only, or labels only
// (labels as a deck reads them: a card the labeller did not read whole keeps
// the tags' roles its labels miss). Each one-sided group gets a seeded sample
// of SAMPLE_SIZE cards, commons and uncommons first, judged blind against the
// role's purpose: does the card have the role? A yes on a tags-only card says
// the tags were right; a no says the labels are. The answers live in
// eval/roles-on-labels.json; the tables go to eval/roles-on-labels.md.
//
// Usage: npm run roles:compare                 counts and verdicts into eval/roles-on-labels.md
//        npm run roles:compare -- --packets    blind packets for the judges in data/review/roles/
//        npm run roles:compare -- --collect    the judges' answers into eval/roles-on-labels.json
// With --packets: --roles a,b writes only those roles; --seed s draws them a fresh sample with
// that seed, whose answers replace the role's old ones on --collect; --unjudged packs only the
// sampled cards no judge has answered yet (after a reading change moved the sample).
// A role left on tags keeps the clauses it was judged with as `candidate` in the verdict file.

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  CardIndex,
  cardIsRead,
  cardLabelEntries,
  cardMatches,
  cardReadWhole,
  labelClauseMatches,
  parsePack,
  validateConfig,
  type BulkBrewConfig,
  type CardRecord,
  type LabelClause,
  type RoleDef,
} from '@bulk-brew/core';
import { PACK_FILE } from './build.ts';
import { loadConfigDir } from './check-config.ts';
import { ROOT } from './corpus.ts';
import { table } from './labels-report.ts';

const PACK_PATH = path.join(ROOT, 'data', 'packs', PACK_FILE);
const SUMMARY = path.join(ROOT, 'eval', 'roles-on-labels.md');
const VERDICTS = path.join(ROOT, 'eval', 'roles-on-labels.json');
const WORK = path.join(ROOT, 'data', 'review', 'roles');
const KEY = path.join(WORK, 'key.json');

export const SAMPLE_SIZE = 30;
const SEED = 'roles-on-labels-1';
/** A role moves when, in each one-sided group, "new is right" is at least this many times "old was right". */
export const CLEAR_RATIO = 2;

/**
 * What each role is for, as the judges read it: the role's description in
 * roles.json with the owner's calls on what counts (PLAN-labeller.md and
 * docs/guides/labels.md), never which side gave a card the role.
 */
export const PURPOSES: Record<string, string> = {
  removal:
    'Answers one opposing creature for good. Counts: destroying or exiling it, putting it into or under its library, damage or -N/-N that kills it, a fight or a "deals damage equal to its power" (they need a creature of your own), making its controller sacrifice a creature (also when you sacrifice one too), an Aura that stops it attacking and blocking or keeps it tapped for good, and taking control of it for good. Does not count: bounce, tapping, or a steal for one turn (tempo); an answer limited to one color or to a narrow kind of creature (only flyers, only red, only Walls, only tokens); a combat ability that only hurts a creature fighting this one; answers only to artifacts, enchantments, lands, or planeswalkers; damage only to players; a sweeper that hits every creature (its own role); anything that can only hit your own creatures.',
  sweeper:
    'Clears several creatures at once: destroys, exiles, damages, or shrinks every creature, every creature an opponent controls, or every creature of a broad group (attacking creatures, creatures with power 2 or less). It counts whether or not it also hits yours. Does not count: one that hits only your own creatures; one limited to one color, to flyers, to tokens, to one creature type, or to creatures with one name; one that hits only creatures fighting this one; edicts (each player sacrifices); answers only to artifacts, enchantments, or lands; one creature at a time.',
  cardAdvantage:
    'Gains you cards: you end up with more cards than it cost you. Counts: drawing two or more, a repeatable draw or card engine, returning a card you choose from your graveyard to your hand, searching your library for a nonland card you choose, or exiling cards you may play. Does not count: a cantrip (draws one card once, on a spell or a creature), looting or rummaging (draw then discard), scry or surveil, looking at the top cards and keeping one once, cycling or landcycling, searching for or returning a land, or a draw every player gets alike.',
  cardFlow:
    'Moves cards through your hand without gaining any: it draws or puts into your hand one card for itself, once (a cantrip, also on a creature or a permanent entering), or swaps cards (looting: draw then discard; rummaging: discard then draw), or looks at the top few cards and puts one into your hand once. Repeatable looting or rummaging counts. Does not count: gaining cards (drawing two or more, a repeatable draw, returning a card from your graveyard to your hand, searching for a nonland card), which is card advantage; scry, surveil, or milling alone; cycling or landcycling; a draw every player gets alike; a card that only makes an opponent draw.',
  cheapInteraction:
    'A noncreature card costing two mana or less that answers a play or swings combat: removal, a fight, a bounce, a tap or freeze, a "can\'t block" for a turn, a counterspell, an edict, an Aura that stops a creature, or an instant that pumps, grows, or protects your creature (a combat trick). Does not count: a creature or a land; anything costing three or more; an answer limited to one color or to a narrow kind (a hoser); answers only to artifacts, enchantments, or lands; an Aura or Equipment that pumps your own creature; something that only hurts players.',
  ramp: 'Lasting extra mana from a nonland card costing three or less: a mana creature, a mana rock, an Aura on a land that adds mana, or a spell or ability that puts an extra land onto the battlefield. Mana you may spend only on creature spells counts. Does not count: one-shot mana (rituals, a Treasure made once), mana you may spend only on other narrow things (artifacts, instants and sorceries, abilities), an extra land drop, mana or lands every player gets alike, or a land.',
};

type Group = 'tags' | 'labels';
type Answer = 'yes' | 'no' | 'arguable';

export interface JudgedCard {
  name: string;
  group: Group;
  answer: Answer;
  why: string;
}

export interface RoleVerdicts {
  /** The role's own sample seed, when it was judged again with a fresh one. */
  seed?: string;
  /** "labels" when the role moved, "tags" when it stays; `why` says why. */
  decision: 'labels' | 'tags';
  why: string;
  /** For a role left on tags: the label clauses it was judged with. */
  candidate?: LabelClause[];
  /** By oracle id. */
  cards: Record<string, JudgedCard>;
}

export interface VerdictFile {
  seed: string;
  sampleSize: number;
  /** The data version the samples were drawn from. */
  dataVersion: string;
  roles: Record<string, RoleVerdicts>;
}

const isBulk = (c: CardRecord) => c.rarity === 'common' || c.rarity === 'uncommon';
/** Each role's seed: its own, else the file's. Set by main before anything is drawn. */
const seeds = new Map<string, string>();
const seedOf = (role: string) => seeds.get(role) ?? SEED;
const rank = (role: string, id: string, salt = '') =>
  createHash('sha256')
    .update(`${seedOf(role)}|${role}|${id}${salt}`)
    .digest('hex');
const arg = (name: string) => process.argv.includes(`--${name}`);
/** The value after `--name`, if given. */
const option = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};

/** The label clauses a role is compared with: its own, or the candidate it was judged with. */
function clausesOf(role: RoleDef, verdicts: VerdictFile | undefined): LabelClause[] | undefined {
  return role.labels ?? verdicts?.roles[role.id]?.candidate;
}

interface Split {
  role: RoleDef;
  both: CardRecord[];
  /** Of `both`, cards whose labels miss the role and an unread sentence keeps it from the tags. */
  fallback: CardRecord[];
  tags: CardRecord[];
  labels: CardRecord[];
}

function splitRole(cards: CardRecord[], role: RoleDef, clauses: LabelClause[]): Split {
  const s: Split = { role, both: [], fallback: [], tags: [], labels: [] };
  for (const card of cards) {
    const t = cardMatches(card, role.match);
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

/** The seeded sample of a one-sided group: commons and uncommons first, then by hash. */
function sample(role: string, group: CardRecord[]): CardRecord[] {
  return [...group]
    .sort(
      (a, b) =>
        Number(isBulk(b)) - Number(isBulk(a)) || (rank(role, a.id) < rank(role, b.id) ? -1 : 1),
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
function tally(role: string, group: Group, cards: CardRecord[], v: VerdictFile | undefined): Tally {
  const t: Tally = { sampled: cards.length, judged: 0, newRight: 0, oldRight: 0, arguable: 0 };
  for (const c of cards) {
    const j = v?.roles[role]?.cards[c.id];
    if (!j || j.group !== group) continue;
    t.judged++;
    if (j.answer === 'arguable') t.arguable++;
    else if ((j.answer === 'yes') === (group === 'labels')) t.newRight++;
    else t.oldRight++;
  }
  return t;
}

/** "Clearly outweighs": in each group with a judged sample, new right at least CLEAR_RATIO times old right. */
function passes(ts: Tally[]): boolean | undefined {
  const judged = ts.filter((t) => t.sampled > 0);
  if (judged.some((t) => t.judged < t.sampled)) return undefined;
  return judged.every((t) => t.newRight >= CLEAR_RATIO * t.oldRight && t.newRight > 0);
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
  const verdicts = loadVerdicts();
  for (const [id, v] of Object.entries(verdicts?.roles ?? {})) if (v.seed) seeds.set(id, v.seed);
  // A fresh seed for the roles named: their packets, and on --collect their answers, use it.
  const only = option('roles')?.split(',');
  const fresh = option('seed');
  if (fresh) for (const id of only ?? []) seeds.set(id, fresh);
  // Collecting reads the answers to the packets as they were drawn.
  if (arg('collect') && existsSync(KEY))
    for (const [id, seed] of Object.entries(
      (JSON.parse(readFileSync(KEY, 'utf8')) as { seeds?: Record<string, string> }).seeds ?? {},
    ))
      seeds.set(id, seed);
  const cards = pack.cards.filter((c) => !c.unset && cardIsRead(c));
  const splits: { split: Split; tags: CardRecord[]; labels: CardRecord[] }[] = [];
  for (const role of config.roles.roles) {
    const clauses = clausesOf(role, verdicts);
    if (!clauses) continue;
    const split = splitRole(cards, role, clauses);
    splits.push({
      split,
      tags: sample(role.id, split.tags),
      labels: sample(role.id, split.labels),
    });
  }

  const chosen = only ? splits.filter((s) => only.includes(s.split.role.id)) : splits;
  if (arg('packets'))
    return writePackets(chosen, index.dataVersion, arg('unjudged') ? verdicts : undefined);
  if (arg('collect')) return collect(splits, index.dataVersion, verdicts);

  const out: string[] = [
    '# Roles on labels',
    '',
    `Written by \`npm run roles:compare\` from \`config/roles.json\` version ${config.roles.version} on data ${index.dataVersion}. Each role's label clauses (\`config/README.md\`, "roles.json") against its tag matchers, over every card of the labelled pack outside the Un-sets. "Labels" is the role as a deck reads it: a card the labeller did not read whole keeps the roles its tags give and its labels miss ("by fallback"). Bulk is commons and uncommons.`,
    '',
    '## Cards per role',
    '',
    table(
      [
        'Role',
        'Both',
        'Of them by fallback',
        'Tags only',
        'Labels only',
        'Bulk both',
        'Bulk tags only',
        'Bulk labels only',
      ],
      splits.map(({ split: s }) => [
        s.role.id,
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
    '## Verdicts',
    '',
    `Each one-sided group got a seeded sample of up to ${SAMPLE_SIZE} cards, commons and uncommons first (\`${SEED}\`, or the role's own seed where it was judged again: ${
      splits
        .filter((s) => seeds.has(s.split.role.id))
        .map((s) => `${s.split.role.id} \`${seedOf(s.split.role.id)}\``)
        .join(', ') || 'none'
    }). A fresh judge per role read each card's printed text against the role's purpose below, without knowing which side gave it the role, and answered yes, no, or arguable. On a tags-only card a no means the new reading is right and a yes that the old one was; on a labels-only card the other way round. A role moves to labels when, in each group with cards, "new right" is at least ${CLEAR_RATIO} times "old right" (and above 0). The answers, with a reason for each, are in \`eval/roles-on-labels.json\`.`,
    '',
  ];
  const rows: (string | number)[][] = [];
  const notes: string[] = [];
  let bad = 0;
  for (const s of splits) {
    const id = s.split.role.id;
    const t = tally(id, 'tags', s.tags, verdicts);
    const l = tally(id, 'labels', s.labels, verdicts);
    const pass = passes([t, l]);
    const v = verdicts?.roles[id];
    const now = s.split.role.labels ? 'labels' : 'tags';
    for (const [g, x] of [
      ['tags only', t],
      ['labels only', l],
    ] as const)
      rows.push([
        id,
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
      console.error(`${id}: on labels in roles.json, but its sample fails`);
    }
    if (v) notes.push(`- **${id}** (${now}): ${v.why}`);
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
  // Roles with no label clauses to compare: the verdict file says why they stay on tags.
  for (const role of config.roles.roles) {
    const v = verdicts?.roles[role.id];
    if (v && !splits.some((s) => s.split.role.id === role.id))
      notes.push(`- **${role.id}** (tags, not compared): ${v.why}`);
  }
  out.push(
    table(
      [
        'Role',
        'Group',
        'Sampled',
        'Judged',
        'New right',
        'Old right',
        'Arguable',
        'Rule',
        'Roles.json',
      ],
      rows,
    ),
    '',
    '## Decisions',
    '',
    ...notes,
    '',
    '## Purposes the judges read',
    '',
    ...splits.map(
      ({ split: s }) => `- **${s.role.id}**: ${PURPOSES[s.role.id] ?? s.role.description}`,
    ),
    '',
  );
  writeFileSync(SUMMARY, out.join('\n'));
  console.log(`wrote ${path.relative(ROOT, SUMMARY)}`);

  // Every sampled card with its labels and answer, for reading (not committed).
  mkdirSync(WORK, { recursive: true });
  const list: string[] = ['# Roles on labels: samples', ''];
  for (const s of splits) {
    list.push(`## ${s.split.role.id}`, '');
    for (const [g, cs] of [
      ['tags', s.tags],
      ['labels', s.labels],
    ] as const) {
      list.push(
        `### ${g} only (${cs.length} of ${g === 'tags' ? s.split.tags.length : s.split.labels.length})`,
        '',
      );
      for (const c of cs) {
        const j = verdicts?.roles[s.split.role.id]?.cards[c.id];
        list.push(
          `- ${c.name} [${c.rarity}] ${j ? `${j.answer}: ${j.why}` : 'not judged'}`,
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
 * One blind packet per role: its purpose and its sampled cards in a seeded order, with a key
 * apart. Given the verdicts, only the sampled cards they have no answer for.
 */
function writePackets(
  splits: { split: Split; tags: CardRecord[]; labels: CardRecord[] }[],
  dataVersion: string,
  judged: VerdictFile | undefined,
): number {
  const dir = path.join(WORK, 'packets');
  mkdirSync(dir, { recursive: true });
  mkdirSync(path.join(WORK, 'answers'), { recursive: true });
  const key: Record<string, Record<string, { id: string; group: Group }>> = {};
  for (const s of splits) {
    const id = s.split.role.id;
    const answered = judged?.roles[id]?.cards ?? {};
    const items = [
      ...s.tags.map((c) => ({ c, group: 'tags' as Group })),
      ...s.labels.map((c) => ({ c, group: 'labels' as Group })),
    ]
      .filter(({ c, group }) => answered[c.id]?.group !== group)
      .sort((a, b) => (rank(id, a.c.id, ':order') < rank(id, b.c.id, ':order') ? -1 : 1));
    if (!items.length) continue;
    key[id] = {};
    const label = s.split.role.label;
    const body: string[] = [
      `# Does each card have the role "${label}"?`,
      '',
      `The role's purpose: ${PURPOSES[id] ?? s.split.role.description}`,
      '',
      'Read each card below by its printed text and the purpose above, nothing else: what the card does in a typical game in a deck of its colors, in a 60-card or Commander deck. For each card answer "yes" (it has the role), "no" (it does not), or "arguable" (reasonable players would split, or it depends on something the purpose does not settle), with one short reason in plain words.',
      '',
      `Write your answers as JSON to \`data/review/roles/answers/${id}.json\`, an object keyed by card number: \`{ "1": { "answer": "yes", "why": "..." }, ... }\`, one entry for every card. Read no other file.`,
      '',
    ];
    items.forEach(({ c, group }, i) => {
      const n = String(i + 1);
      key[id]![n] = { id: c.id, group };
      body.push(`## Card ${n}`, '', cardText(c), '');
    });
    writeFileSync(path.join(dir, `${id}.md`), body.join('\n'));
  }
  const roleSeeds = Object.fromEntries(Object.keys(key).map((id) => [id, seedOf(id)]));
  writeFileSync(
    KEY,
    JSON.stringify({ seed: SEED, seeds: roleSeeds, dataVersion, key }, null, 2) + '\n',
  );
  console.log(`wrote ${Object.keys(key).length} packets to ${path.relative(ROOT, dir)}`);
  return 0;
}

/**
 * Merge the judges' answers into the verdict file, keeping each role's decision and candidate.
 * A role whose packet was drawn with a new seed starts over with its new answers alone.
 */
function collect(
  splits: { split: Split; tags: CardRecord[]; labels: CardRecord[] }[],
  dataVersion: string,
  old: VerdictFile | undefined,
): number {
  const keyFile = JSON.parse(readFileSync(KEY, 'utf8')) as {
    seeds?: Record<string, string>;
    key: Record<string, Record<string, { id: string; group: Group }>>;
  };
  const out: VerdictFile = {
    seed: SEED,
    sampleSize: SAMPLE_SIZE,
    dataVersion,
    roles: { ...(old?.roles ?? {}) },
  };
  let missing = 0;
  for (const s of splits) {
    const id = s.split.role.id;
    const file = path.join(WORK, 'answers', `${id}.json`);
    const key = keyFile.key[id];
    if (!key || !existsSync(file)) continue;
    const answers = JSON.parse(readFileSync(file, 'utf8')) as Record<
      string,
      { answer: Answer; why: string }
    >;
    const prev = out.roles[id];
    const seed = keyFile.seeds?.[id] ?? SEED;
    const reseeded = seed !== (prev?.seed ?? SEED);
    const role: RoleVerdicts = {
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
      role.cards[cardId] = {
        name: names.get(cardId) ?? cardId,
        group,
        answer: a.answer,
        why: a.why,
      };
    }
    out.roles[id] = role;
  }
  writeFileSync(VERDICTS, JSON.stringify(out, null, 2) + '\n');
  console.log(
    `wrote ${path.relative(ROOT, VERDICTS)}${missing ? `, ${missing} answers missing` : ''}`,
  );
  return missing ? 1 : 0;
}

process.exitCode = main();
