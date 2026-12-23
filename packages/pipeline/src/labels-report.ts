// Coverage of the labeller's effects layer (config/README.md, "labeller.json")
// over the whole pack: how many effect sentences it reads into records, by
// population and ability shape, which verbs it finds, and the shapes it leaves
// unread. Writes the short summary to eval/labels-coverage.md (committed) and
// the full unread work list to data/review/labels/unread.md.
//
// Usage: npm run labels:report

import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  cardEffects,
  checkLabeller,
  compileGrammar,
  fullyRead,
  parsePack,
  type CardEffects,
  type CardRecord,
  type EffectRecord,
  type Grammar,
  type LabellerConfig,
  type SentenceEffects,
} from '@bulk-brew/core';
import { PACK_FILE } from './build.ts';
import { loadConfigDir } from './check-config.ts';
import { ROOT } from './corpus.ts';

const PACK_PATH = path.join(ROOT, 'data', 'packs', PACK_FILE);
const GRAMMAR_PATH = path.join(ROOT, 'config', 'labeller.json');
const SUMMARY = path.join(ROOT, 'eval', 'labels-coverage.md');
const WORK_LIST = path.join(ROOT, 'data', 'review', 'labels', 'unread.md');

/** The labeller's grammar, checked against the card needs vocabulary it borrows. */
export function loadLabeller(root = ROOT): Grammar {
  const data: unknown = JSON.parse(
    readFileSync(path.join(root, 'config', 'labeller.json'), 'utf8'),
  );
  const needs = loadConfigDir(path.join(root, 'config')).cardNeeds;
  const problems = checkLabeller(data, needs);
  if (problems.length)
    throw new Error(
      `config/labeller.json has ${problems.length} problem(s):\n  - ${problems.join('\n  - ')}`,
    );
  return compileGrammar(data as LabellerConfig, needs);
}

type Population = 'all' | 'nonUn' | 'bulk';
const POPULATIONS: Population[] = ['all', 'nonUn', 'bulk'];
const POP_NAMES: Record<Population, string> = {
  all: 'Whole pack',
  nonUn: 'Without Un-sets',
  bulk: 'Commons and uncommons, without Un-sets',
};

function inPopulation(card: CardRecord, p: Population): boolean {
  if (p === 'all') return true;
  if (card.unset) return false;
  return p === 'nonUn' || card.rarity === 'common' || card.rarity === 'uncommon';
}

const pct = (n: number, d: number) => (d ? `${((100 * n) / d).toFixed(2)}%` : '-');

interface Tally {
  read: number;
  total: number;
}
const tally = (): Tally => ({ read: 0, total: 0 });

interface Shape {
  sentences: number;
  cards: Set<string>;
  bulk: Set<string>;
  examples: string[];
  text: string;
}

/** A markdown table padded as Prettier writes it, so the summary passes the format check. */
export function table(head: string[], rows: (string | number)[][]): string {
  const cells = [head, ...rows].map((r) => r.map((c) => String(c).replace(/\|/g, '\\|')));
  const width = head.map((_, i) => Math.max(3, ...cells.map((r) => [...(r[i] ?? '')].length)));
  const line = (r: string[]) =>
    `| ${r.map((c, i) => c + ' '.repeat(width[i]! - [...c].length)).join(' | ')} |`;
  return [
    line(cells[0]!),
    `| ${width.map((w) => '-'.repeat(w)).join(' | ')} |`,
    ...cells.slice(1).map(line),
  ].join('\n');
}

/** Every record, granted abilities' records included. */
function records(sentences: SentenceEffects[], out: EffectRecord[] = []): EffectRecord[] {
  for (const s of sentences)
    for (const r of s.effects) {
      out.push(r);
      for (const ga of r.granted ?? []) records(ga.sentences, out);
    }
  return out;
}

function main(): number {
  let grammar: Grammar;
  try {
    grammar = loadLabeller();
  } catch (e) {
    console.error((e as Error).message);
    return 1;
  }
  const version = (JSON.parse(readFileSync(GRAMMAR_PATH, 'utf8')) as LabellerConfig).version;
  const pack = parsePack(readFileSync(PACK_PATH, 'utf8'));
  const cards = pack.cards;

  // Reading every card once, timed.
  const t0 = performance.now();
  const read = new Map<CardRecord, CardEffects>();
  for (const card of cards) read.set(card, cardEffects(card, grammar));
  const readMs = performance.now() - t0;

  const hash = createHash('sha256');
  const sentences: Record<Population, Tally> = { all: tally(), nonUn: tally(), bulk: tally() };
  const cardsRead: Record<Population, Tally> = { all: tally(), nonUn: tally(), bulk: tally() };
  const byShape = new Map<string, Record<Population, Tally>>();
  const verbs = new Map<string, Record<Population, number>>();
  const unread = new Map<string, Shape>();
  // Keyword abilities from the keyword table: how many, on how many cards, how many not fully read.
  const keywordTally = { abilities: 0, cards: 0, unread: 0 };
  for (const card of cards) {
    const e = read.get(card)!;
    hash.update(JSON.stringify(e));
    const pops = POPULATIONS.filter((p) => inPopulation(card, p));
    const full = fullyRead(e);
    for (const p of pops) {
      cardsRead[p].total++;
      if (full) cardsRead[p].read++;
    }
    for (const a of e.abilities) {
      let shape = byShape.get(a.shape);
      if (!shape) byShape.set(a.shape, (shape = { all: tally(), nonUn: tally(), bulk: tally() }));
      for (const s of a.sentences) {
        for (const p of pops) {
          sentences[p].total++;
          shape[p].total++;
          if (s.unread === undefined) {
            sentences[p].read++;
            shape[p].read++;
          }
        }
        if (s.unread === undefined) continue;
        let u = unread.get(s.unread);
        if (!u)
          unread.set(
            s.unread,
            (u = {
              sentences: 0,
              cards: new Set(),
              bulk: new Set(),
              examples: [],
              text: s.normalized,
            }),
          );
        u.sentences++;
        u.cards.add(card.name);
        if (inPopulation(card, 'bulk')) u.bulk.add(card.name);
        if (u.examples.length < 3 && !u.examples.includes(card.name)) u.examples.push(card.name);
      }
      const keywordSentences = (a.keywordAbilities ?? []).flatMap((k) => k.sentences);
      for (const r of records([...a.sentences, ...keywordSentences])) {
        let v = verbs.get(r.verb);
        if (!v) verbs.set(r.verb, (v = { all: 0, nonUn: 0, bulk: 0 }));
        for (const p of pops) v[p]++;
      }
    }
    const keywords = e.abilities.flatMap((a) => a.keywordAbilities ?? []);
    keywordTally.abilities += keywords.length;
    if (keywords.length) keywordTally.cards++;
    keywordTally.unread += keywords.filter((k) =>
      k.sentences.some((s) => s.unread !== undefined),
    ).length;
  }
  const digest = hash.digest('hex');
  const perK = (cards.length ? (readMs * 1000) / cards.length : 0).toFixed(0);
  const shapes = [...unread.entries()].sort(
    (a, b) =>
      b[1].cards.size - a[1].cards.size ||
      b[1].bulk.size - a[1].bulk.size ||
      (a[0] < b[0] ? -1 : 1),
  );

  const lines: string[] = [];
  lines.push('# Labeller coverage');
  lines.push('');
  lines.push(
    `Written by \`npm run labels:report\` (packages/pipeline/src/labels-report.ts). Pack ${pack.version}, ${cards.length} cards; grammar \`config/labeller.json\` version ${version}. The full unread work list is in \`data/review/labels/unread.md\` (not committed).`,
  );
  lines.push('');
  lines.push(
    'A sentence is read when every clause in it is accounted for by the grammar; otherwise it is left unread whole. A card is fully read when every effect sentence on it is read (keyword lines and costs are not sentences).',
  );
  lines.push('');
  lines.push('## Sentences read');
  lines.push('');
  lines.push(
    table(
      ['Population', 'Sentences', 'Read', 'Share', 'Cards', 'Fully read', 'Share'],
      POPULATIONS.map((p) => [
        POP_NAMES[p],
        sentences[p].total,
        sentences[p].read,
        pct(sentences[p].read, sentences[p].total),
        cardsRead[p].total,
        cardsRead[p].read,
        pct(cardsRead[p].read, cardsRead[p].total),
      ]),
    ),
  );
  lines.push('');
  lines.push(
    `Keyword lines: ${keywordTally.abilities} keywords on ${keywordTally.cards} cards stand for records from the keyword table in \`config/labeller.json\`; ${keywordTally.unread} of them have a sentence the reader leaves unread. They are not sentences and do not count above.`,
  );
  lines.push('');
  lines.push('## By ability shape');
  lines.push('');
  lines.push(
    table(
      ['Shape', 'Sentences', 'Whole pack', 'Without Un-sets', 'Commons and uncommons'],
      [...byShape.entries()]
        .sort((a, b) => b[1].all.total - a[1].all.total || (a[0] < b[0] ? -1 : 1))
        .map(([k, t]) => [
          k,
          t.all.total,
          pct(t.all.read, t.all.total),
          pct(t.nonUn.read, t.nonUn.total),
          pct(t.bulk.read, t.bulk.total),
        ]),
    ),
  );
  lines.push('');
  lines.push('## Verbs');
  lines.push('');
  lines.push(
    'Records by verb, granted abilities and keyword lines included. The verbs and their meanings are in `config/labeller.json`.',
  );
  lines.push('');
  lines.push(
    table(
      ['Verb', 'Whole pack', 'Commons and uncommons'],
      [...verbs.entries()]
        .sort((a, b) => b[1].all - a[1].all || (a[0] < b[0] ? -1 : 1))
        .map(([k, v]) => [k, v.all, v.bulk]),
    ),
  );
  lines.push('');
  lines.push('## Top unread shapes');
  lines.push('');
  lines.push(
    'Names, numbers, types, and mana symbols normalized (N, TYPE, {M}). Cards counts the whole pack; the full list is in the work list.',
  );
  lines.push('');
  lines.push(
    table(
      ['Shape', 'Cards', 'Commons and uncommons', 'Examples'],
      shapes.slice(0, 40).map(([k, s]) => [k, s.cards.size, s.bulk.size, s.examples.join('; ')]),
    ),
  );
  lines.push('');
  lines.push('## Speed and determinism');
  lines.push('');
  lines.push(
    `Reading: ${perK} ms per 1,000 cards (${(readMs / 1000).toFixed(1)} s for the pack, grammar compiled, fresh cache). SHA-256 of every card's records: \`${digest.slice(0, 16)}\`.`,
  );
  lines.push('');
  mkdirSync(path.dirname(SUMMARY), { recursive: true });
  writeFileSync(SUMMARY, lines.join('\n'));

  const work: string[] = [];
  work.push('# Labeller unread work list');
  work.push('');
  work.push(
    `Every unread sentence shape, most cards first. Pack ${pack.version}; written by \`npm run labels:report\`.`,
  );
  work.push('');
  for (const [k, s] of shapes) {
    work.push(`- ${s.cards.size} cards (${s.bulk.size} common or uncommon): ${k}`);
    work.push(`  - ${s.text}`);
    work.push(`  - ${s.examples.join('; ')}`);
  }
  work.push('');
  mkdirSync(path.dirname(WORK_LIST), { recursive: true });
  writeFileSync(WORK_LIST, work.join('\n'));

  for (const p of POPULATIONS)
    console.log(
      `${POP_NAMES[p]}: ${pct(sentences[p].read, sentences[p].total)} of ${sentences[p].total} sentences read; ${cardsRead[p].read} of ${cardsRead[p].total} cards fully read`,
    );
  console.log(`${perK} ms per 1,000 cards; records sha256 ${digest}`);
  console.log(`wrote ${path.relative(ROOT, SUMMARY)} and ${path.relative(ROOT, WORK_LIST)}`);
  return 0;
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('/labels-report.ts')) {
  process.exitCode = main();
}
