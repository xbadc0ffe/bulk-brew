// Our labels (PLAN-labeller.md, layer 3) against the pack's Scryfall tags.
// For each label config/labels.json pairs with tags, every card falls on one
// side: both, ours only, or theirs only. Writes the counts to
// eval/labels-compare.md (committed), with the hand-checked verdicts from
// eval/labels-compare-checked.json, and the cards on each side plus seeded
// samples to check to data/review/labels/compare.md. This is the one place
// that reads tags beside labels; the label layer never does.
//
// Usage: npm run labels:compare

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  cardEffects,
  cardLabels,
  checkLabels,
  compileLabels,
  fullyRead,
  parsePack,
  type CardLabel,
  type CardRecord,
  type CompiledLabelRules,
  type LabelDefinition,
  type LabelsConfig,
  type TagMapping,
} from '@bulk-brew/core';
import { PACK_FILE } from './build.ts';
import { ROOT } from './corpus.ts';
import { loadLabeller, table } from './labels-report.ts';

const PACK_PATH = path.join(ROOT, 'data', 'packs', PACK_FILE);
const LABELS_PATH = path.join(ROOT, 'config', 'labels.json');
const SUMMARY = path.join(ROOT, 'eval', 'labels-compare.md');
const CHECKED = path.join(ROOT, 'eval', 'labels-compare-checked.json');
const WORK_LIST = path.join(ROOT, 'data', 'review', 'labels', 'compare.md');

/** How many labels get a hand-check sample, and how many cards per side. */
const SAMPLED_LABELS = 10;
const SAMPLE_SIZE = 20;
const SEED = 'labels-compare-1';

type Side = 'both' | 'ours' | 'theirs';
type Population = 'all' | 'bulk';
const POPULATIONS: Population[] = ['all', 'bulk'];

/** Commons and uncommons outside the Un-sets, as in eval/labels-coverage.md. */
const isBulk = (c: CardRecord) => !c.unset && (c.rarity === 'common' || c.rarity === 'uncommon');

export type Verdict = 'ours' | 'tag' | 'definition';
export interface CheckedFile {
  seed: string;
  /** Per label, per side ("ours" for ours only, "theirs" for theirs only), card name to verdict. */
  labels: Record<string, Partial<Record<'ours' | 'theirs', Record<string, CheckedCard>>>>;
}
export interface CheckedCard {
  verdict: Verdict;
  note: string;
}
const VERDICT_NAMES: Record<Verdict, string> = {
  ours: 'we are right',
  tag: 'the tag is right',
  definition: 'definition difference',
};

const pct = (n: number, d: number) => (d ? `${Math.round((100 * n) / d)}%` : '-');
const rank = (label: string, name: string) =>
  createHash('sha256').update(`${SEED}|${label}|${name}`).digest('hex');

/** Our label counts for the comparison, under the mapping's filters. */
function oursFits(l: CardLabel, where: TagMapping['where']): boolean {
  if (!where) return true;
  if (where.side && !where.side.includes(l.side)) return false;
  if (where.repeatable !== undefined && l.repeatable !== where.repeatable) return false;
  if (where.notSelf && l.object?.length && l.object.every((o) => o === 'self')) return false;
  return true;
}

function theirsFits(tags: Set<string>, m: TagMapping): boolean {
  if (m.anyTags && !m.anyTags.some((t) => tags.has(t))) return false;
  if (m.allTags && !m.allTags.every((t) => tags.has(t))) return false;
  if (m.notTags?.some((t) => tags.has(t))) return false;
  return true;
}

interface CardRead {
  card: CardRecord;
  labels: CardLabel[];
  full: boolean;
  tags: Set<string>;
}

interface Split {
  def: LabelDefinition;
  sides: Record<Side, CardRead[]>;
}

function loadRules(): { rules: CompiledLabelRules; cfg: LabelsConfig } {
  const cfg = JSON.parse(readFileSync(LABELS_PATH, 'utf8')) as LabelsConfig;
  const labeller = JSON.parse(readFileSync(path.join(ROOT, 'config', 'labeller.json'), 'utf8')) as {
    verbs: Record<string, string>;
  };
  const problems = checkLabels(cfg, labeller);
  if (problems.length)
    throw new Error(
      `config/labels.json has ${problems.length} problem(s):\n  - ${problems.join('\n  - ')}`,
    );
  return { rules: compileLabels(cfg, labeller), cfg };
}

/** A label in a few words, for the work list. */
function brief(l: CardLabel): string {
  const bits = [
    `#${l.ability}`,
    l.kind,
    l.side,
    l.scope,
    l.repeatable ? 'repeatable' : 'once',
    l.object?.join('/'),
    l.limits.length ? `limits ${l.limits.join(', ')}` : undefined,
    l.condition ? `if: ${l.condition}` : undefined,
    l.partial ? 'partial' : undefined,
  ].filter(Boolean);
  return `${l.label} (${bits.join('; ')})`;
}

function cardBlock(r: CardRead, mapping: TagMapping): string[] {
  const c = r.card;
  const watched = new Set([
    ...(mapping.anyTags ?? []),
    ...(mapping.allTags ?? []),
    ...(mapping.notTags ?? []),
    ...(mapping.ignoreTags ?? []),
    ...(mapping.nearTags ?? []),
  ]);
  const text = c.faces?.length
    ? c.faces.map((f) => `${f.name}: ${f.text ?? ''}`).join(' // ')
    : (c.text ?? '');
  return [
    `- **${c.name}** (${c.typeLine}; ${c.rarity}${r.full ? '' : '; not fully read'})`,
    `  - Text: ${text.replace(/\n/g, ' / ')}`,
    `  - Ours: ${r.labels.map(brief).join('; ') || 'none'}`,
    `  - Tags: ${[...r.tags].filter((t) => watched.has(t)).join(', ') || 'none of the mapped'}`,
  ];
}

function main(): number {
  let rules: CompiledLabelRules;
  let cfg: LabelsConfig;
  try {
    ({ rules, cfg } = loadRules());
  } catch (e) {
    console.error((e as Error).message);
    return 1;
  }
  const grammar = loadLabeller();
  const pack = parsePack(readFileSync(PACK_PATH, 'utf8'));
  const reads: CardRead[] = pack.cards.map((card) => {
    const e = cardEffects(card, grammar);
    return {
      card,
      labels: cardLabels(e, rules, card),
      full: fullyRead(e),
      tags: new Set(card.tags),
    };
  });
  const checked: CheckedFile = existsSync(CHECKED)
    ? (JSON.parse(readFileSync(CHECKED, 'utf8')) as CheckedFile)
    : { seed: SEED, labels: {} };

  // Cards per label.
  const counts = cfg.labels.map((def) => {
    const n: Record<Population, number> = { all: 0, bulk: 0 };
    const partial: Record<Population, number> = { all: 0, bulk: 0 };
    for (const r of reads) {
      const mine = r.labels.filter((l) => l.label === def.label);
      if (!mine.length) continue;
      for (const p of POPULATIONS) {
        if (p === 'bulk' && !isBulk(r.card)) continue;
        n[p]++;
        if (mine.some((l) => l.partial)) partial[p]++;
      }
    }
    return { def, n, partial };
  });
  const total: Record<Population, number> = {
    all: reads.length,
    bulk: reads.filter((r) => isBulk(r.card)).length,
  };
  const labelled: Record<Population, number> = {
    all: reads.filter((r) => r.labels.length).length,
    bulk: reads.filter((r) => isBulk(r.card) && r.labels.length).length,
  };

  // Each mapped label's split, whole pack.
  const splits: Split[] = [];
  for (const def of cfg.labels) {
    const m = def.tags;
    if (!m) continue;
    const sides: Record<Side, CardRead[]> = { both: [], ours: [], theirs: [] };
    for (const r of reads) {
      if (m.ignoreTags?.some((t) => r.tags.has(t))) continue;
      const ours = r.labels.some((l) => l.label === def.label && oursFits(l, m.where));
      const theirs = theirsFits(r.tags, m);
      if (ours && theirs) sides.both.push(r);
      else if (ours) sides.ours.push(r);
      else if (theirs) sides.theirs.push(r);
    }
    splits.push({ def, sides });
  }
  const disagreement = (s: Split) => s.sides.ours.length + s.sides.theirs.length;
  const sampled = [...splits]
    .sort((a, b) => disagreement(b) - disagreement(a) || a.def.label.localeCompare(b.def.label))
    .slice(0, SAMPLED_LABELS);
  const sample = (s: Split, side: 'ours' | 'theirs') =>
    s.sides[side]
      .filter((r) => r.full)
      .map((r) => ({ r, key: rank(s.def.label, r.card.name) }))
      .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
      .slice(0, SAMPLE_SIZE)
      .map((x) => x.r);

  // The committed summary.
  const out: string[] = [
    '# Labels against Scryfall tags',
    '',
    `Written by \`npm run labels:compare\` from \`config/labels.json\` version ${cfg.version}. Our labels come from the card text alone (\`packages/core/src/labeller/labels.ts\`); the tags are the pack's Scryfall tags with the local overlay. What each label means: \`docs/guides/labels.md\`. The cards on each side and the samples to check are in \`data/review/labels/compare.md\` (not committed).`,
    '',
    '"Bulk" is commons and uncommons outside the Un-sets. A partial label comes from an ability with a sentence the effect layer could not read.',
    '',
    '## Cards per label',
    '',
    table(
      ['Label', 'Whole pack', 'Of them partial', 'Bulk', 'Of them partial'],
      [
        ...counts.map((c) => [c.def.label, c.n.all, c.partial.all, c.n.bulk, c.partial.bulk]),
        ['Any label', labelled.all, '', labelled.bulk, ''],
        ['Cards', total.all, '', total.bulk, ''],
      ],
    ),
    '',
    '## Agreement',
    '',
    'For each label with tags to compare, the cards both sides mark, the cards only we mark, and the cards only the tags mark. Agreement is both over all three. "Unread" counts the theirs-only cards with a sentence the effect layer could not read, where a miss may be the reading and not the rule. "Related" counts the theirs-only cards that carry another of our labels holding the same meaning (the mapping\'s `related`); "near" counts the ours-only cards that carry a neighbouring tag (`nearTags`).',
    '',
  ];
  const agreementRows = (p: Population) =>
    splits.map((s) => {
      const keep = (r: CardRead) => p === 'all' || isBulk(r.card);
      const both = s.sides.both.filter(keep);
      const ours = s.sides.ours.filter(keep);
      const theirs = s.sides.theirs.filter(keep);
      const related = new Set(s.def.tags?.related ?? []);
      const near = new Set(s.def.tags?.nearTags ?? []);
      return [
        s.def.label,
        both.length,
        ours.length,
        theirs.length,
        pct(both.length, both.length + ours.length + theirs.length),
        theirs.filter((r) => !r.full).length,
        theirs.filter((r) => r.labels.some((l) => related.has(l.label))).length,
        ours.filter((r) => [...r.tags].some((t) => near.has(t))).length,
      ];
    });
  const head = [
    'Label',
    'Both',
    'Ours only',
    'Theirs only',
    'Agreement',
    'Unread',
    'Related',
    'Near',
  ];
  out.push('### Whole pack', '', table(head, agreementRows('all')), '');
  out.push('### Bulk', '', table(head, agreementRows('bulk')), '');
  out.push(
    '### Tags compared',
    '',
    'A card is theirs when it has any of the tags and none of the "not with" ones. A card with a "left out" tag is in neither list: the tags cannot tell (a sweeper tag on a card that also has single-target removal). Our labels count only with the attributes named.',
    '',
    table(
      ['Label', 'Tags (any of)', 'Not with', 'Cards left out', 'Our labels counted'],
      splits.map((s) => {
        const m = s.def.tags!;
        const w = m.where;
        return [
          s.def.label,
          [...(m.anyTags ?? []), ...(m.allTags ? [`all of ${m.allTags.join(' + ')}`] : [])].join(
            ', ',
          ),
          (m.notTags ?? []).join(', ') || '-',
          (m.ignoreTags ?? []).join(', ') || '-',
          [
            w?.side ? `side ${w.side.join(' or ')}` : '',
            w?.repeatable !== undefined ? (w.repeatable ? 'repeatable' : 'one-shot') : '',
            w?.notSelf ? 'not on itself' : '',
          ]
            .filter(Boolean)
            .join(', ') || 'all',
        ];
      }),
    ),
    '',
    `Labels with no tag to compare: ${cfg.labels
      .filter((d) => !d.tags)
      .map((d) => d.label)
      .join(', ')}.`,
    '',
  );

  // Hand-checked verdicts.
  out.push(
    '## Checked by hand',
    '',
    `The ${SAMPLED_LABELS} labels with the most disagreement in the whole pack each got a seeded sample of ${SAMPLE_SIZE} fully read cards from each one-sided list. Each card was read against its printed text and given a verdict: we are right (the tag misses the card or marks it wrongly), the tag is right (our label is wrong, or misses the card), or a definition difference (both are right under their own meanings). The verdicts, with a note on each card, live in \`eval/labels-compare-checked.json\` and count as given at the check; "moved" counts checked cards no longer on that side, because a rule was fixed after the check.`,
    '',
  );
  const verdictRows: (string | number)[][] = [];
  const notes: string[] = [];
  for (const s of splits.filter((x) => checked.labels[x.def.label])) {
    for (const side of ['ours', 'theirs'] as const) {
      const got = checked.labels[s.def.label]?.[side] ?? {};
      const still = new Set(s.sides[side].map((r) => r.card.name));
      const tally: Record<Verdict, number> = { ours: 0, tag: 0, definition: 0 };
      let moved = 0;
      for (const [name, v] of Object.entries(got)) {
        tally[v.verdict]++;
        if (!still.has(name)) moved++;
      }
      const n = Object.keys(got).length;
      verdictRows.push([
        s.def.label,
        side === 'ours' ? 'ours only' : 'theirs only',
        n,
        tally.ours,
        tally.tag,
        tally.definition,
        moved,
      ]);
    }
    const ex = checked.labels[s.def.label];
    const pick = (side: 'ours' | 'theirs', verdict: Verdict, n: number) =>
      Object.entries(ex?.[side] ?? {})
        .filter(([, v]) => v.verdict === verdict)
        .sort(([a], [b]) => a.localeCompare(b))
        .slice(0, n)
        .map(([name, v]) => `${name} (${v.note})`);
    const lines = [
      ...pick('ours', 'ours', 1).map((x) => `only we mark ${x}`),
      ...pick('ours', 'tag', 1).map((x) => `we were wrong on ${x}`),
      ...pick('theirs', 'tag', 2).map((x) => `we miss ${x}`),
      ...pick('ours', 'definition', 1).map((x) => `definition: ${x}`),
      ...pick('theirs', 'definition', 1).map((x) => `definition: ${x}`),
    ];
    if (lines.length) notes.push(`- **${s.def.label}**: ${lines.join('; ')}.`);
  }
  out.push(
    table(
      [
        'Label',
        'Side',
        'Checked',
        VERDICT_NAMES.ours,
        VERDICT_NAMES.tag,
        VERDICT_NAMES.definition,
        'Moved',
      ],
      verdictRows,
    ),
    '',
  );
  if (notes.length) out.push('Telling examples:', '', ...notes, '');
  mkdirSync(path.dirname(SUMMARY), { recursive: true });
  writeFileSync(SUMMARY, out.join('\n'));

  // The work list: samples first, then every card on each side.
  const work: string[] = [
    '# Labels against tags: cards',
    '',
    'Written by `npm run labels:compare`. Not committed. Samples are seeded by card name, so they stay put between runs.',
    '',
  ];
  for (const s of sampled) {
    work.push(`## ${s.def.label}: samples`, '');
    for (const side of ['ours', 'theirs'] as const) {
      work.push(`### ${side === 'ours' ? 'Ours only' : 'Theirs only'}`, '');
      for (const r of sample(s, side)) work.push(...cardBlock(r, s.def.tags!));
      work.push('');
    }
  }
  for (const s of splits) {
    work.push(`## ${s.def.label}: every card`, '');
    for (const side of ['ours', 'theirs', 'both'] as const) {
      const names = s.sides[side].map((r) => r.card.name).sort((a, b) => a.localeCompare(b));
      work.push(
        `### ${side === 'ours' ? 'Ours only' : side === 'theirs' ? 'Theirs only' : 'Both'} (${names.length})`,
        '',
        names.join('; ') || 'none',
        '',
      );
    }
  }
  mkdirSync(path.dirname(WORK_LIST), { recursive: true });
  writeFileSync(WORK_LIST, work.join('\n'));

  for (const s of splits)
    console.log(
      `${s.def.label}: both ${s.sides.both.length}, ours only ${s.sides.ours.length}, theirs only ${s.sides.theirs.length}`,
    );
  console.log(`wrote ${path.relative(ROOT, SUMMARY)} and ${path.relative(ROOT, WORK_LIST)}`);
  return 0;
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('/labels-compare.ts')) {
  process.exitCode = main();
}
