// Strength effects on the labeller's reading against strength effects on tags
// (config/card-strength.json, packages/core/src/strength.ts). For each effect
// with label clauses, or a candidate in the verdict file, every card of the
// labelled pack the score rates (no lands but modal double-faced ones) falls
// on one side: both, tags only, or labels only (labels as the score reads
// them: a card the labeller did not read whole keeps the effects its tags
// give and its labels miss). The sampling, blind packets, and collecting are
// shared with roles:compare (on-labels.ts); the judge reads what the effect is
// meant to capture and answers whether the card has it. The answers live in
// eval/strength-on-labels.json; the page, eval/strength-on-labels.md, also
// compares each card's score with the effects on labels against the same
// config on tags.
//
// Usage: npm run strength:compare                 counts, verdicts, and scores into the page
//        npm run strength:compare -- --packets    blind packets in data/review/strength/
//        npm run strength:compare -- --collect    the judges' answers into the verdict file
// With --packets: --effects a,b writes only those effects (ids as the page shows them); --seed s
// draws them a fresh sample with that seed, whose answers replace the old ones on --collect;
// --unjudged packs only the sampled cards no judge has answered yet. An effect left on tags keeps
// the clauses it was judged with as `candidate` in the verdict file.

import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  CardIndex,
  cardIsRead,
  cardMatches,
  cardReadWhole,
  cardStrength,
  isCreature,
  isLand,
  labelClauseMatches,
  parsePack,
  validateConfig,
  type BulkBrewConfig,
  type CardRecord,
  type CardStrengthConfig,
  type LabelClause,
  type StrengthEffect,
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
const SUMMARY = path.join(ROOT, 'eval', 'strength-on-labels.md');
const SEED = 'strength-on-labels-1';
const check = new LabelCheck({
  seed: SEED,
  verdicts: path.join(ROOT, 'eval', 'strength-on-labels.json'),
  work: path.join(ROOT, 'data', 'review', 'strength'),
  field: 'effects',
  answers: 'data/review/strength/answers',
});
/** Largest score moves listed each way, among commons and uncommons. */
const MOVES = 40;

/** An effect's id in file names and the verdict file: its label with every run of other characters a dash. */
export function effectId(label: string): string {
  return label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/**
 * What each effect is meant to capture, as the judges read it: the effect's
 * place in the score (docs/guides/card-strength.md) with the calls on what
 * counts, the same calls the roles made where they share a meaning, never
 * which side gave a card the effect. By effect id.
 */
export const PURPOSES: Record<string, string> = {
  removal:
    'Gets rid of an opposing creature or planeswalker for good, one (or a few) at a time. Counts: destroying or exiling it, putting it into or under its library, damage or -N/-N that kills it (a single point of damage once does not count; a repeatable ping does), a fight or a "deals damage equal to its power" (they need a creature of your own), making its controller sacrifice a creature (also when you sacrifice one too), an Aura that stops it attacking and blocking or keeps it tapped for good, an Aura that makes it a small creature for good (base power and toughness 1/1 or 0/4, say; -2/-0 does not count), and taking control of it for good. Does not count: bounce, tapping, or a steal for one turn (they do not last); an answer limited to one color or to a narrow kind of creature (only flyers, only red, only Walls, only tokens); a combat ability that only hurts a creature fighting this one; answers only to artifacts, enchantments, or lands; damage only to players; a sweeper that hits every creature (its own effect); anything that can only hit your own creatures.',
  sweeper:
    'Clears several creatures at once: destroys, exiles, damages, or shrinks every creature, every creature an opponent controls, or every creature of a broad group (attacking creatures, creatures with power 2 or less). It counts whether or not it also hits yours. Does not count: one that hits only your own creatures; one limited to one color, to flyers, to tokens, to one creature type, or to creatures with one name; one that hits only creatures fighting this one; edicts (each player sacrifices); answers only to artifacts, enchantments, or lands; one creature at a time.',
  'exile-removal':
    'Removal or a sweeper that exiles the opposing creature instead of destroying or damaging it, so it cannot survive by being indestructible or regenerating, or come back from the graveyard. Counts: exiling an opposing creature or permanent for good, one or all, and making a player exile a creature of their choice. Does not count: an exile that returns it (a blink, or until a later moment), exiling only cards in graveyards, libraries, or hands, exiling only your own things, destroying or damaging it, an answer limited to one color or to a narrow kind of creature, exiling only a creature fighting this one.',
  'removal-that-hits-any-nonland-permanent':
    'Removal flexible enough to answer any kind of opposing nonland permanent: it destroys, exiles, or puts into its library a target (or every) permanent or nonland permanent, so it reaches creatures, artifacts, enchantments, and planeswalkers alike. Counts: "destroy target nonland permanent", "exile target permanent", "put target nonland permanent on the bottom of its owner\'s library", an Aura or permanent that exiles any nonland permanent while it stays, and the same for every nonland permanent at once. Does not count: bounce or tapping (they do not last); an edict (its controller chooses what to give up); damage (it only reaches creatures and planeswalkers); removal limited to some card types (artifact or creature, noncreature), to one color, a kind, or tokens.',
  'removal-only-for-attackers-or-blockers':
    'Lowers the removal effect for a card whose only creature removal works on a creature that is attacking or blocking. The card must have removal as the removal effect counts it, which gets rid of an opposing creature for good: destroying or exiling it, damage or -N/-N that kills it (a single point of damage once does not count; a repeatable ping does), making its controller sacrifice it, or a sweeper. Counts: "destroy target attacking creature", "deals 4 damage to target attacking or blocking creature", a repeatable ping only at attacking or blocking creatures, "exile all attacking creatures", "target player sacrifices an attacking creature". Does not count: a card that also has removal for any creature; a combat ability that only hurts a creature fighting this card ("whenever this creature blocks or becomes blocked by a creature, destroy that creature"); bounce or tapping; one point of damage once; an answer limited to one color or to a narrow kind of creature.',
  'artifact-or-enchantment-removal':
    'Gets rid of an opposing artifact or enchantment for good, on a card that does not also remove creatures. Counts: destroying or exiling it, putting it on the bottom of its library or shuffling it in, making its controller sacrifice one ("each opponent sacrifices an artifact or enchantment"), and the same for all of them: "destroy target artifact", "exile target enchantment", "destroy all artifacts", "destroy target noncreature permanent". Does not count: a card that can also remove a creature, with this or another mode (artifact or creature, any nonland permanent, a fight, a creature dealing damage, taking control of a creature): creature removal is rated on its own; bounce, tapping, or putting it on top of its library (they get it back: tempo, as bounce); an answer only to one kind of artifact or enchantment (Vehicles, Auras, Attractions) or to one color; answers only to lands; stopping an artifact\'s abilities.',
  counterspell:
    'Counters a spell. Counts: "counter target spell", "counter target creature spell", "counter target noncreature spell", one its controller can avoid only at a steep price ("unless its controller pays {4}" or {X}), on a creature or a permanent too. Does not count: one its controller can avoid by paying three mana or less ("unless its controller pays {3}"), one that counters only under a condition ("if you control a Wizard"), countering only abilities, countering only spells of one color (a hoser), countering only spells that target your own things, a card that only taxes spells or stops them from being cast, a spell that counters itself.',
  'repeatable-card-advantage':
    "Gains you cards again and again over the game: a repeatable draw (each turn, each time something happens, or an activated draw), a permanent that keeps letting you play cards from the top of your library or from exile, a permanent that keeps making Clues, returning cards from your graveyard to your hand again and again, or searching your library for a card again and again. Does not count: gaining cards once, even many, also from an ability that sacrifices the card or a Saga's chapters; looting or rummaging (draw then discard), even repeatable; scry or surveil; cycling; a draw every player gets alike; a card that only makes an opponent draw; searching only for cards with one name.",
  'card-draw':
    'Gains you cards once: drawing two or more cards (or more than you discard), exiling top cards that you may play for a turn or two, or looking at the top cards and putting two or more into your hand. Counts on a spell, or on a creature or permanent as it enters, dies, or once when sacrificed. Does not count: drawing one card once (a cantrip, also on a creature entering or dying); looting or rummaging (draw then discard as many); cycling or landcycling; a repeatable draw engine (rated on its own); searching your library or returning a card from your graveyard to your hand; a draw every player gets alike; a card that only makes an opponent draw.',
  'cantrip-or-looting':
    'Replaces itself or sorts your hand without gaining cards: it draws one card once (a cantrip, also on a creature or permanent that enters, dies, or is sacrificed, a Clue made once, or a cantrip you may cast again with flashback or unearth), loots or rummages (draw then discard, or discard then draw), also again and again, or looks at the top few cards and puts one into your hand once. Does not count: a card that also draws two or more cards at once (its card draw is rated on its own instead); a repeatable draw of more than you discard (card advantage, rated on its own); cycling or landcycling; scry, surveil, or milling alone; a draw every player gets alike; a card that only makes an opponent draw.',
  'repeatable-creature-tokens':
    'Makes creature tokens for you again and again: each turn, each time something happens, or with an activated ability, token copies of creatures included. Does not count: creature tokens made once, even several; noncreature tokens (Treasure, Clues, Food); tokens only for an opponent.',
  'several-bodies':
    'One card that gives you more than one creature, once: a creature that also makes a creature token when it enters, attacks, dies, or leaves (or amasses), a creature that comes back as a token copy of itself, or a spell or ability that makes two or more creature tokens at once (or a number that depends on the game). Does not count: one token from a noncreature spell; a creature that sacrifices itself to make one token (a trade, not a second body); a card that keeps making creature tokens again and again (rated on its own); noncreature tokens; tokens for an opponent.',
  'mana-source':
    'Gives you extra mana that lasts beyond one turn, from a card that is not a land: a mana creature, a mana rock or other permanent that taps for mana (also mana you may spend only on some spells), a planeswalker that adds mana, an Aura on a land that adds mana, a spell or ability that puts an extra land onto the battlefield (from your library or your hand), or a permanent that keeps making Treasure. Does not count: one-shot mana (a ritual, a Treasure made once, a creature sacrificed for mana once), an extra land drop, mana or lands every player gets alike, a land itself.',
  anthem:
    'Makes your team better for as long as it stays: "creatures you control get +1/+1", a lord ("other Elves get +1/+1", also when it helps an opponent\'s Elves too), or your creatures having a keyword for good: flying, first strike, trample, lifelink, vigilance, hexproof, indestructible, "can\'t be blocked". Does not count: a boost to one creature (an Aura, Equipment, or a creature boosting itself); a one-turn team boost (an instant, a sorcery, or an ability until end of turn); a boost every creature gets alike that is not tied to a creature type or color.',
  'repeatable-1-1-counters':
    "Keeps putting +1/+1 counters on your creatures over the game (each turn, each time something happens, or with an activated ability, on the card itself or others), or puts a +1/+1 counter on each of your creatures at once. Does not count: a creature that only enters with +1/+1 counters, once; counters put once on one creature; -1/-1 or other counters; proliferate alone; counters on opponents' creatures.",
  recursion:
    'Brings creature cards back from your graveyard, to your hand or onto the battlefield: returning a target creature card, reanimating one, or returning any card you choose (which may be a creature). Does not count: a card that only returns itself; returning only noncreature cards (instants, sorceries, lands, Auras); putting cards from your graveyard on top of your library; exiling graveyards.',
  protection:
    'Keeps your creatures or other permanents safe, beyond the card itself: giving hexproof, shroud, indestructible, protection, or ward, regenerating them, phasing them out, preventing damage that would be dealt to them, or "when this creature dies, return it to the battlefield". Counts for one creature or all, for a turn or for good. Does not count: a creature that only protects itself; keeping you, the player, safe; a Fog that prevents all combat damage for both sides; blinking (exiling and returning) a creature; a counterspell.',
  drawback:
    "Lowers the card's rating for a downside built into it that costs you while it is in play, with nothing gained for it: an upkeep price (echo, cumulative upkeep, fading, \"at the beginning of your upkeep, sacrifice it unless you pay\"), it can't attack or block, it attacks each combat, it doesn't untap, a trigger that sacrifices it or your other permanents, deals damage to you, makes you discard, gives an opponent something, or skips your turn's steps, and a spell that harms what it just helped (exiling the creature it returned at end of turn). Does not count: a cost you choose to pay for a benefit (an activated ability's cost, an additional cost, kicker), entering tapped, defender, a life loss that pays for cards or other gains on the same ability, a land, a harm that hits every player alike.",
  'aura-or-equipment-that-only-adds-stats-or-keywords':
    'An Aura or Equipment whose only job is to make the creature it is on bigger or give it keywords (flying, first strike, trample, lifelink, hexproof, ...), and nothing else. Counts: "Enchanted creature gets +2/+2", "Equipped creature gets +1/+0 and has flying", also with a drawback, an equip cost, or a bonus that scales. Does not count: an Aura or Equipment that does anything else as well (draws a card, makes a token, returns to your hand, deals damage, gives its creature an ability that does something, triggers when the creature deals combat damage); an Aura meant for an opponent\'s creature (it shrinks or stops it); an Aura on a land.',
};

/** The other half of an effect's value waits on this (`<effect> ready to use`). */
const READY =
  'On top of that, the effect must be cheap to use once the card is cast: using it takes at most two mana, no sacrificing or discarding, and no condition to meet first, and the card is no Equipment.';
PURPOSES['removal-ready-to-use'] = `${PURPOSES.removal} ${READY}`;
PURPOSES['sweeper-ready-to-use'] = `${PURPOSES.sweeper} ${READY}`;
PURPOSES['repeatable-card-advantage-ready-to-use'] =
  `${PURPOSES['repeatable-card-advantage']} ${READY}`;
PURPOSES['recursion-ready-to-use'] = `${PURPOSES.recursion} ${READY}`;

interface Split {
  effect: StrengthEffect;
  id: string;
  both: CardRecord[];
  /** Of `both`, cards whose labels miss the effect and an unread sentence keeps it from the tags. */
  fallback: CardRecord[];
  tags: CardRecord[];
  labels: CardRecord[];
}

/** The cards the score reads effects on: no lands but modal double-faced ones (strength.ts). */
function rated(card: CardRecord): boolean {
  return !card.unset && cardIsRead(card) && !(isLand(card) && card.layout !== 'modal_dfc');
}

function splitEffect(cards: CardRecord[], effect: StrengthEffect, clauses: LabelClause[]): Split {
  const s: Split = {
    effect,
    id: effectId(effect.label),
    both: [],
    fallback: [],
    tags: [],
    labels: [],
  };
  for (const card of cards) {
    const t = cardMatches(card, effect.match);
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

/** Spearman's rank correlation, ties at their mean rank. */
function spearman(a: number[], b: number[]): number {
  const ranks = (xs: number[]) => {
    const order = xs.map((x, i) => [x, i] as const).sort((p, q) => p[0] - q[0]);
    const r = new Array<number>(xs.length);
    for (let i = 0; i < order.length;) {
      let j = i;
      while (j + 1 < order.length && order[j + 1]![0] === order[i]![0]) j++;
      for (let k = i; k <= j; k++) r[order[k]![1]] = (i + j) / 2;
      i = j + 1;
    }
    return r;
  };
  const ra = ranks(a);
  const rb = ranks(b);
  const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
  const ma = mean(ra);
  const mb = mean(rb);
  let num = 0;
  let da = 0;
  let db = 0;
  for (let i = 0; i < ra.length; i++) {
    num += (ra[i]! - ma) * (rb[i]! - mb);
    da += (ra[i]! - ma) ** 2;
    db += (rb[i]! - mb) ** 2;
  }
  return da && db ? num / Math.sqrt(da * db) : 1;
}

/**
 * Each card's score with the effects that read labels against the same config with every
 * effect on tags, over the labelled pack: the distribution of changes, the kinds of move by the
 * effects gained and lost, the largest moves among commons and uncommons, and rank correlation
 * within each mana value and card type.
 */
function scoreSection(cards: CardRecord[], cfg: CardStrengthConfig): string[] {
  const moved = cfg.effects.filter((e) => e.labels);
  if (!moved.length) return ['No effect reads labels yet, so no score moves.', ''];
  const onTags: CardStrengthConfig = {
    ...cfg,
    effects: cfg.effects.map(({ labels: _, ...e }) => e),
  };
  const rows = cards.map((c) => {
    const a = cardStrength(c, onTags);
    const b = cardStrength(c, cfg);
    const effects = (parts: { label: string }[]) =>
      new Set(parts.map((p) => p.label).filter((l) => cfg.effects.some((e) => e.label === l)));
    const ea = effects(a.parts);
    const eb = effects(b.parts);
    const lost = [...ea].filter((l) => !eb.has(l));
    const gained = [...eb].filter((l) => !ea.has(l));
    return {
      c,
      a: a.score,
      b: b.score,
      d: Math.round((b.score - a.score) * 100) / 100,
      lost,
      gained,
    };
  });
  const out: string[] = [
    `Effects on labels: ${moved.map((e) => e.label).join(', ')}. Each card's score with them against the same config with every effect on tags, over the ${cards.length} cards above (lands left out, as the score leaves them). Lost and gained name the effects that changed; a card can also move through the effect cap.`,
    '',
    '### Distribution of changes',
    '',
  ];
  const buckets: [string, (d: number) => boolean][] = [
    ['down more than 2', (d) => d < -2],
    ['down 1 to 2', (d) => d < -1 && d >= -2],
    ['down 0.5 to 1', (d) => d < -0.5 && d >= -1],
    ['down up to 0.5', (d) => d < 0 && d >= -0.5],
    ['unchanged', (d) => d === 0],
    ['up up to 0.5', (d) => d > 0 && d <= 0.5],
    ['up 0.5 to 1', (d) => d > 0.5 && d <= 1],
    ['up 1 to 2', (d) => d > 1 && d <= 2],
    ['up more than 2', (d) => d > 2],
  ];
  const bulk = rows.filter((r) => isBulk(r.c));
  out.push(
    table(
      ['Change', 'Cards', 'Commons and uncommons'],
      buckets.map(([name, f]) => [
        name,
        rows.filter((r) => f(r.d)).length,
        bulk.filter((r) => f(r.d)).length,
      ]),
    ),
    '',
    '### Kinds of move',
    '',
    'Each set of effects lost and gained, with its cards, the mean change, and three cards of it (commons and uncommons first).',
    '',
  );
  const kinds = new Map<string, typeof rows>();
  for (const r of rows) {
    if (!r.lost.length && !r.gained.length) continue;
    const k = [...r.lost.map((l) => `- ${l}`), ...r.gained.map((l) => `+ ${l}`)].join('; ');
    kinds.set(k, [...(kinds.get(k) ?? []), r]);
  }
  out.push(
    table(
      ['Effects', 'Cards', 'Bulk', 'Mean change', 'For example'],
      [...kinds]
        .sort((x, y) => y[1].length - x[1].length || (x[0] < y[0] ? -1 : 1))
        .map(([k, rs]) => [
          k,
          rs.length,
          rs.filter((r) => isBulk(r.c)).length,
          (rs.reduce((s, r) => s + r.d, 0) / rs.length).toFixed(2),
          [...rs]
            .sort(
              (x, y) =>
                Number(isBulk(y.c)) - Number(isBulk(x.c)) ||
                Math.abs(y.d) - Math.abs(x.d) ||
                (x.c.name < y.c.name ? -1 : 1),
            )
            .slice(0, 3)
            .map((r) => r.c.name)
            .join('; '),
        ]),
    ),
    '',
  );
  const move = (r: (typeof rows)[number]) => [
    r.c.name,
    r.c.rarity ?? '',
    r.a,
    r.b,
    r.d,
    [...r.lost.map((l) => `- ${l}`), ...r.gained.map((l) => `+ ${l}`)].join('; ') || 'effect cap',
  ];
  const byMove = [...bulk]
    .filter((r) => r.d !== 0)
    .sort((x, y) => x.d - y.d || (x.c.name < y.c.name ? -1 : 1));
  for (const [title, list] of [
    [`### The ${MOVES} largest moves down, commons and uncommons`, byMove.slice(0, MOVES)],
    [
      `### The ${MOVES} largest moves up, commons and uncommons`,
      byMove
        .filter((r) => r.d > 0)
        .reverse()
        .slice(0, MOVES),
    ],
  ] as const)
    out.push(
      title,
      '',
      table(['Card', 'Rarity', 'On tags', 'On labels', 'Change', 'Why'], list.map(move)),
      '',
    );
  out.push(
    '### Rank correlation',
    '',
    "Spearman's rank correlation of the two scores within each mana value and card type, over every card above (1 is the same order).",
    '',
  );
  const cell = (mv: number, creature: boolean) =>
    rows.filter((r) => Math.min(7, Math.floor(r.c.mv)) === mv && isCreature(r.c) === creature);
  const mvs = [0, 1, 2, 3, 4, 5, 6, 7];
  out.push(
    table(
      ['Mana value', 'Creatures', 'Their correlation', 'Noncreatures', 'Their correlation'],
      mvs.map((mv) => {
        const cr = cell(mv, true);
        const nc = cell(mv, false);
        const rho = (rs: typeof rows) =>
          rs.length > 2
            ? spearman(
                rs.map((r) => r.a),
                rs.map((r) => r.b),
              ).toFixed(3)
            : '-';
        return [mv === 7 ? '7+' : String(mv), cr.length, rho(cr), nc.length, rho(nc)];
      }),
    ),
    '',
  );
  return out;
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
  const effects = config.cardStrength.effects;
  const byId = new Map(effects.map((e) => [effectId(e.label), e]));
  const verdicts: VerdictFile | undefined = check.load();
  const only = option('effects')?.split(',');
  check.initSeeds(verdicts, only, option('seed'));
  const cards = pack.cards.filter(rated);
  const splits: Split[] = [];
  const drawn: Drawn[] = [];
  for (const e of effects) {
    const id = effectId(e.label);
    const clauses = e.labels ?? check.items(verdicts)?.[id]?.candidate;
    if (!clauses) continue;
    const split = splitEffect(cards, e, clauses);
    splits.push(split);
    drawn.push(check.draw(id, split.tags, split.labels));
  }
  const name = (id: string) => byId.get(id)?.label ?? id;

  const chosen = only ? drawn.filter((s) => only.includes(s.id)) : drawn;
  if (arg('packets'))
    return check.writePackets(
      chosen,
      index.dataVersion,
      arg('unjudged') ? verdicts : undefined,
      (id) => [
        `# Does each card have the effect "${name(id)}"?`,
        '',
        `A deck builder rates each card's raw ability from what it does; this effect is one line of that rating. What "${name(id)}" is meant to capture: ${PURPOSES[id] ?? name(id)}`,
        '',
        'Read each card below by its printed text and the meaning above, nothing else: what the card does in a typical game in a deck of its colors, in a 60-card or Commander deck. For each card answer "yes" (it has the effect), "no" (it does not), or "arguable" (reasonable players would split, or it depends on something the meaning does not settle), with one short reason in plain words.',
        '',
      ],
    );
  if (arg('collect')) return check.collect(drawn, index.dataVersion, verdicts);

  const out: string[] = [
    '# Strength effects on labels',
    '',
    `Written by \`npm run strength:compare\` from \`config/card-strength.json\` version ${config.cardStrength.version} on data ${index.dataVersion}. Each effect's label clauses (\`config/README.md\`, "Card strength") against its tag matcher, over every card of the labelled pack the score reads effects on: outside the Un-sets, lands left out but modal double-faced ones. "Labels" is the effect as the score reads it: a card the labeller did not read whole keeps the effects its tags give and its labels miss ("by fallback"). Bulk is commons and uncommons.`,
    '',
    '## Cards per effect',
    '',
    table(
      [
        'Effect',
        'Value',
        'Both',
        'Of them by fallback',
        'Tags only',
        'Labels only',
        'Bulk both',
        'Bulk tags only',
        'Bulk labels only',
      ],
      splits.map((s) => [
        s.effect.label,
        s.effect.value,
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
    `Each one-sided group got a seeded sample of up to ${SAMPLE_SIZE} cards, commons and uncommons first (\`${SEED}\`, or the effect's own seed where it was judged again: ${
      drawn
        .filter((s) => check.seeds.has(s.id))
        .map((s) => `${name(s.id)} \`${check.seedOf(s.id)}\``)
        .join(', ') || 'none'
    }). A fresh judge per effect read each card's printed text against what the effect is meant to capture (below), without knowing which side gave it the effect, and answered yes, no, or arguable. On a tags-only card a no means the new reading is right and a yes that the old one was; on a labels-only card the other way round. An effect moves to labels when, in each group with cards, "new right" is at least ${CLEAR_RATIO} times "old right" (and above 0). The answers, with a reason for each, are in \`eval/strength-on-labels.json\`.`,
    '',
  ];
  const onLabels = (id: string) => (byId.get(id)?.labels ? 'labels' : 'tags');
  const { rows, notes, bad } = check.verdicts(
    drawn,
    verdicts,
    name,
    onLabels,
    'card-strength.json',
  );
  // Effects with no clauses to compare: the verdict file says why they stay on tags.
  for (const e of effects) {
    const id = effectId(e.label);
    const v = check.items(verdicts)?.[id];
    if (v && !drawn.some((s) => s.id === id))
      notes.push(`- **${e.label}** (tags, not compared): ${v.why}`);
  }
  out.push(
    table(
      [
        'Effect',
        'Group',
        'Sampled',
        'Judged',
        'New right',
        'Old right',
        'Arguable',
        'Rule',
        'card-strength.json',
      ],
      rows,
    ),
    '',
    '## Decisions',
    '',
    ...notes,
    '',
    '## Scores',
    '',
    ...scoreSection(cards, config.cardStrength),
    '## What the judges read',
    '',
    ...splits.map((s) => `- **${s.effect.label}**: ${PURPOSES[s.id] ?? s.effect.label}`),
    '',
  );
  writeFileSync(SUMMARY, out.join('\n'));
  console.log(`wrote ${path.relative(ROOT, SUMMARY)}`);
  check.writeSamples('Strength effects on labels', drawn, verdicts, name, true);
  return bad ? 1 : 0;
}

process.exitCode = main();
