// Coverage of the labeller's wants (docs/guides/wants.md) over the whole
// pack: the share of trigger events, conditions, and cost parts read, the
// events and states wanted, whether the pack makes each of the most common
// wants (a want nothing makes is a vocabulary mismatch between the two
// sides), and how the reading compares with the old card needs reader. Writes the summary to eval/wants-coverage.md (committed)
// and the unread shapes and comparison samples to
// data/review/labels/wants-unread.md.
//
// Usage: npm run wants:report

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  cardEffects,
  cardLabels,
  cardMakes,
  cardNeeds,
  checkLabels,
  compileLabels,
  makerLabels,
  parsePack,
  readWants,
  recordMakes,
  typedWant,
  type BulkBrewConfig,
  type CardEffects,
  type CardRecord,
  type CardWant,
  type EffectRecord,
  type Grammar,
  type LabelsConfig,
  type SentenceEffects,
  type WantPiece,
} from '@bulk-brew/core';
import { PACK_FILE } from './build.ts';
import { loadConfigDir } from './check-config.ts';
import { ROOT } from './corpus.ts';
import { loadLabeller, table } from './labels-report.ts';

const PACK_PATH = path.join(ROOT, 'data', 'packs', PACK_FILE);
const SUMMARY = path.join(ROOT, 'eval', 'wants-coverage.md');
const WORK_LIST = path.join(ROOT, 'data', 'review', 'labels', 'wants-unread.md');
/** Hand-checked verdicts on the seeded samples, kept by hand. */
const CHECKED = path.join(ROOT, 'eval', 'wants-checked.json');

/** One hand check: what was read, the verdict counts, and what was found. */
interface HandCheck {
  title: string;
  sample: string;
  /** Columns of verdict counts, one row per reading (before and after fixes). */
  columns: string[];
  rows: { when: string; counts: (number | string)[] }[];
  findings: string[];
}

function handChecks(): string[] {
  if (!existsSync(CHECKED)) return [];
  const checks = JSON.parse(readFileSync(CHECKED, 'utf8')) as { checks: HandCheck[] };
  const out: string[] = [];
  for (const c of checks.checks)
    out.push(
      `## ${c.title}`,
      '',
      c.sample,
      '',
      table(
        ['Reading', ...c.columns],
        c.rows.map((r) => [r.when, ...r.counts]),
      ),
      '',
      ...c.findings.map((f) => `- ${f}`),
      '',
    );
  return out;
}
/** Every gold set's oracle ids, kept out of the precision sample so it is a fresh draw. */
function goldIds(): Set<string> {
  const ids = new Set<string>();
  const collect = (v: unknown): void => {
    if (Array.isArray(v)) v.forEach(collect);
    else if (v && typeof v === 'object')
      for (const [k, x] of Object.entries(v))
        if (k === 'oracleId' && typeof x === 'string') ids.add(x);
        else collect(x);
  };
  const walk = (dir: string): void => {
    if (!existsSync(dir)) return;
    for (const e of readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
      a.name < b.name ? -1 : 1,
    )) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (/^gold-.*\.json$/.test(e.name)) collect(JSON.parse(readFileSync(p, 'utf8')));
    }
  };
  walk(path.join(ROOT, 'eval/labels'));
  return ids;
}
/** Seed for the comparison samples, so a rerun lists the same cards. */
const SEED = 'wants-5150';
/** The precision sample: cards without Un-sets, in no gold set, with at least one read want. */
const PRECISION_SEED = 'wants-precision-6160';
const PRECISION = 150;
const SAMPLE = 40;
const TOP = 40;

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
const hash = (s: string) => createHash('sha256').update(s).digest('hex');

/** Every record, granted abilities' records included. */
function records(sentences: SentenceEffects[], out: EffectRecord[] = []): EffectRecord[] {
  for (const s of sentences)
    for (const r of s.effects) {
      out.push(r);
      for (const ga of r.granted ?? []) records(ga.sentences, out);
    }
  return out;
}

/** A want in a few words: what, whose, which. */
/** A cost part of mana symbols, a tap or untap symbol, or loyalty: nothing for another card to give. */
export const PLAIN_COST = /^(?:(?:\{[^}]+\})+|[+−-]?(?:\d+|x))$/i;

export function wantKey(w: CardWant): string {
  const o = w.object;
  const limits = (o?.limits ?? []).filter((l) =>
    /^(?:subtype|type|not-type|supertype|color|token|nontoken|another|keyword)/.test(l),
  );
  const what = o
    ? `${o.kind}${o.types?.length ? `(${o.types.join('/')})` : ''}${limits.length ? ` [${limits.join(', ')}]` : ''}`
    : '';
  const parts = [
    w.event ?? w.state ?? '?',
    w.who ?? '',
    what,
    w.counter ?? '',
    w.atMost ? 'at most' : '',
  ];
  return parts.filter(Boolean).join(' · ');
}

const isSelfObject = (w: CardWant) =>
  !!w.object && (w.object.select === 'self' || w.object.kind === 'self');

interface Read {
  card: CardRecord;
  effects: CardEffects;
  pieces: WantPiece[];
  wants: CardWant[];
  labels: string[];
}

function loadLabelRules(grammarCfg: unknown) {
  const cfg = JSON.parse(
    readFileSync(path.join(ROOT, 'config', 'labels.json'), 'utf8'),
  ) as LabelsConfig;
  const labeller = grammarCfg as { verbs: Record<string, string> };
  const problems = checkLabels(cfg, labeller);
  if (problems.length)
    throw new Error(`config/labels.json has ${problems.length} problem(s): ${problems.join('; ')}`);
  return compileLabels(cfg, labeller);
}

interface ShapeRow {
  pieces: number;
  cards: Set<string>;
  bulk: Set<string>;
  examples: string[];
  place: string;
}

/** The old reader's resource references for a card, in a line. */
function oldRefs(card: CardRecord, config: BulkBrewConfig): string[] {
  const out: string[] = [];
  for (const a of cardNeeds(card, config).abilities)
    for (const r of a.refs) {
      if (r.place === 'unparsed') continue;
      out.push(`${r.kind} ${r.place} ${r.anyOf.join('/')}${r.self ? ' (self)' : ''}: "${r.text}"`);
    }
  return out;
}

/** "Creature or Vehicle": each alternative with its own limits. */
const alts = (o: NonNullable<CardWant['object']>) =>
  o.alts ? ` (any of: ${o.alts.map((x) => [x.type, ...x.limits].join(' ')).join('; ')})` : '';

export function wantLine(w: CardWant): string {
  if (w.unread) return `unread ${w.from}: "${w.text}"`;
  const o = w.object;
  const bits = [
    w.from,
    w.strength,
    wantKey(w),
    o && !isSelfObject(w)
      ? `object "${o.text}"${o.limits.length ? ` [${o.limits.join(', ')}]` : ''}${alts(o)}`
      : '',
    w.threshold !== undefined ? `threshold ${w.threshold}` : '',
    w.color ? `color ${w.color}` : '',
    w.spends ? `spends ${w.spends}` : '',
    w.qualifiers?.join(', ') ?? '',
    w.self ? `self${w.madeBy ? ` (ability ${w.madeBy.join(', ')})` : ''}` : '',
    w.opponents ? 'opponents' : '',
    w.granted ? 'granted' : '',
  ].filter(Boolean);
  return `${bits.join(' · ')}: "${w.text}"`;
}

export function wantsReport(): { summary: string; workList: string } {
  const g: Grammar = loadLabeller();
  const grammarCfg: unknown = JSON.parse(
    readFileSync(path.join(ROOT, 'config', 'labeller.json'), 'utf8'),
  );
  const rules = loadLabelRules(grammarCfg);
  const config = loadConfigDir(path.join(ROOT, 'config'));
  const pack = parsePack(readFileSync(PACK_PATH, 'utf8'));
  const cards = [...pack.cards].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

  const reads: Read[] = cards.map((card) => {
    const effects = cardEffects(card, g);
    const r = readWants(card, effects, g);
    return {
      card,
      effects,
      pieces: r.pieces,
      wants: r.wants,
      labels: [...new Set(cardLabels(effects, rules, card).map((l) => l.label))],
    };
  });

  // Coverage by population and place.
  const FROMS = ['trigger', 'condition', 'cost'] as const;
  const cov = new Map<string, { read: number; total: number }>();
  const add = (k: string, read: boolean) => {
    const t = cov.get(k) ?? { read: 0, total: 0 };
    t.total++;
    if (read) t.read++;
    cov.set(k, t);
  };
  const places = new Set<string>();
  const shapes = new Map<string, ShapeRow>();
  for (const r of reads)
    for (const p of r.pieces) {
      places.add(p.place);
      for (const pop of POPULATIONS) {
        if (!inPopulation(r.card, pop)) continue;
        add(`${pop}|all`, !p.unread);
        add(`${pop}|${p.from}`, !p.unread);
        add(`${pop}|place:${p.place}`, !p.unread);
        if (p.from === 'cost' && !PLAIN_COST.test(p.normalized)) add(`${pop}|paid`, !p.unread);
        if (p.granted) add(`${pop}|granted`, !p.unread);
      }
      if (p.unread !== undefined && !r.card.unset) {
        const key = `${p.place}\t${p.unread}`;
        const row = shapes.get(key) ?? {
          pieces: 0,
          cards: new Set(),
          bulk: new Set(),
          examples: [],
          place: p.place,
        };
        row.pieces++;
        row.cards.add(r.card.name);
        if (inPopulation(r.card, 'bulk')) row.bulk.add(r.card.name);
        if (row.examples.length < 3 && !row.examples.includes(r.card.name))
          row.examples.push(r.card.name);
        shapes.set(key, row);
      }
    }
  const covRow = (k: string, name = k) => {
    const pops = POPULATIONS.map((pop) => {
      const t = cov.get(`${pop}|${k}`) ?? { read: 0, total: 0 };
      return `${pct(t.read, t.total)} of ${t.total}`;
    });
    return [name, ...pops];
  };
  const placeOrder = [
    'trigger',
    'intervening-if',
    'effect-condition',
    'activation-condition',
    'activated-cost',
    'additional-cost',
    'alternative-cost',
    'keyword-cost',
  ].filter((p) => places.has(p));

  // Wants by event or state and by place, without Un-sets.
  const byEvent = new Map<string, number>();
  const byFrom = new Map<string, { all: number; self: number; unread: number }>();
  const byStrength = new Map<string, number>();
  const sigs = new Map<string, { n: number; cards: Set<string>; want: CardWant }>();
  let cardsWithWants = 0;
  for (const r of reads) {
    if (r.card.unset) continue;
    let any = false;
    for (const w of r.wants) {
      const f = byFrom.get(w.from) ?? { all: 0, self: 0, unread: 0 };
      f.all++;
      if (w.unread) f.unread++;
      else if (w.self) f.self++;
      byFrom.set(w.from, f);
      if (w.unread) continue;
      any = true;
      const k = w.event ?? w.state ?? '?';
      byEvent.set(k, (byEvent.get(k) ?? 0) + 1);
      byStrength.set(w.strength, (byStrength.get(w.strength) ?? 0) + 1);
      if (isSelfObject(w)) continue;
      const sig = wantKey(w);
      const s = sigs.get(sig) ?? { n: 0, cards: new Set(), want: w };
      s.n++;
      s.cards.add(r.card.id);
      // The makers are counted for the plainest want of the group, not one with a rare limit.
      if ((w.object?.limits.length ?? 0) < (s.want.object?.limits.length ?? 0)) s.want = w;
      sigs.set(sig, s);
    }
    if (any) cardsWithWants++;
  }
  const nonUn = reads.filter((r) => !r.card.unset);

  // How many cards make a want: by their records or labels, and by being the thing.
  const makerCounts = (want: CardWant): [number, number] => {
    // A label says nothing of kind: it counts only for a want of no kind, card or counter.
    const labels =
      typedWant(want) || want.counter ? new Set<string>() : new Set(makerLabels(want, g));
    let byRecords = 0;
    let byBeing = 0;
    for (const r of nonUn) {
      const recs = r.effects.abilities.flatMap((a) => [
        ...records(a.sentences),
        ...(a.keywordAbilities ?? []).flatMap((k) => records(k.sentences)),
      ]);
      if (recs.some((x) => recordMakes(x, want, g, true)) || r.labels.some((l) => labels.has(l)))
        byRecords++;
      if (cardMakes(r.card, want, g)) byBeing++;
    }
    return [byRecords, byBeing];
  };
  const makerRow = (sig: string, cards: number, want: CardWant) => {
    const [byRecords, byBeing] = makerCounts(want);
    return [sig, cards, byRecords, byBeing, byRecords + byBeing === 0 ? 'none' : ''];
  };

  // The most common wants, and how many cards make each.
  const top = [...sigs.entries()]
    .sort((a, b) => b[1].cards.size - a[1].cards.size || (a[0] < b[0] ? -1 : 1))
    .slice(0, TOP);
  const makerRows = top.map(([sig, s]) => makerRow(sig, s.cards.size, s.want));

  // Wants whose object has a limit only some makers make (`limits` in `wants.makers`).
  const makers = (grammarCfg as { wants: { makers: { limits?: string[] }[] } }).wants.makers;
  const madeLimits = [...new Set(makers.flatMap((m) => m.limits ?? []))];
  const limited = new Map<string, { cards: Set<string>; want: CardWant }>();
  for (const r of nonUn)
    for (const w of r.wants) {
      if (w.unread || isSelfObject(w)) continue;
      for (const l of madeLimits.filter((x) => w.object?.limits.includes(x))) {
        const sig = `${wantKey(w)} [${l}]`;
        const s = limited.get(sig) ?? { cards: new Set(), want: w };
        s.cards.add(r.card.id);
        if ((w.object?.limits.length ?? 0) < (s.want.object?.limits.length ?? 0)) s.want = w;
        limited.set(sig, s);
      }
    }
  const limitedRows = [...limited.entries()]
    .sort((a, b) => b[1].cards.size - a[1].cards.size || (a[0] < b[0] ? -1 : 1))
    .map(([sig, s]) => makerRow(sig, s.cards.size, s.want));

  // The old reader: cards where one finds a want and the other none.
  const oldOnly: Read[] = [];
  const newOnly: Read[] = [];
  let both = 0;
  let neither = 0;
  for (const r of nonUn) {
    const old = oldRefs(r.card, config).length > 0;
    // The old reader has no events on the card itself ("when ~ enters"); states on it count.
    const ours = r.wants.some((w) => !w.unread && !(w.event && isSelfObject(w)));
    if (old && ours) both++;
    else if (old) oldOnly.push(r);
    else if (ours) newOnly.push(r);
    else neither++;
  }
  const sample = (xs: Read[]) =>
    [...xs]
      .sort((a, b) => (hash(`${SEED}:${a.card.id}`) < hash(`${SEED}:${b.card.id}`) ? -1 : 1))
      .slice(0, SAMPLE);

  const allPieces = reads.reduce((n, r) => n + r.pieces.length, 0);
  const lines: string[] = [
    '# Wants coverage',
    '',
    `Written by \`npm run wants:report\` from \`config/labeller.json\` (\`wants\` version ${(grammarCfg as { wants: { version: string } }).wants.version}) over ${cards.length} cards and ${allPieces} trigger events, conditions, and cost parts. A piece counts as read when one template of \`wants\` reads every word of it, including the pieces read as wanting nothing (a phase, the card's own payment). What a want is: \`docs/guides/wants.md\`. The unread shapes and the comparison samples are in \`data/review/labels/wants-unread.md\` (not committed).`,
    '',
    '## Pieces read',
    '',
    table(
      ['Place', ...POPULATIONS.map((p) => POP_NAMES[p])],
      [
        covRow('all', 'All pieces'),
        ...FROMS.map((f) => covRow(f, `All ${f}s`)),
        covRow('paid', 'Costs other than mana, tapping, and loyalty'),
        covRow('granted', 'In abilities given in quotes'),
        ...placeOrder.map((p) => covRow(`place:${p}`, p)),
      ],
    ),
    '',
    '## Wants, without Un-sets',
    '',
    `${cardsWithWants} of ${nonUn.length} cards have at least one read want.`,
    '',
    table(
      ['From', 'Wants', 'Met by the card itself', 'Unread'],
      [...byFrom.entries()]
        .sort((a, b) => (a[0] < b[0] ? -1 : 1))
        .map(([k, v]) => [k, v.all, v.self, v.unread]),
    ),
    '',
    table(
      ['Strength', 'Wants'],
      [...byStrength.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)),
    ),
    '',
    table(
      ['Event or state', 'Wants'],
      [...byEvent.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)),
    ),
    '',
    `## The ${TOP} most common wants and their makers`,
    '',
    'Counted over cards without Un-sets; wants on the card\'s own object ("when ~ enters") are left out. Makers: cards with an effect record that makes the want by the `makers` rules, where for a want of a kind (a card type or subtype) the rule must check that the record\'s object or token is of that kind; a label counts only for a want of no kind, card or counter (drawing, gaining life). Made by being it: cards that are the thing (a land card for a land entering).',
    '',
    table(
      ['Want', 'Cards that want it', 'Made by records or labels', 'Made by being it', ''],
      makerRows,
    ),
    '',
    '## Wants with a limit only some makers make',
    '',
    'Wants whose object has a limit that a maker rule names in its `limits` ("spells you cast from anywhere other than your hand"), counted as above: only those rules, and makers whose record fits the limit, make them.',
    '',
    table(
      ['Want', 'Cards that want it', 'Made by records or labels', 'Made by being it', ''],
      limitedRows,
    ),
    '',
    '## Against the old card needs reader',
    '',
    'Cards without Un-sets, by whether `cardNeeds` finds a resource reference and whether this reader finds a want (leaving out events of the card itself, such as "when ~ enters", which the old reader does not record).',
    '',
    table(
      ['Both', 'Old reader only', 'Wants only', 'Neither'],
      [[both, oldOnly.length, newOnly.length, neither]],
    ),
    '',
    ...handChecks(),
  ];

  const work: string[] = [
    '# Wants: unread pieces and comparison samples',
    '',
    'Written by `npm run wants:report`. Unread pieces by place and shape, cards without Un-sets; "Bulk" counts commons and uncommons.',
    '',
  ];
  for (const place of placeOrder) {
    const rows = [...shapes.entries()]
      .filter(([, v]) => v.place === place)
      .sort(
        (a, b) =>
          b[1].bulk.size - a[1].bulk.size ||
          b[1].cards.size - a[1].cards.size ||
          (a[0] < b[0] ? -1 : 1),
      );
    if (!rows.length) continue;
    work.push(`## ${place}`, '');
    for (const [k, v] of rows)
      work.push(
        `- ${v.bulk.size} bulk, ${v.cards.size} cards: \`${k.split('\t')[1]}\` (${v.examples.join('; ')})`,
      );
    work.push('');
  }
  const describe = (r: Read) => [
    `### ${r.card.name}`,
    '',
    ...r.card.text.split('\n').map((l) => `> ${l}`),
    '',
    ...oldRefs(r.card, config).map((x) => `- old: ${x}`),
    ...r.wants.map((w) => `- want: ${wantLine(w)}`),
    '',
  ];
  work.push(`## Old reader only (${SAMPLE} of ${oldOnly.length})`, '');
  for (const r of sample(oldOnly)) work.push(...describe(r));
  work.push(`## Wants only (${SAMPLE} of ${newOnly.length})`, '');
  for (const r of sample(newOnly)) work.push(...describe(r));
  const gold = goldIds();
  const withWants = reads.filter(
    (r) => !r.card.unset && !gold.has(r.card.id) && r.wants.some((w) => !w.unread),
  );
  work.push(`## Precision sample (${PRECISION} of ${withWants.length}, no gold set card)`, '');
  for (const r of [...withWants]
    .sort((a, b) =>
      hash(`${PRECISION_SEED}:${a.card.id}`) < hash(`${PRECISION_SEED}:${b.card.id}`) ? -1 : 1,
    )
    .slice(0, PRECISION))
    work.push(
      ...describe(r).filter((l) => !l.startsWith('- old: ')),
      ...r.pieces
        .filter((p) => !p.unread && p.wants === 0 && !PLAIN_COST.test(p.normalized))
        .map((p) => `- reads as wanting nothing: ${p.place} "${p.text}"`),
      '',
    );
  return { summary: lines.join('\n'), workList: work.join('\n') };
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('/wants-report.ts')) {
  const { summary, workList } = wantsReport();
  mkdirSync(path.dirname(WORK_LIST), { recursive: true });
  writeFileSync(SUMMARY, summary);
  writeFileSync(WORK_LIST, workList);
  console.log(summary.split('\n').slice(0, 24).join('\n'));
}
