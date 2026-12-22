// Theme jobs on the labeller's reading against theme jobs on tags and text
// (config/theme-rules.json, packages/core/src/theme-rules.ts). For each
// style's setup and payoff side with rules over the reading (`labels`), every
// card of the labelled pack falls on one side: both, tags only, or labels only
// (labels as a deck reads them: a card the labeller did not read whole keeps
// the jobs its tag and text rules give and its label rules miss). A card is on
// a side when a rule of that side holds at 60 or at 100 cards and no exclude
// rule of the same form does; a tribe card when it holds for any creature type
// the card names. Each one-sided group gets a seeded sample of SAMPLE_SIZE
// cards, commons and uncommons first, judged blind against the job's purpose.
// The answers live in eval/themes-on-labels.json; the tables go to
// eval/themes-on-labels.md.
//
// Usage: npm run themes:compare                 counts and verdicts into eval/themes-on-labels.md
//        npm run themes:compare -- --packets    blind packets for the judges in data/review/themes/
//        npm run themes:compare -- --collect    the judges' answers into eval/themes-on-labels.json
// With --packets: --jobs a,b writes only those jobs (ids such as tokens-setup); --seed s draws
// them a fresh sample with that seed; --unjudged packs only the sampled cards no judge has
// answered yet. A side left on tags keeps the rules it was judged with as `themeCandidate`.

import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  CardIndex,
  cardIsRead,
  parsePack,
  ruleMatches,
  ruleText,
  sideRules,
  themeRulesFor,
  themeStyleOf,
  typalTypes,
  validateConfig,
  type BulkBrewConfig,
  type CardRecord,
  type CompiledStyle,
  type ThemeLabelRules,
  type ThemeRulesFile,
  type ThemeSide,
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
const SUMMARY = path.join(ROOT, 'eval', 'themes-on-labels.md');
const SEED = 'themes-on-labels-1';
const SIDES: readonly ThemeSide[] = ['setup', 'payoff'];
const TRIBES = 'tribes';
const check = new LabelCheck({
  seed: SEED,
  verdicts: path.join(ROOT, 'eval', 'themes-on-labels.json'),
  work: path.join(ROOT, 'data', 'review', 'themes'),
  field: 'themes',
  answers: 'data/review/themes/answers',
});

/**
 * What each job is for, as the judges read it: docs/builder.md "Per style",
 * never which side gave a card the job. Keyed by `<style>-<side>`.
 */
export const PURPOSES: Record<string, string> = {
  'tokens-setup':
    'Makes creature tokens for a Tokens deck, which goes wide with many bodies and rewards having them. Counts: making creature tokens again and again (each turn, on each trigger, on an activation, a planeswalker ability), making two or more at once, or a creature that brings one token with it. Tokens you make count even when a player or opponent you target makes them for you. Does not count: tokens only an opponent gets, noncreature tokens (Treasure, Clue, Food), or a token as a small rider on a card that does something else.',
  'tokens-payoff':
    'Rewards you for having many creatures, as a Tokens deck has. Counts: a lasting anthem for your creatures or your creature tokens (+N/+N, or a keyword), a trigger whenever a creature or token of yours enters or whenever you make tokens, a count of the creatures you control, a one-turn pump of your whole team, or tapping several of your creatures to pay for something (convoke). Does not count: rewards only for one creature type, rewards only for nontoken creatures, or a sweeper that counts the board.',
  'counters-setup':
    "Puts +1/+1 counters on your creatures for a +1/+1 counters deck. Counts: putting +1/+1 counters on your creatures again and again, on several at once, on one target once, or a creature that grows itself with +1/+1 counters (evolve, outlast, adapt, connive, enters with counters). Does not count: -1/-1 counters, other kinds of counters, or counters only on an opponent's creature.",
  'counters-payoff':
    'Rewards you for having +1/+1 counters on your creatures. Counts: a bonus for your creatures with +1/+1 counters (or "modified" creatures), a trigger when they attack, deal damage, or die, a trigger whenever you put +1/+1 counters on something, doubling or adding counters (proliferate, doubling), or a count of your creatures with counters. Does not count: a card that only spends its own counters, or a card that only puts counters without rewarding them.',
  'aristocrats-setup':
    'Feeds an Aristocrats deck, which sacrifices its own creatures for value. Counts: a sacrifice outlet (a repeatable "sacrifice a creature:" ability, or a one-shot sacrifice as a cost such as casualty, exploit, or emerge), and fodder: creature tokens made again and again or several at once, a creature that brings a token, or a creature with its own dies trigger (afterlife, persist, undying, "when this creature dies") or that returns itself from the graveyard. Does not count: outlets for lands or artifacts only, edicts that make every player sacrifice, or tokens only an opponent gets.',
  'aristocrats-payoff':
    'Rewards you when creatures die or are sacrificed, as an Aristocrats deck makes them. Counts: a trigger whenever a creature (yours or any) dies or whenever you sacrifice a creature or permanent, a count of creatures that died this turn, or a reward for a creature having died this turn (morbid). Does not count: a trigger only for one enchanted or equipped creature, only for creatures this one damaged, or only for this card itself dying.',
  'graveyard-setup':
    'Fills your own graveyard for a Graveyard deck. Counts: milling or surveilling yourself (again and again, or three or more cards at once; dredge), looting or rummaging (draw then discard, or discard then draw), a discard or sacrifice outlet that costs little, putting a card from your library into your graveyard (entomb), and cycling. Does not count: milling only an opponent, exiling cards from graveyards, or a discard only an opponent makes.',
  'graveyard-payoff':
    "Rewards you for cards in your own graveyard. Counts: returning creature cards from your graveyard to the battlefield (reanimation) or cards to your hand (regrowth), a count or threshold of cards or card types in your graveyard (threshold, delirium, a body that needs a full graveyard), exiling cards from your graveyard as a cost (delve, escape), or a card you cast or return from your graveyard (flashback, unearth). Does not count: a count of opponents' graveyards, graveyard hate, or shuffling your graveyard away.",
  'spells-setup':
    'Is an instant or sorcery spell (or brings one back) for a Spellslinger deck, which casts many of them. Counts: any instant or sorcery, more when cheap, when it draws a card, or when it can be cast again from the graveyard; an adventure spell; a permanent that makes instants and sorceries cheaper or returns one to your hand. Does not count: a creature or other permanent that does not do one of those.',
  'spells-payoff':
    'A permanent that rewards you for casting instants and sorceries (or noncreature spells). Counts: a trigger whenever you cast or copy one, prowess, a count of instants and sorceries in your graveyard, or a bonus if you cast one this turn. Does not count: an instant or sorcery itself (it fires once), mana that can only be spent on such spells, or giving spells flash.',
  'lifegain-setup':
    'Gains you life for a Lifegain deck, which counts how many times you gain life. Counts: a creature with lifelink, a card that gains you life again and again (each turn, on each trigger, on an activation, extort), or a card that gains you life once. Does not count: life an opponent gains, lifelink for one turn only, or a small gain as a rider on removal or a counterspell.',
  'lifegain-payoff':
    'Rewards you for gaining life. Counts: a trigger whenever you gain life (also the first time each turn), a bonus if you gained life this turn or a threshold of life gained, doubling or increasing life you gain, or a bonus for having a high life total. Does not count: a card that only gains life, or a bonus for having low life.',
  'artifacts-setup':
    'Is an artifact or makes artifacts for an Artifacts deck, which counts the artifacts you control, cast, or sacrifice. Counts: any artifact (an artifact creature, an artifact land, Equipment), or a card that makes artifact tokens (Treasure, Clue, Food, Servo, artifact creature tokens), once or again and again. Does not count: a nonartifact card that does neither.',
  'artifacts-payoff':
    'Rewards you for artifacts. Counts: a count of the artifacts you control or a bonus for controlling several (metalcraft, affinity for artifacts, improvise), a trigger whenever an artifact of yours enters, is cast, or is sacrificed, a lord for artifact creatures, or a discount on artifact spells. Does not count: a card that only destroys or targets artifacts, or one that needs only one artifact once.',
  'auras-setup':
    "An Aura or Equipment that improves your creature, for a Voltron deck that stacks them on one attacker. Counts: Equipment that gives the equipped creature stats or abilities, an Aura that gives your enchanted creature stats or abilities (more when it comes back, as with umbra armor, bestow, or returning to hand), and a card that finds an Aura or Equipment. Does not count: an Aura that hurts the creature it enchants (Pacifism-like), Equipment or Auras that only harm or are meant for an opponent's creature.",
  'auras-payoff':
    'Rewards you for Auras and Equipment, or is a good creature to carry them. Counts: a trigger whenever you cast an Aura or Equipment or one becomes attached, heroic or valiant, a creature that grows when targeted, a bonus when this creature is enchanted or equipped, a discount on Auras or Equipment, or a cheap evasive or hexproof creature (flying, menace, unblockable and the like, mana value 3 or less) that carries them well. Does not count: a creature that cannot attack.',
  'flyers-setup':
    'An evasive attacker or a source of evasion for an Evasion deck, which wins by attacking past blockers. Counts: a creature with power 1 or more that has flying, menace, shadow, fear, intimidate, skulk, horsemanship, landwalk, or "can\'t be blocked" (also only some of the time), and a permanent that gives your creatures flying or makes them unblockable, lasting or again and again. Does not count: power 0, defenders, a creature that can\'t attack, partial evasion such as "can\'t be blocked by creatures with power 2 or less", or one-turn evasion from a spell.',
  'flyers-payoff':
    'Rewards you for attacking with evasive creatures. Counts: a lord for your flyers, a trigger or bonus for your creatures with flying, a lasting anthem for your creatures, a trigger whenever creatures you control deal combat damage to a player, or an evasive creature with its own combat damage trigger. Does not count: a bonus only for one creature type, or a card that needs no evasive attackers.',
  'burn-setup':
    'Deals damage to the opponent for a Burn deck. Counts: an instant or sorcery that can deal damage to a player or make an opponent lose life, a permanent that can ping a player again and again, a punisher that deals damage when an opponent does something, or a creature that deals damage to a player once. Does not count: damage only to creatures, damage to every player alike (except a punisher in Commander), or damage as a small rider.',
  'burn-payoff':
    'Rewards you for casting instants and sorceries in a Burn deck. Counts: a permanent that deals damage or drains whenever you cast an instant, sorcery, or noncreature spell, prowess, a permanent that pumps or grows on such a cast, or one that makes tokens on such a cast. Does not count: an instant or sorcery itself, or a count of instants and sorceries in your graveyard.',
  'landfall-setup':
    'Makes lands enter under your control for a Landfall deck. Counts: putting a land from your library or hand onto the battlefield (ramp spells, fetch lands), extra land drops, returning lands from the graveyard or playing them from it, bounce lands that return a land to replay, or tokens that fetch a land (Lander). Does not count: a land that does none of these, or ramp that gives the land to an opponent.',
  'landfall-payoff':
    "Rewards you whenever a land enters under your control (landfall). Counts: a lasting reward (a token, a counter, life, a card, damage) or a one-turn bonus whenever a land of yours enters or you play a land, or a bonus if a land entered this turn. Does not count: a trigger only on other players' lands, or a card that only makes lands enter.",
  'mill-setup':
    "Mills the opponent for a Mill deck, which wins by emptying the opponent's library. Counts: making an opponent (or a target player) mill or exile cards from the top of their library, again and again or in one large or small burst, and ingest. Does not count: milling only yourself, every player milling alike, or a mill rider on a counterspell or removal.",
  'mill-payoff':
    "Rewards you for the opponent's graveyard or library being filled or emptied. Counts: a bonus or count based on cards in an opponent's graveyard or in all graveyards, a trigger whenever an opponent mills or cards go to their graveyard, or a multiplier for milling. Does not count: a bonus only for your own graveyard or library.",
  'enchantments-setup':
    'Is an enchantment or makes enchantments for an Enchantments deck, which counts the enchantments you control, cast, or have leave. Counts: any enchantment (Auras, Sagas, enchantment creatures), or a card that makes enchantment tokens (Roles, Shards). Does not count: a nonenchantment card that does neither.',
  'enchantments-payoff':
    'Rewards you for enchantments. Counts: a trigger whenever you cast an enchantment or one of yours enters or leaves (constellation, enchantress), a count of enchantments (or Auras) you control, or a discount on enchantment spells. Does not count: a card that only destroys enchantments, a count of Shrines only, or one that needs only one enchantment once.',
  'bigCreatures-setup':
    'Ramps for a Ramp deck that casts big creatures early. Counts: a lasting source of extra mana costing 4 or less (a mana creature or mana rock, an Aura on a land that adds mana) or a spell or ability that puts an extra land onto the battlefield, a discount on creature spells, and, as small parts, one-shot mana or putting a basic land into your hand. Does not count: a land, mana only for narrow uses, or ramp every player gets.',
  'bigCreatures-payoff':
    'A big threat a Ramp deck wants to cast. Counts: a creature with mana value 6 or more and power 5 or more (or 4 or more with flying, trample, or an enters trigger), a five-drop creature with power 5 (or 4 with flying, trample, or an enters trigger), or an X spell or X creature that scales with the mana. Does not count: a creature that cannot attack, or a mana value 4 creature.',
  'tappers-setup':
    "Taps the opponent's creatures for a Tappers deck. Counts: tapping an opposing creature again and again (a tap ability), tapping one or more creatures as a creature or permanent enters, or a spell that taps creatures, more when it also keeps them tapped (freeze). Does not count: tapping only your own creatures, or an Aura that keeps a creature tapped for good (that is removal).",
  'tappers-payoff':
    "Rewards you for tapped opposing creatures. Counts: a trigger whenever an opponent's creature becomes tapped or whenever you tap one, removal or a bonus for tapped creatures, or a count of tapped creatures an opponent controls. Does not count: a bonus for your own tapped creatures.",
  'groupHug-setup':
    'Gives the opponents extra cards for a Group Hug deck, which punishes them for having them; in Commander also lands and mana for everyone. Counts: making each player, each opponent, or a target player draw cards, again and again or once. In Commander only: giving opponents lands or mana. Does not count: a draw only you get, or a gift as a small rider.',
  'groupHug-payoff':
    "Punishes the opponents for drawing or holding cards. Counts: a trigger whenever an opponent draws a card that hurts them or helps you, or a reward or damage based on the number of cards in an opponent's hand. Does not count: a punisher only for your own draws or hand.",
  'goad-setup':
    "Forces opposing creatures to attack for a Goad deck. Counts: goad, or making an opponent's creature attack each combat or this turn if able, again and again or once. Does not count: forcing only your own creatures to attack, or a tax on attacks.",
  'goad-payoff':
    "Rewards you when opposing creatures attack or are goaded. Counts: a trigger whenever an opponent's creature attacks (you or anyone) that hurts its controller or helps you, or a reward tied to goaded creatures. Does not count: a reward for your own attacks, or a reward that follows only one target of its own goad.",
  'tribes-setup':
    'Is a member of a creature type for a tribe deck in Commander, which gathers creatures of one type. Counts: a creature of a type, a changeling or a creature that is every creature type, a card that makes creature tokens of a type, or an Equipment or Aura that makes its creature every type. Does not count: a card that only rewards a type without being one or making one.',
  'tribes-payoff':
    'Rewards you for having creatures of one creature type (it names that type: Elves, Zombies, Slivers). Counts: a lord for that type, or any reward, count, search, return, discount, or trigger for creatures or cards of that type. Does not count: a card that only is of that type, one that only makes tokens of that type, one that names the type only to exclude it ("non-Elf"), or one that hurts creatures of that type.',
};

/** Each style id with rules, then the tribe template. */
function styleIds(config: BulkBrewConfig): string[] {
  return [...Object.keys(config.themeRules.styles), ...(config.themeRules.tribes ? [TRIBES] : [])];
}

const jobId = (style: string, side: ThemeSide) => `${style}-${side}`;

function labelsOf(file: ThemeRulesFile, style: string): ThemeLabelRules | undefined {
  return style === TRIBES ? file.tribes?.labels : file.styles[style]?.labels;
}

/**
 * The theme rules with each side's rules over the reading: its own, else the
 * candidate it was judged with. Which sides have rules here, and from where.
 */
function withCandidates(
  config: BulkBrewConfig,
  verdicts: VerdictFile | undefined,
): { config: BulkBrewConfig; own: Set<string>; judged: Set<string> } {
  const file = structuredClone(config.themeRules) as ThemeRulesFile;
  const own = new Set<string>();
  const judged = new Set<string>();
  for (const style of styleIds(config)) {
    const have = labelsOf(file, style);
    const merged: ThemeLabelRules = { ...have };
    for (const side of SIDES) {
      const id = jobId(style, side);
      if (have?.[side]) {
        own.add(id);
        judged.add(id);
        continue;
      }
      const cand = check.items(verdicts)?.[id]?.themeCandidate;
      if (!cand?.[side]) continue;
      merged[side] = cand[side];
      if (!merged.exclude && cand.exclude) merged.exclude = cand.exclude;
      judged.add(id);
    }
    if (!merged.setup && !merged.payoff) continue;
    if (style === TRIBES) file.tribes!.labels = merged;
    else file.styles[style]!.labels = merged;
  }
  return { config: { ...config, themeRules: file }, own, judged };
}

/** Whether a card does a side's job in one form, at 60 or at 100 cards. */
function onSide(card: CardRecord, style: CompiledStyle, side: ThemeSide, reading: boolean) {
  const text = ruleText(card);
  return ([60, 100] as const).some((size) => {
    const s = reading
      ? sideRules(card, style, side, size, text)
      : { rules: style[side], labels: false };
    const exclude = s.labels ? (style.reading?.exclude ?? []) : style.exclude;
    return (
      s.rules.some((c) => ruleMatches(card, c, text, size)) &&
      !exclude.some((c) => ruleMatches(card, c, text, size))
    );
  });
}

interface Split {
  id: string;
  both: CardRecord[];
  /** Of `both`, cards its label rules miss that an unread sentence keeps on the old rules. */
  fallback: CardRecord[];
  tags: CardRecord[];
  labels: CardRecord[];
}

function split(cards: CardRecord[], config: BulkBrewConfig, style: string, side: ThemeSide): Split {
  const s: Split = { id: jobId(style, side), both: [], fallback: [], tags: [], labels: [] };
  const fixed = style === TRIBES ? undefined : themeRulesFor(config).styles.get(style)!;
  for (const card of cards) {
    const styles = fixed
      ? [fixed]
      : typalTypes(card, config).flatMap((t) => themeStyleOf(config, `tribal:${t}`) ?? []);
    let t = false;
    let l = false;
    let viaLabels = false;
    for (const st of styles) {
      t ||= onSide(card, st, side, false);
      if (!onSide(card, st, side, true)) continue;
      l = true;
      viaLabels ||= sideRules(card, st, side, 60).labels || sideRules(card, st, side, 100).labels;
    }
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
  const base: BulkBrewConfig = loadConfigDir(path.join(ROOT, 'config'));
  const problems = validateConfig(base);
  if (problems.length) {
    console.error('config problems:', problems);
    return 1;
  }
  const verdicts = check.load();
  const only = option('jobs')?.split(',');
  check.initSeeds(verdicts, only, option('seed'));
  const { config, own, judged } = withCandidates(base, verdicts);
  const cards = pack.cards.filter((c) => !c.unset && cardIsRead(c));
  const splits: Split[] = [];
  const drawn: Drawn[] = [];
  for (const style of styleIds(config))
    for (const side of SIDES) {
      if (!judged.has(jobId(style, side))) continue;
      const s = split(cards, config, style, side);
      splits.push(s);
      drawn.push(check.draw(s.id, s.tags, s.labels));
    }

  const chosen = only ? drawn.filter((s) => only.includes(s.id)) : drawn;
  if (arg('packets'))
    return check.writePackets(
      chosen,
      index.dataVersion,
      arg('unjudged') ? verdicts : undefined,
      (id) => [
        `# Does each card do this job in a themed deck?`,
        '',
        `The job: ${PURPOSES[id] ?? id}`,
        '',
        'Read each card below by its printed text and the job above, nothing else: what the card does in a typical game in a deck of its colors, in a 60-card or Commander deck. For each card answer "yes" (it does the job), "no" (it does not), or "arguable" (reasonable players would split, or it depends on something the job does not settle), with one short reason in plain words.',
        '',
      ],
    );
  if (arg('collect')) return check.collect(drawn, index.dataVersion, verdicts);

  const out: string[] = [
    '# Theme jobs on labels',
    '',
    `Written by \`npm run themes:compare\` from \`config/theme-rules.json\` version ${config.themeRules.version} on data ${index.dataVersion}. Each style's setup and payoff rules over the labeller's reading (\`config/README.md\`, "theme-rules.json") against its tag and text rules, over every card of the labelled pack outside the Un-sets, at 60 or at 100 cards. "Labels" is the job as a deck reads it: a card the labeller did not read whole keeps the jobs its tag and text rules give and its label rules miss ("by fallback"). A tribe card counts when it does the job for any creature type it names. Bulk is commons and uncommons.`,
    '',
    '## Cards per job',
    '',
    table(
      [
        'Job',
        'Both',
        'Of them by fallback',
        'Tags only',
        'Labels only',
        'Bulk both',
        'Bulk tags only',
        'Bulk labels only',
      ],
      splits.map((s) => [
        s.id,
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
    `Each one-sided group got a seeded sample of up to ${SAMPLE_SIZE} cards, commons and uncommons first (\`${SEED}\`, or the job's own seed where it was judged again: ${
      drawn
        .filter((s) => check.seeds.has(s.id))
        .map((s) => `${s.id} \`${check.seedOf(s.id)}\``)
        .join(', ') || 'none'
    }). A fresh judge per job read each card's printed text against the job's purpose below, without knowing which side gave it the job, and answered yes, no, or arguable. On a tags-only card a no means the new reading is right and a yes that the old one was; on a labels-only card the other way round. A job moves to labels when, in each group with cards, "new right" is at least ${CLEAR_RATIO} times "old right" (and above 0). The answers, with a reason for each, are in \`eval/themes-on-labels.json\`.`,
    '',
  ];
  const { rows, notes, bad } = check.verdicts(
    drawn,
    verdicts,
    (id) => id,
    (id) => (own.has(id) ? 'labels' : 'tags'),
    'theme-rules.json',
  );
  // Jobs with no rules over the reading: the verdict file says why they stay on tags.
  for (const [id, v] of Object.entries(check.items(verdicts) ?? {}))
    if (!drawn.some((s) => s.id === id)) notes.push(`- **${id}** (tags, not compared): ${v.why}`);
  out.push(
    table(
      [
        'Job',
        'Group',
        'Sampled',
        'Judged',
        'New right',
        'Old right',
        'Arguable',
        'Rule',
        'Theme-rules.json',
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
    ...splits.map((s) => `- **${s.id}**: ${PURPOSES[s.id] ?? s.id}`),
    '',
  );
  writeFileSync(SUMMARY, out.join('\n'));
  console.log(`wrote ${path.relative(ROOT, SUMMARY)}`);
  check.writeSamples('Theme jobs on labels', drawn, verdicts, (id) => id, true);
  return bad ? 1 : 0;
}

process.exitCode = main();
