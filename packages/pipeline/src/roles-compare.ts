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

import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  CardIndex,
  cardIsRead,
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
const SUMMARY = path.join(ROOT, 'eval', 'roles-on-labels.md');
const SEED = 'roles-on-labels-1';
const check = new LabelCheck({
  seed: SEED,
  verdicts: path.join(ROOT, 'eval', 'roles-on-labels.json'),
  work: path.join(ROOT, 'data', 'review', 'roles'),
  field: 'roles',
  answers: 'data/review/roles/answers',
});

/**
 * What each role is for, as the judges read it: the role's description in
 * roles.json with the owner's calls on what counts (SPEC.md, "Roles on labels",
 * and docs/guides/labels.md), never which side gave a card the role.
 */
export const PURPOSES: Record<string, string> = {
  removal:
    'Answers one opposing creature for good. Counts: destroying or exiling it, putting it into or under its library, damage or -N/-N that kills it, a fight or a "deals damage equal to its power" (they need a creature of your own), making its controller sacrifice a creature (also when you sacrifice one too), an Aura that stops it attacking and blocking or keeps it tapped for good, an Aura that makes it a small creature for good (base power and toughness 1/1 or 0/4, say; -2/-0 does not count), and taking control of it for good. Does not count: bounce, tapping, or a steal for one turn (tempo); an answer limited to one color or to a narrow kind of creature (only flyers, only red, only Walls, only tokens); a combat ability that only hurts a creature fighting this one; answers only to artifacts, enchantments, lands, or planeswalkers; damage only to players; a sweeper that hits every creature (its own role); anything that can only hit your own creatures.',
  sweeper:
    'Clears several creatures at once: destroys, exiles, damages, or shrinks every creature, every creature an opponent controls, or every creature of a broad group (attacking creatures, creatures with power 2 or less). It counts whether or not it also hits yours. Does not count: one that hits only your own creatures; one limited to one color, to flyers, to tokens, to one creature type, or to creatures with one name; one that hits only creatures fighting this one; edicts (each player sacrifices); answers only to artifacts, enchantments, or lands; one creature at a time.',
  cardAdvantage:
    'Gains you cards: you end up with more cards than it cost you. Counts: drawing two or more, a repeatable draw or card engine, returning a card you choose from your graveyard to your hand, searching your library for a nonland card you choose, or exiling cards you may play. Does not count: a cantrip (draws one card once, on a spell or a creature), looting or rummaging (draw then discard), scry or surveil, looking at the top cards and keeping one once, cycling or landcycling, searching for or returning a land, or a draw every player gets alike.',
  cardFlow:
    'Moves cards through your hand without gaining any: it draws or puts into your hand one card for itself, once (a cantrip, also on a creature or a permanent entering), or swaps cards (looting: draw then discard; rummaging: discard then draw), or looks at the top few cards and puts one into your hand once. Repeatable looting or rummaging counts. Does not count: gaining cards (drawing two or more, a repeatable draw, returning a card from your graveyard to your hand, searching for a nonland card), which is card advantage; scry, surveil, or milling alone; cycling or landcycling; a draw every player gets alike; a card that only makes an opponent draw.',
  cheapInteraction:
    'A noncreature card costing two mana or less that answers a play or swings combat: removal, a fight, a bounce, a tap or freeze, a "can\'t block" for a turn, a counterspell (not one its controller can avoid by paying three mana or less, nor one that counters only under a condition), an edict, an Aura that stops a creature, or an instant that pumps, grows, or protects your creature (a combat trick). Does not count: a creature or a land; anything costing three or more; an answer limited to one color or to a narrow kind (a hoser); answers only to artifacts, enchantments, or lands; an Aura or Equipment that pumps your own creature; something that only hurts players.',
  ramp: 'Lasting extra mana from a nonland card costing three or less: a mana creature, a mana rock, an Aura on a land that adds mana, or a spell or ability that puts an extra land onto the battlefield. Mana you may spend only on creature spells counts. Does not count: one-shot mana (rituals, a Treasure made once), mana you may spend only on other narrow things (artifacts, instants and sorceries, abilities), an extra land drop, mana or lands every player gets alike, or a land.',
};

/** The label clauses a role is compared with: its own, or the candidate it was judged with. */
function clausesOf(role: RoleDef, verdicts: VerdictFile | undefined): LabelClause[] | undefined {
  return role.labels ?? check.items(verdicts)?.[role.id]?.candidate;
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
  const only = option('roles')?.split(',');
  check.initSeeds(verdicts, only, option('seed'));
  const cards = pack.cards.filter((c) => !c.unset && cardIsRead(c));
  const splits: Split[] = [];
  const drawn: Drawn[] = [];
  for (const role of config.roles.roles) {
    const clauses = clausesOf(role, verdicts);
    if (!clauses) continue;
    const split = splitRole(cards, role, clauses);
    splits.push(split);
    drawn.push(check.draw(role.id, split.tags, split.labels));
  }

  const chosen = only ? drawn.filter((s) => only.includes(s.id)) : drawn;
  if (arg('packets'))
    return check.writePackets(
      chosen,
      index.dataVersion,
      arg('unjudged') ? verdicts : undefined,
      (id) => {
        const role = config.roles.roles.find((r) => r.id === id)!;
        return [
          `# Does each card have the role "${role.label}"?`,
          '',
          `The role's purpose: ${PURPOSES[id] ?? role.description}`,
          '',
          'Read each card below by its printed text and the purpose above, nothing else: what the card does in a typical game in a deck of its colors, in a 60-card or Commander deck. For each card answer "yes" (it has the role), "no" (it does not), or "arguable" (reasonable players would split, or it depends on something the purpose does not settle), with one short reason in plain words.',
          '',
        ];
      },
    );
  if (arg('collect')) return check.collect(drawn, index.dataVersion, verdicts);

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
      splits.map((s) => [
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
      drawn
        .filter((s) => check.seeds.has(s.id))
        .map((s) => `${s.id} \`${check.seedOf(s.id)}\``)
        .join(', ') || 'none'
    }). A fresh judge per role read each card's printed text against the role's purpose below, without knowing which side gave it the role, and answered yes, no, or arguable. On a tags-only card a no means the new reading is right and a yes that the old one was; on a labels-only card the other way round. A role moves to labels when, in each group with cards, "new right" is at least ${CLEAR_RATIO} times "old right" (and above 0). The answers, with a reason for each, are in \`eval/roles-on-labels.json\`.`,
    '',
  ];
  const onLabels = (id: string) =>
    config.roles.roles.find((r) => r.id === id)!.labels ? 'labels' : 'tags';
  const { rows, notes, bad } = check.verdicts(drawn, verdicts, (id) => id, onLabels, 'roles.json');
  // Roles with no label clauses to compare: the verdict file says why they stay on tags.
  for (const role of config.roles.roles) {
    const v = check.items(verdicts)?.[role.id];
    if (v && !drawn.some((s) => s.id === role.id))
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
    ...splits.map((s) => `- **${s.role.id}**: ${PURPOSES[s.role.id] ?? s.role.description}`),
    '',
  );
  writeFileSync(SUMMARY, out.join('\n'));
  console.log(`wrote ${path.relative(ROOT, SUMMARY)}`);
  check.writeSamples('Roles on labels', drawn, verdicts, (id) => id);
  return bad ? 1 : 0;
}

process.exitCode = main();
