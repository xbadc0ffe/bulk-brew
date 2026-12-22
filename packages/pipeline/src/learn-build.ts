// Learn from real decks: turn the reference corpus (MTGJSON's preconstructed
// decks and 17Lands draft decks) and Commander Spellbook's combos into the
// learned data the builder reads. Developer-side only; everything it writes
// is aggregate, rounded numbers keyed by oracle id, tag, or style, never a
// source's deck lists.
//
// - config/learned/plans.json: plan profiles per style and size.
// - config/learned/tags.json: tag fit per style and tag pairs.
// - data/learned.json: per-card plan fit, card pairs, and combos; copied
//   into the app's public/data/.
//
// Only the corpus's train split is learned from, so corpus:eval's test split
// stays decks the builder never saw.
//
// Roles are read as the builder reads them (factsFor, roles.ts), and a deck's
// roles read labels only on a pack with the labeller's reading. So the plan
// profiles' role spreads and the plan weights are learned twice: with the
// pack's reading set aside (roles on tags) and as the pack carries it (the
// size's `labels`), and the builder takes the pair its own pack reads
// (learnedSize). Nothing else reads roles, so the rest is learned once.
//
// Usage: npm run learn:build                (--since 2015 for products, as corpus:eval)
//        needs a pack with the reading: npm run labels:apply first

import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  CardIndex,
  factsFor,
  learnedAt,
  LearnedCards,
  LEARNED_FILES,
  LEARNED_SCHEMA,
  parseLearnedData,
  parsePack,
  validateLearnedConfig,
  type BulkBrewConfig,
  type CardRecord,
  type ClassShares,
  type DeckSize,
  type LearnedDataFile,
  type LearnedOnLabels,
  type LearnedPlan,
  type LearnedPlanSize,
  type LearnedPlansConfig,
  type LearnedTagsConfig,
  type Settings,
  type Spread,
} from '@bulk-brew/core';
import { PACK_FILE } from './build.ts';
import { calibrate, calibrationCases } from './calibrate.ts';
import { loadConfigDir } from './check-config.ts';
import {
  arg,
  hash32,
  loadCorpus,
  noiseSource,
  quantile,
  recordsOf,
  ROOT,
  SIZES,
  splitOf,
  type CorpusDeck,
} from './corpus.ts';
import {
  bulkThemeShares,
  featureNames,
  featuresOf,
  MIN_PLAN_DECKS,
  planOf,
  SHAPE,
  type DeckPlan,
} from './plans.ts';
import { gunzipText, readTopLevel, SPELLBOOK_FILE, type SpellbookVariant } from './spellbook.ts';

const LEARNED_DIR = path.join(ROOT, 'config', 'learned');
const DATA_FILE = path.join(ROOT, 'data', 'learned.json');
const APP_DATA_DIRS = ['apps/web/public/data'];
const TRIBAL = 'tribal:';

const r2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Added to both shares before a lift is taken, so a tag on one card in a
 * thousand cannot show a lift of 50 from a handful of copies.
 */
const SMOOTH = 0.01;
/** Tags about printing history or jokes, not what a card does. */
const IGNORED_TAG = /^(meme|deprecated-|interrupt$|cycle-|reprint|french-vanilla$|vanilla$)/;
const smoothLift = (share: number, base: number) => (share + SMOOTH) / (base + SMOOTH);
/** Tags that only say which color a card is; pairs of them are colors, not synergy. */
const COLOR_TAG = /-effect$/;
/** A card's fit to a plan is capped here. */
const MAX_FIT = 4;
/** Pseudo-decks a card's rate in a plan's decks is shrunk with, toward its rate everywhere. */
const PSEUDO_DECKS = 8;
const r3 = (n: number) => Math.round(n * 1000) / 1000;

function spreadOf(xs: number[]): Spread | null {
  const v = xs.filter((x) => !Number.isNaN(x));
  if (v.length === 0) return null;
  return [r3(quantile(v, 0.25)), r3(quantile(v, 0.5)), r3(quantile(v, 0.75))];
}

interface Labeled {
  deck: CorpusDeck;
  /** The deck's cards as the pack without its reading holds them: roles on tags. */
  cards: [CardRecord, number][];
  /** The same cards as the pack reads them: roles on labels. */
  read: [CardRecord, number][];
  plan: DeckPlan;
}

/** The two readings a deck's roles may have, each with the index that holds its card records. */
interface Reading {
  index: CardIndex;
  cards: (d: Labeled) => [CardRecord, number][];
}

/** Spell copies per tag, and spells in all, for one deck. */
function tagCounts(
  cards: readonly [CardRecord, number][],
  index: CardIndex,
  config: BulkBrewConfig,
): { spells: number; tags: Map<string, number> } {
  const tags = new Map<string, number>();
  let spells = 0;
  for (const [card, qty] of cards) {
    if (!factsFor(index, config, card).spell) continue;
    spells += qty;
    for (const t of card.tags) tags.set(t, (tags.get(t) ?? 0) + qty);
  }
  return { spells, tags };
}

/** Mean share of spell copies carrying each tag, over a list of decks. */
function tagShares(
  decks: readonly Labeled[],
  index: CardIndex,
  config: BulkBrewConfig,
): Map<string, number> {
  const sum = new Map<string, number>();
  for (const d of decks) {
    const { spells, tags } = tagCounts(d.cards, index, config);
    for (const [t, n] of tags) sum.set(t, (sum.get(t) ?? 0) + n / Math.max(1, spells));
  }
  for (const [t, v] of sum) sum.set(t, v / Math.max(1, decks.length));
  return sum;
}

function profile(
  decks: readonly Labeled[],
  style: string,
  size: DeckSize,
  source: LearnedPlan['source'],
  reading: Reading,
  config: BulkBrewConfig,
  ownTribe = false,
): LearnedPlan {
  const { index } = reading;
  const rows = decks.map((d) =>
    featuresOf(reading.cards(d), size, ownTribe ? d.plan.plan : style, index, config),
  );
  const n = featureNames(config, size).length;
  const lands = decks.map((d) =>
    reading.cards(d).reduce((a, [c, q]) => a + (factsFor(index, config, c).spell ? 0 : q), 0),
  );
  return {
    decks: decks.length,
    source,
    q: Array.from({ length: n }, (_, i) => spreadOf(rows.map((r) => r[i]!))),
    lands: spreadOf(lands) ?? [0, 0, 0],
  };
}

/** One size's plan profiles, its roles read one way. */
function planProfiles(
  decks: readonly Labeled[],
  size: DeckSize,
  styles: readonly string[],
  reading: Reading,
  config: BulkBrewConfig,
): LearnedPlanSize {
  const all = profile(decks, SHAPE, size, 'plan', reading, config).q;
  // Theme features exist only for a deck with a theme: their spread is over every themed deck against its own plan, as corpus:eval scales them.
  const themed = profile(
    decks.filter((d) => d.plan.plan !== SHAPE),
    SHAPE,
    size,
    'plan',
    reading,
    config,
    true,
  ).q;
  const block: LearnedPlanSize = {
    features: featureNames(config, size),
    all: all.map((s, i) => s ?? themed[i] ?? null),
    plans: {},
  };
  const shape = decks.filter((d) => d.plan.plan === SHAPE);
  if (shape.length) block.plans[SHAPE] = profile(shape, SHAPE, size, 'plan', reading, config);
  // Each plain shape from the unthemed decks whose curve reads as it.
  for (const id of ['aggro', 'midrange', 'control']) {
    const own = shape.filter((d) => d.plan.shape === id);
    if (own.length >= MIN_PLAN_DECKS)
      block.plans[id] = profile(own, SHAPE, size, 'plan', reading, config);
  }
  const tribal = decks.filter((d) => d.plan.plan.startsWith(TRIBAL));
  if (tribal.length)
    block.plans.tribal = profile(tribal, 'tribal', size, 'plan', reading, config, true);
  for (const style of styles) {
    const running = decks.filter((d) => d.plan.plan === style);
    const meeting = decks.filter((d) => d.plan.met.includes(style));
    if (running.length >= MIN_PLAN_DECKS)
      block.plans[style] = profile(running, style, size, 'plan', reading, config);
    else if (meeting.length > 0)
      block.plans[style] = profile(meeting, style, size, 'met', reading, config);
  }
  return block;
}

/**
 * The role spreads of profiles learned with roles on labels, beside the same
 * profiles on tags. Every other feature reads no role, so it must come out the
 * same both ways; a difference is a bug in the reading split.
 */
function onLabels(tags: LearnedPlanSize, labels: LearnedPlanSize, size: DeckSize): LearnedOnLabels {
  const at = tags.features.flatMap((f, i) => (f.startsWith('role ') ? [i] : []));
  const pick = (q: (Spread | null)[]) => at.map((i) => q[i] ?? null);
  const same = (a: (Spread | null)[], b: (Spread | null)[]) =>
    a.every((s, i) => at.includes(i) || JSON.stringify(s) === JSON.stringify(b[i]));
  if (!same(tags.all, labels.all))
    throw new Error(`${size}: features that read no role differ between the readings`);
  for (const [style, p] of Object.entries(tags.plans))
    if (
      !labels.plans[style] ||
      !same(p.q, labels.plans[style].q) ||
      p.decks !== labels.plans[style].decks
    )
      throw new Error(`${size} ${style}: features that read no role differ between the readings`);
  return {
    features: at.map((i) => tags.features[i]!),
    all: pick(labels.all),
    plans: Object.fromEntries(Object.entries(labels.plans).map(([s, p]) => [s, pick(p.q)])),
  };
}

async function main(): Promise<number> {
  const since = arg('since') ?? '2015';
  const t0 = Date.now();
  const packText = readFileSync(path.join(ROOT, 'data', 'packs', PACK_FILE), 'utf8');
  // The pack as read, and a second copy with its reading set aside (parsed apart: a
  // card stays tied to the tables of the pack that read it).
  const asRead = new CardIndex(parsePack(packText));
  if (!asRead.read) {
    console.error(
      'data/packs/cards.json carries no reading this build reads; run npm run labels:apply first',
    );
    return 1;
  }
  const bare = parsePack(packText);
  delete bare.reading;
  const index = new CardIndex(bare);
  const config = loadConfigDir(path.join(ROOT, 'config'));
  delete config.learned;
  const corpus = loadCorpus();
  const source = noiseSource(index);
  const bulk = bulkThemeShares(index, config, source);
  const styles = config.archetypes.archetypes.filter((a) => a.kind === 'synergy').map((a) => a.id);
  const log = (msg: string) => console.log(`${((Date.now() - t0) / 1000).toFixed(0)}s ${msg}`);
  const onTags: Reading = { index, cards: (d) => d.cards };
  const read: Reading = { index: asRead, cards: (d) => d.read };

  // ---- Label the train split with the plan each deck runs.
  const bySize = new Map<DeckSize, Labeled[]>();
  for (const size of SIZES) {
    const list: Labeled[] = [];
    for (const deck of corpus.decks) {
      // The owner's own lists are never a tuning target.
      if (deck.size !== size || deck.source === 'local' || splitOf(deck.id) !== 'train') continue;
      if (deck.released && deck.released.slice(0, 4) < since) continue;
      const commander =
        size === 100 && deck.commander?.length === 1 ? index.get(deck.commander[0]!) : undefined;
      if (size === 100 && !commander) continue;
      const cards = recordsOf(index, deck.cards);
      list.push({
        deck,
        cards,
        read: recordsOf(asRead, deck.cards),
        plan: planOf(cards, size, index, config, bulk, commander),
      });
    }
    bySize.set(size, list);
    log(`${size}: ${list.length} train decks labeled`);
  }

  // ---- 1. Plan profiles per style and size.
  const plans: LearnedPlansConfig = { version: '', bulkShare: {}, tribeShare: {}, sizes: {} };
  const r4 = (n: number) => Math.round(n * 10000) / 10000;
  const round4 = (shares: ClassShares) =>
    Object.fromEntries(Object.entries(shares).map(([c, v]) => [c, r4(v)])) as ClassShares;
  for (const [s, v] of bulk.styles) plans.bulkShare[s] = round4(v);
  for (const [t, v] of bulk.tribes) plans.tribeShare[t] = round4(v);
  for (const size of SIZES) {
    const decks = bySize.get(size)!;
    const block = planProfiles(decks, size, styles, onTags, config);
    block.labels = onLabels(block, planProfiles(decks, size, styles, read, config), size);
    plans.sizes[String(size) as '100'] = block;
  }
  log('plan profiles done');

  // ---- 2. Tag fit per style: tags a style's real decks play more than real decks in general.
  const fitSum = new Map<string, Map<string, { w: number; v: number }>>();
  const addFit = (style: string, tag: string, lift: number, w: number) => {
    let m = fitSum.get(style);
    if (!m) fitSum.set(style, (m = new Map()));
    const e = m.get(tag) ?? { w: 0, v: 0 };
    e.w += w;
    e.v += w * lift;
    m.set(tag, e);
  };
  const allShares = new Map<DeckSize, Map<string, number>>();
  for (const size of SIZES) {
    const decks = bySize.get(size)!;
    // Draft decks are many; a sample keeps the work and the weight in line with other sizes.
    const sample = decks.length > 4000 ? sampleOf(decks, 4000) : decks;
    const all = tagShares(sample, index, config);
    allShares.set(size, all);
    const groups = new Map<string, Labeled[]>();
    for (const d of sample) {
      const key = d.plan.plan.startsWith(TRIBAL) ? 'tribal' : d.plan.plan;
      if (key === SHAPE) continue;
      groups.set(key, [...(groups.get(key) ?? []), d]);
    }
    for (const [style, list] of groups) {
      if (list.length < 3) continue;
      const shares = tagShares(list, index, config);
      for (const [tag, share] of shares) {
        const base = all.get(tag) ?? 0;
        if (share < 0.03 || IGNORED_TAG.test(tag)) continue;
        const lift = smoothLift(share, base);
        if (lift >= 1.3) addFit(style, tag, lift, Math.min(list.length, 50));
      }
    }
  }
  log('corpus tag fit done');

  const tags: LearnedTagsConfig = { version: '', fit: {}, pairs: [] };
  for (const [style, m] of [...fitSum.entries()].sort()) {
    const list = [...m.entries()]
      .map(([t, e]) => [t, e.v / e.w, e.w] as const)
      .filter(([, lift, w]) => lift >= 1.4 && w >= 20)
      .sort((a, b) => b[1] * Math.sqrt(b[2]) - a[1] * Math.sqrt(a[2]) || (a[0] < b[0] ? -1 : 1))
      .slice(0, 40);
    tags.fit[style] = Object.fromEntries(list.map(([t, lift]) => [t, r2(lift)]));
  }

  // ---- 3. Tag pairs: tags real decks hold together more often than their shares predict.
  // Tags that define a role (removal, card draw, ramp) are left out: every deck plays them at the
  // template's counts, and their pairs mostly say which colors go together.
  const roleTags = new Set(
    config.roles.roles.flatMap((r) =>
      r.match.flatMap((c) => [...(c.anyTags ?? []), ...(c.allTags ?? [])]),
    ),
  );
  for (const t of index.pack.cards.flatMap((c) => c.tags))
    if (/^(removal-|burn-|counterspell|bounce|sweeper|wrath)/.test(t)) roleTags.add(t);
  const pairSum = new Map<string, { w: number; v: number }>();
  for (const size of SIZES) {
    const decks = bySize.get(size)!;
    const sample = decks.length > 2500 ? sampleOf(decks, 2500) : decks;
    const all = allShares.get(size)!;
    const top = new Set(
      [...all.entries()]
        .filter(([t]) => !IGNORED_TAG.test(t) && !COLOR_TAG.test(t) && !roleTags.has(t))
        .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
        .slice(0, 220)
        .map(([t]) => t),
    );
    // Pairs count copies of two different cards: a card carrying both tags is one card, not a pair.
    const joint = new Map<string, number>();
    for (const d of sample) {
      const { spells, tags: tc } = tagCounts(d.cards, index, config);
      const s = Math.max(1, spells);
      const list = [...tc.entries()]
        .filter(([t]) => top.has(t))
        .sort((a, b) => (a[0] < b[0] ? -1 : 1));
      const same = new Map<string, number>();
      for (const [card, qty] of d.cards) {
        if (!factsFor(index, config, card).spell) continue;
        const own = card.tags.filter((t) => top.has(t)).sort();
        for (let i = 0; i < own.length; i++)
          for (let j = i + 1; j < own.length; j++) {
            const k = `${own[i]}|${own[j]}`;
            same.set(k, (same.get(k) ?? 0) + qty * qty);
          }
      }
      for (let i = 0; i < list.length; i++)
        for (let j = i + 1; j < list.length; j++) {
          const k = `${list[i]![0]}|${list[j]![0]}`;
          const across = list[i]![1] * list[j]![1] - (same.get(k) ?? 0);
          if (across > 0) joint.set(k, (joint.get(k) ?? 0) + across / (s * s));
        }
    }
    const shares = tagShares(sample, index, config);
    for (const [k, sum] of joint) {
      const [a, b] = k.split('|') as [string, string];
      const expected = (shares.get(a) ?? 0) * (shares.get(b) ?? 0);
      const lift = (sum / sample.length + SMOOTH * SMOOTH) / (expected + SMOOTH * SMOOTH);
      if (Number.isFinite(lift) && lift >= 1.5) {
        const e = pairSum.get(k) ?? { w: 0, v: 0 };
        e.w += 1;
        e.v += lift;
        pairSum.set(k, e);
      }
    }
  }
  // Tags that mostly sit on the same cards (a tag and its parent, or two names for one ability) are not a pair.
  const overlap = tagOverlap(
    index,
    config,
    new Set([...pairSum.keys()].flatMap((k) => k.split('|'))),
  );
  tags.pairs = [...pairSum.entries()]
    .filter(([k, e]) => e.w >= 2 && (overlap.get(k) ?? 0) < 0.5)
    .map(
      ([k, e]) =>
        [...(k.split('|') as [string, string]), r2(e.v / e.w)] as [string, string, number],
    )
    .sort((a, b) => b[2] - a[2] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : 1))
    .slice(0, 1500);
  log(`tag pairs: ${tags.pairs.length}`);

  // ---- 4. Card level: plan fit, card pairs, combos.
  const ids: string[] = [];
  const idx = new Map<string, number>();
  const ref = (id: string) => {
    let i = idx.get(id);
    if (i === undefined) {
      i = ids.length;
      ids.push(id);
      idx.set(id, i);
    }
    return i;
  };

  // Plan fit from the corpus.
  const cardFit = new Map<string, Map<string, number>>();
  const setFit = (style: string, id: string, lift: number) => {
    let m = cardFit.get(style);
    if (!m) cardFit.set(style, (m = new Map()));
    m.set(id, Math.max(m.get(id) ?? 0, lift));
  };
  // Corpus lift, shrunk toward no lift with pseudo-decks so a card seen only in a rare
  // style's few decks does not read as a perfect fit, and at 40 within one set, so a
  // set's main archetype does not lift every card printed in it.
  for (const size of SIZES) {
    const minDecks = size === 40 ? 15 : 4;
    const groups = new Map<string, Labeled[]>();
    for (const d of bySize.get(size)!) {
      const key = size === 40 ? (d.deck.id.split(':')[1] ?? '') : 'all';
      let list = groups.get(key);
      if (!list) groups.set(key, (list = []));
      list.push(d);
    }
    for (const [, decks] of [...groups.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
      const inAll = new Map<string, number>();
      const inPlan = new Map<string, Map<string, number>>();
      const planDecks = new Map<string, number>();
      for (const d of decks) {
        const style = d.plan.plan;
        planDecks.set(style, (planDecks.get(style) ?? 0) + 1);
        const m = inPlan.get(style) ?? new Map<string, number>();
        inPlan.set(style, m);
        for (const [card] of d.cards) {
          if (!factsFor(index, config, card).spell) continue;
          inAll.set(card.id, (inAll.get(card.id) ?? 0) + 1);
          m.set(card.id, (m.get(card.id) ?? 0) + 1);
        }
      }
      for (const [style, m] of inPlan) {
        if (style === SHAPE || style.startsWith(TRIBAL)) continue;
        const n = planDecks.get(style)!;
        for (const [id, k] of m) {
          if (k < minDecks) continue;
          const pAll = inAll.get(id)! / decks.length;
          const lift = (k + PSEUDO_DECKS * pAll) / (n + PSEUDO_DECKS) / pAll;
          if (lift >= 1.5) setFit(style, id, r2(Math.min(MAX_FIT, lift)));
        }
      }
    }
  }
  const fit: LearnedDataFile['fit'] = {};
  for (const [style, m] of [...cardFit.entries()].sort()) {
    fit[style] = [...m.entries()]
      .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
      .slice(0, 600)
      .map(([id, lift]) => [ref(id), r2(lift)]);
  }
  log('card plan fit done');

  // Card pairs from draft decks of one set and color pair, so a shared color is not mistaken for synergy.
  const pairs = draftPairs(bySize.get(40)!, index, config).map(
    ([a, b, v]) => [ref(a), ref(b), v] as [number, number, number],
  );
  log(`card pairs: ${pairs.length}`);

  // Combos from Commander Spellbook.
  const combos: LearnedDataFile['combos'] = [];
  const results: Record<string, string> = {};
  const sources: Record<string, string> = { corpus: corpus.dataVersion };
  const keep = new Set(config.builderWeights.combos?.results ?? []);
  if (existsSync(SPELLBOOK_FILE) && keep.size) {
    for await (const part of readTopLevel(gunzipText(SPELLBOOK_FILE))) {
      if (!part.item) {
        if (part.key === 'timestamp') sources.spellbook = String(part.value);
        continue;
      }
      if (part.key !== 'variants') continue;
      const v = part.value as SpellbookVariant;
      if (v.uses.length > 3 || v.requires.length > 0) continue;
      if ((v.status !== 'OK' && v.status !== 'E') || v.spoiler) continue;
      const kept = v.produces.filter((p) => p.feature.status === 'S' && keep.has(p.feature.name));
      if (kept.length === 0) continue;
      const cards = v.uses.map((u) => index.get(u.card.oracleId));
      if (cards.some((c) => !c)) continue;
      const legal = (v.legalities?.commander ? 1 : 0) | (v.legalities?.vintage ? 2 : 0);
      if (!legal) continue;
      // Two-card combos of any bracket; larger ones only in the brackets the builder weighs
      // (Core, Oddball, Powerful, Spicy, and Ruthless as a bonus), to keep the file small.
      const bracket = v.bracketTag ?? 'E';
      if (bracket === 'B' || (v.uses.length > 2 && !['C', 'O', 'P', 'S', 'R'].includes(bracket)))
        continue;
      const cmd = v.uses.findIndex((u) => u.mustBeCommander);
      for (const p of kept) results[String(p.feature.id)] = p.feature.name;
      combos.push([
        v.id,
        cards.map((c) => ref(c!.id)),
        cmd >= 0 ? ref(cards[cmd]!.id) : -1,
        kept.map((p) => p.feature.id).sort((a, b) => a - b),
        bracket,
        legal,
      ]);
    }
    combos.sort((a, b) => (a[0] < b[0] ? -1 : 1));
  }
  log(`combos: ${combos.length}`);

  // ---- Write, with versions that change only when the content does.
  const dataFile: LearnedDataFile = {
    schema: LEARNED_SCHEMA,
    version: '',
    sources,
    ids,
    fit,
    // Not read by this core; app builds up to 26.0.60 refuse a file without the list.
    commanders: [],
    pairs,
    combos,
    results,
  };
  // ---- 5. Calibrate best fit's plan choice on the train split (see calibrate.ts).
  const withLearned: BulkBrewConfig = { ...config, learned: { plans, tags } };
  const yard = withLearned;
  const settings = JSON.parse(
    readFileSync(path.join(ROOT, 'config', 'settings.defaults.json'), 'utf8'),
  ) as Settings;
  index.learned = new LearnedCards(dataFile);
  asRead.learned = index.learned;
  for (const size of SIZES) {
    const labeled = bySize.get(size)!;
    // A size that does not build with the learned plans needs no weights.
    if (!learnedAt(withLearned, size)) {
      log(`${size}: learned plans off, no plan choice to calibrate`);
      continue;
    }
    // Draft decks: the ones corpus:eval builds (the first 2,000 by hash), train split only.
    const evalDecks = new Set(
      corpus.decks
        .filter((d) => d.size === size)
        .sort((a, b) => hash32(a.id) - hash32(b.id) || (a.id < b.id ? -1 : 1))
        .slice(0, 2000)
        .map((d) => d.id),
    );
    const decks = labeled.filter((l) => size !== 40 || evalDecks.has(l.deck.id)).map((l) => l.deck);
    // Once per reading of the roles: the index decides which profiles plan scores read.
    const block = plans.sizes[String(size) as '100']!;
    for (const [name, on] of [
      ['tags', index],
      ['labels', asRead],
    ] as const) {
      const cases = calibrationCases(decks, size, on, withLearned, yard, bulk, source, settings);
      const fit = calibrate(cases);
      if (on === index) block.bias = fit.bias;
      else block.labels!.bias = fit.bias;
      log(
        `${size} (roles on ${name}): plan choice calibrated on ${cases.length} pools, ${Math.round(fit.themedHit * 100)}% of themed decks get their plan, ${fit.over.toFixed(1)} builds over the style-mix limits`,
      );
    }
  }

  plans.version = contentVersion(plans);
  tags.version = contentVersion(tags);
  dataFile.version = contentVersion(dataFile);
  const problems = validateLearnedConfig(
    { plans, tags },
    new Set(config.archetypes.archetypes.map((a) => a.id)),
  );
  const parsed = parseLearnedData(JSON.stringify(dataFile));
  if (problems.length || parsed.problems.length) {
    console.error('learned data problems:', [...problems, ...parsed.problems]);
    return 1;
  }
  mkdirSync(LEARNED_DIR, { recursive: true });
  writeFileSync(path.join(LEARNED_DIR, LEARNED_FILES.plans), `${JSON.stringify(plans)}\n`);
  writeFileSync(path.join(LEARNED_DIR, LEARNED_FILES.tags), `${JSON.stringify(tags)}\n`);
  writeFileSync(DATA_FILE, `${JSON.stringify(dataFile)}\n`);
  for (const dir of APP_DATA_DIRS) {
    mkdirSync(path.join(ROOT, dir), { recursive: true });
    copyFileSync(DATA_FILE, path.join(ROOT, dir, 'learned.json'));
  }
  const kb = (f: string) => `${Math.round(readFileSync(f).length / 1024)} KB`;
  log(
    `wrote config/learned (${kb(path.join(LEARNED_DIR, LEARNED_FILES.plans))} + ${kb(path.join(LEARNED_DIR, LEARNED_FILES.tags))}) and data/learned.json (${kb(DATA_FILE)})`,
  );
  return 0;
}

/** A deterministic sample of decks. */
function sampleOf<T extends { deck: CorpusDeck }>(list: readonly T[], n: number): T[] {
  return [...list].sort((a, b) => hash32(`s:${a.deck.id}`) - hash32(`s:${b.deck.id}`)).slice(0, n);
}

/**
 * Card pairs from draft decks: within one set and color pair, how much more
 * often two spells share a deck than their own rates predict. Kept when at
 * least 20 decks hold both and the lift is 1.5 or more.
 */
function draftPairs(
  decks: readonly Labeled[],
  index: CardIndex,
  config: BulkBrewConfig,
): [string, string, number][] {
  const groups = new Map<string, Labeled[]>();
  for (const d of decks) {
    if (d.deck.source !== 'draft') continue;
    // A deck's two main colors, by colored spell copies, so a light splash does not split groups.
    const weight = new Map<string, number>();
    for (const [c, q] of d.cards)
      if (factsFor(index, config, c).spell)
        for (const x of c.colors) weight.set(x, (weight.get(x) ?? 0) + q);
    const main = [...weight.entries()]
      .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
      .slice(0, 2)
      .map(([x]) => x)
      .sort()
      .join('');
    const set = d.deck.id.split(':')[1] ?? '';
    const key = `${set}:${main}`;
    groups.set(key, [...(groups.get(key) ?? []), d]);
  }
  const best = new Map<string, { lift: number; n: number }>();
  for (const [, list] of [...groups.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    if (list.length < 100) continue;
    const single = new Map<string, number>();
    const joint = new Map<string, number>();
    for (const d of list) {
      const spells = [
        ...new Set(d.cards.filter(([c]) => factsFor(index, config, c).spell).map(([c]) => c.id)),
      ].sort();
      for (const a of spells) single.set(a, (single.get(a) ?? 0) + 1);
      for (let i = 0; i < spells.length; i++)
        for (let j = i + 1; j < spells.length; j++) {
          const k = `${spells[i]}|${spells[j]}`;
          joint.set(k, (joint.get(k) ?? 0) + 1);
        }
    }
    const n = list.length;
    for (const [k, both] of joint) {
      if (both < 20) continue;
      const [a, b] = k.split('|') as [string, string];
      const lift = (both * n) / (single.get(a)! * single.get(b)!);
      if (lift < 1.5) continue;
      const prev = best.get(k);
      if (!prev || prev.n < both) best.set(k, { lift, n: both });
    }
  }
  return [...best.entries()]
    .sort(
      (a, b) =>
        b[1].lift * Math.sqrt(b[1].n) - a[1].lift * Math.sqrt(a[1].n) || (a[0] < b[0] ? -1 : 1),
    )
    .slice(0, 20000)
    .map(([k, v]) => {
      const [a, b] = k.split('|') as [string, string];
      return [a, b, r2(v.lift)];
    });
}

/** For each pair of the given tags, the share of the rarer tag's spells that carry both. */
function tagOverlap(
  index: CardIndex,
  config: BulkBrewConfig,
  wanted: Set<string>,
): Map<string, number> {
  const count = new Map<string, number>();
  const both = new Map<string, number>();
  for (const card of index.pack.cards) {
    if (!factsFor(index, config, card).spell) continue;
    const own = card.tags.filter((t) => wanted.has(t)).sort();
    for (const t of own) count.set(t, (count.get(t) ?? 0) + 1);
    for (let i = 0; i < own.length; i++)
      for (let j = i + 1; j < own.length; j++) {
        const k = `${own[i]}|${own[j]}`;
        both.set(k, (both.get(k) ?? 0) + 1);
      }
  }
  const out = new Map<string, number>();
  for (const [k, n] of both) {
    const [a, b] = k.split('|') as [string, string];
    out.set(k, n / Math.max(1, Math.min(count.get(a) ?? 0, count.get(b) ?? 0)));
  }
  return out;
}

/** A short hash of the content without its version, so an unchanged learn keeps its version. */
function contentVersion(o: { version: string }): string {
  const { version: _, ...rest } = o;
  return hash32(JSON.stringify(rest)).toString(36);
}

process.exitCode = await main();
