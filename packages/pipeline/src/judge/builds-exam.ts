// The exam for a Commander change (docs/judge.md, "At 100 cards"): this build's
// best fit against another build's, for every plain-pool request whose decks
// differ, and the same new decks with their plan cards swapped for the weakest
// the pool has (the sabotage). It prints counts only, never a deck.
//
// Usage: npm run judge:builds-exam -- --seed-prefix <p> --old <checkout of the shipped build>
//          [--commanders 2] [--name design-<p>]
// Make the pools first: npm run review:pools -- --seed-prefix <p> --plain <n> --themes 0

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type * as CoreModule from '@bulk-brew/core';
import {
  BuildError,
  checkDeck,
  commanderCandidates,
  isLand,
  listCandidates,
  namedTribes,
  themeJobsOf,
  themeStyles,
  type BulkBrewConfig,
  type CardIndex,
  type CardRecord,
  type Deck as BuiltDeck,
  type Pool,
  type Settings,
} from '@bulk-brew/core';
import { PACK_FILE } from '../build.ts';
import { loadConfigDir } from '../check-config.ts';
import { arg, hash32, ROOT } from '../corpus.ts';
import { createContext, loadPool } from '../review/build.ts';
import { seedPrefixProblem } from '../review/pools.ts';
import { COMMANDERS, isPartner, pickCommanders } from '../review/requests.ts';
import { deckOf, writeJudgeFile, type Answers, type Pair } from './exam-files.ts';
import { loadJudge } from './plant.ts';

type Core = typeof CoreModule;
/** A deck's cards by id, basics among them, the commander left out. */
type List = Map<string, number>;

interface Build {
  core: Core;
  index: CardIndex;
  config: BulkBrewConfig;
  settings: Settings;
}

/** Another checkout's core with its own config and learned data, on this checkout's card pack. */
async function buildAt(root: string): Promise<Build> {
  const entry = path.join(root, 'packages', 'core', 'src', 'index.ts');
  if (!existsSync(entry)) throw new Error(`no core at ${entry}`);
  const core = (await import(pathToFileURL(entry).href)) as Core;
  const pack = path.join(ROOT, 'data', 'packs', PACK_FILE);
  const index = new core.CardIndex(core.parsePack(readFileSync(pack, 'utf8')));
  const { data } = core.parseLearnedData(
    readFileSync(path.join(root, 'data', 'learned.json'), 'utf8'),
  );
  if (data) index.learned = data;
  const settings = JSON.parse(
    readFileSync(path.join(root, 'config', 'settings.defaults.json'), 'utf8'),
  ) as Settings;
  return { core, index, config: loadConfigDir(path.join(root, 'config')), settings };
}

function listOf(deck: BuiltDeck, index: CardIndex, config: BulkBrewConfig): List {
  const out: List = new Map();
  const add = (id: string, n: number) => out.set(id, (out.get(id) ?? 0) + n);
  for (const c of deck.cards) if (c.cardId !== deck.commander) add(c.cardId, c.qty);
  for (const [color, n] of Object.entries(deck.basics))
    if (n)
      add(index.find(config.landRules.basics.names[color as keyof typeof deck.basics]!)!.id, n);
  return out;
}

const same = (x: List, y: List) => x.size === y.size && [...x].every(([id, n]) => y.get(id) === n);

/**
 * The deck with its plan cards swapped for the plan's weakest cards in the
 * pool, one for one and strongest out first, or undefined when the deck
 * follows no plan. A pool with fewer spare plan cards than the deck holds
 * swaps as many as it has.
 */
export function sabotage(
  list: ReadonlyMap<string, number>,
  spare: readonly { id: string; strength: number }[],
  plan: readonly { id: string; strength: number }[],
): List {
  const byId = (x: { id: string }, y: { id: string }) => (x.id < y.id ? -1 : 1);
  const weak = spare
    .filter((c) => !list.has(c.id))
    .sort((x, y) => x.strength - y.strength || byId(x, y));
  const strong = plan
    .filter((c) => list.has(c.id))
    .sort((x, y) => y.strength - x.strength || byId(x, y));
  const out = new Map(list);
  strong.slice(0, weak.length).forEach((c, i) => {
    out.delete(c.id);
    out.set(weak[i]!.id, 1);
  });
  return out;
}

/** The pool's cards with a job in the deck's style, as the theme rules read them. */
function planCards(b: Build, pool: Pool, deck: BuiltDeck, commander: CardRecord) {
  const tribes = namedTribes(b.config, commander);
  const at = themeStyles(b.config, tribes).indexOf(deck.archetype);
  if (at < 0) return [];
  return listCandidates(pool, b.index, b.config, b.settings, commander.identity, 100)
    .map((c) => c.facts)
    .filter(
      (f) => f.spell && f.card.id !== commander.id && themeJobsOf(b.config, f, 100, tribes)[at],
    )
    .map((f) => ({ id: f.card.id, strength: f.strength }));
}

async function main(): Promise<number> {
  const prefix = arg('seed-prefix');
  const old = arg('old');
  const problem = prefix ? seedPrefixProblem(prefix) : 'is missing';
  if (!prefix || problem || !old) {
    console.error(problem ? `--seed-prefix ${problem}` : '--old needs the path of a checkout');
    return 2;
  }
  const count = Number(arg('commanders') ?? COMMANDERS);
  const name = arg('name') ?? `design-${prefix}`;
  const ctx = createContext();
  const now: Build = { core: await import('@bulk-brew/core'), ...ctx };
  const then = await buildAt(path.resolve(old));
  const judge = loadJudge();
  const dir = path.join(ROOT, 'data', 'review', 'pools', 'plain');
  const files = readdirSync(dir).filter((f) => f.startsWith(`${prefix}-`) && f.endsWith('.json'));
  if (!files.length) throw new Error(`no plain pools with the prefix ${prefix}`);

  const exam: Pair[] = [];
  const harmed: Pair[] = [];
  const key: Answers = {};
  const harmedKey: Answers = {};
  const n = { requests: 0, refused: 0, plans: 0, differ: 0, elsewhere: 0, swapped: 0 };
  const flawed = { now: 0, then: 0 };
  const findings = { now: 0, then: 0 };
  const kinds = { now: new Map<string, number>(), then: new Map<string, number>() };
  const styles = new Map<string, number>();
  const card = (id: string) => now.index.get(id)!;
  const deckText = (list: List, commander: string) => deckOf(now.index, [...list], [commander]);
  const pair = (id: string, mine: List, other: List, commander: string): [Pair, 'a' | 'b'] => {
    const first = hash32(id) % 2 === 0;
    const [a, b] = first ? [mine, other] : [other, mine];
    const decks = { a: deckText(a, commander), b: deckText(b, commander) };
    return [{ id, kind: 'damaged', size: 100, ...decks }, first ? 'a' : 'b'];
  };
  const check = (list: List, commander: string, who: 'now' | 'then') => {
    const found = checkDeck(
      {
        size: 100,
        cards: [...list].map(([id, qty]) => ({ card: card(id), qty })),
        commanders: [card(commander)],
      },
      now.config,
      judge,
    );
    if (found.length) flawed[who]++;
    findings[who] += found.length;
    for (const f of found) kinds[who].set(f.id, (kinds[who].get(f.id) ?? 0) + 1);
  };

  for (const f of files.sort()) {
    const { pool } = loadPool(path.join(dir, f), now.index);
    const listed = commanderCandidates(pool, now.index, now.config, now.settings);
    const picks = pickCommanders(
      listed.map((c) => ({ ...c, partner: isPartner(card(c.id)) })),
      undefined,
      count,
    );
    for (const [i, pick] of picks.entries()) {
      n.requests++;
      const build = (b: Build) =>
        b.core.buildDeck(
          { size: 100, colors: [], commander: pick.id, settings: b.settings },
          pool,
          b.index,
          b.config,
        );
      let mine, theirs;
      try {
        mine = build(now);
        theirs = build(then);
      } catch (err) {
        // The old checkout has its own BuildError class.
        if (!(err instanceof BuildError) && (err as Error).name !== 'BuildError') throw err;
        n.refused++;
        continue;
      }
      const planned = mine.explanation.pick?.plan === true;
      if (planned) {
        n.plans++;
        styles.set(mine.deck.archetype, (styles.get(mine.deck.archetype) ?? 0) + 1);
      }
      const x = listOf(mine.deck, now.index, now.config);
      const y = listOf(theirs.deck, then.index, then.config);
      check(x, pick.id, 'now');
      check(y, pick.id, 'then');
      if (same(x, y)) continue;
      n.differ++;
      if (!planned) n.elsewhere++;
      const id = `${name}-${path.basename(f, '.json').split('-').at(-1)}-${i + 1}`;
      const source = { better: 'this build', worse: 'the shipped build' };
      const [p, better] = pair(id, x, y, pick.id);
      exam.push(p);
      key[id] = { better, set: mine.deck.archetype, source };
      if (!planned) continue;
      const cards = planCards(now, pool, mine.deck, card(pick.id));
      const worse = sabotage(x, cards, cards);
      n.swapped += [...x.keys()].filter((c) => !worse.has(c) && !isLand(card(c))).length;
      const [q, side] = pair(`${id}-sabotage`, worse, y, pick.id);
      harmed.push(q);
      harmedKey[q.id] = {
        better: side,
        set: mine.deck.archetype,
        source: { ...source, better: 'this build, sabotaged' },
      };
    }
  }
  writeJudgeFile('exams', name, { name, pairs: exam });
  writeJudgeFile('keys', name, key);
  writeJudgeFile('exams', `${name}-sabotage`, { name: `${name}-sabotage`, pairs: harmed });
  writeJudgeFile('keys', `${name}-sabotage`, harmedKey);

  const share = (k: number) => `${k} of ${n.requests} (${Math.round((100 * k) / n.requests)}%)`;
  const counts = (m: Map<string, number>) =>
    [...m]
      .sort()
      .map(([k, v]) => `${k} ${v}`)
      .join(', ') || 'none';
  console.log(`${files.length} pools, ${n.requests} requests, ${n.refused} neither build can fill`);
  console.log(`follow their commander's plan: ${share(n.plans)}: ${counts(styles)}`);
  console.log(`decks that differ: ${share(n.differ)}, ${n.elsewhere} of them without a plan`);
  console.log(
    `sabotage: ${harmed.length} decks, ${(n.swapped / Math.max(1, harmed.length)).toFixed(1)} plan cards swapped in each`,
  );
  for (const [who, label] of [
    ['now', 'this build'],
    ['then', 'shipped build'],
  ] as const)
    console.log(
      `${label}: ${flawed[who]} decks with a finding, ${findings[who]} findings (${counts(kinds[who])})`,
    );
  console.log(`written: ${name} (${exam.length} pairs) and ${name}-sabotage`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  process.exitCode = await main();
