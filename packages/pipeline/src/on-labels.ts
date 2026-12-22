// The blind card-level check that moves a consumer of Scryfall tags to the
// labeller's labels (docs/evaluation.md), shared by roles:compare,
// display-tags:compare, strength:compare, and themes:compare. Each consumer splits the
// labelled pack into the cards an item (a role, a display tag, a strength
// effect) has by tags only, by labels only, and by both; this module draws
// each one-sided group's seeded sample of SAMPLE_SIZE cards, commons and
// uncommons first, writes the blind packets with their key apart, merges the
// judges' answers into the verdict file, and tallies them against the
// two-to-one rule. A yes on a tags-only card says the tags were right; a no
// says the labels are.

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  cardLabelEntries,
  type CardRecord,
  type LabelClause,
  type ThemeLabelRules,
} from '@bulk-brew/core';
import { ROOT } from './corpus.ts';

export const SAMPLE_SIZE = 30;
/** An item moves when, in each one-sided group, "new is right" is at least this many times "old was right". */
export const CLEAR_RATIO = 2;

export type Group = 'tags' | 'labels';
export type Answer = 'yes' | 'no' | 'arguable';

export interface JudgedCard {
  name: string;
  group: Group;
  answer: Answer;
  why: string;
}

export interface ItemVerdicts {
  /** The item's own sample seed, when it was judged again with a fresh one. */
  seed?: string;
  /** "labels" when the item moved, "tags" when it stays; `why` says why. */
  decision: 'labels' | 'tags';
  why: string;
  /** For an item left on tags: the label clauses it was judged with. */
  candidate?: LabelClause[];
  /** For a theme job left on tags: the rules over the reading it was judged with (themes-compare.ts). */
  themeCandidate?: ThemeLabelRules;
  /** By oracle id. */
  cards: Record<string, JudgedCard>;
}

/** The verdict file: its items sit under the consumer's own key ("roles", "tags", "effects"). */
export interface VerdictFile {
  seed: string;
  sampleSize: number;
  /** The data version the samples were drawn from. */
  dataVersion: string;
  [items: string]: unknown;
}

export interface Tally {
  sampled: number;
  judged: number;
  newRight: number;
  oldRight: number;
  arguable: number;
}

/** An item's sampled cards in each one-sided group, and every card of each group. */
export interface Drawn {
  id: string;
  tags: CardRecord[];
  labels: CardRecord[];
  allTags: CardRecord[];
  allLabels: CardRecord[];
}

export const isBulk = (c: CardRecord) => c.rarity === 'common' || c.rarity === 'uncommon';
export const arg = (name: string) => process.argv.includes(`--${name}`);
/** The value after `--name`, if given. */
export const option = (name: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
};

/** A card as a judge reads it: name, cost, type, stats, and text, face by face. */
export function cardText(c: CardRecord): string {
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

/** "Clearly more often": in each group with cards, new right at least CLEAR_RATIO times old right. */
export function passes(ts: Tally[]): boolean | undefined {
  const judged = ts.filter((t) => t.sampled > 0);
  if (judged.some((t) => t.judged < t.sampled)) return undefined;
  return judged.every((t) => t.newRight >= CLEAR_RATIO * t.oldRight && t.newRight > 0);
}

export interface CheckOptions {
  /** The file seed: every item's sample unless it was judged again with its own. */
  seed: string;
  /** The committed verdict file. */
  verdicts: string;
  /** The working folder for packets, answers, the key, and the sample listing. */
  work: string;
  /** The verdict file's key for the items. */
  field: string;
  /** The answers folder as the packets name it, relative to the repository. */
  answers: string;
}

export class LabelCheck {
  readonly o: CheckOptions;
  /** Each item's seed: its own, else the file's. Set before anything is drawn. */
  readonly seeds = new Map<string, string>();

  constructor(o: CheckOptions) {
    this.o = o;
  }

  get keyFile(): string {
    return path.join(this.o.work, 'key.json');
  }

  seedOf(id: string): string {
    return this.seeds.get(id) ?? this.o.seed;
  }

  rank(id: string, cardId: string, salt = ''): string {
    return createHash('sha256')
      .update(`${this.seedOf(id)}|${id}|${cardId}${salt}`)
      .digest('hex');
  }

  items(v: VerdictFile | undefined): Record<string, ItemVerdicts> | undefined {
    return v?.[this.o.field] as Record<string, ItemVerdicts> | undefined;
  }

  load(): VerdictFile | undefined {
    return existsSync(this.o.verdicts)
      ? (JSON.parse(readFileSync(this.o.verdicts, 'utf8')) as VerdictFile)
      : undefined;
  }

  /**
   * The seeds: each item's own from the verdicts; a fresh one for the items
   * named, whose packets and answers use it; on collect, the packets' own.
   */
  initSeeds(
    verdicts: VerdictFile | undefined,
    only: string[] | undefined,
    fresh: string | undefined,
  ): void {
    for (const [id, v] of Object.entries(this.items(verdicts) ?? {}))
      if (v.seed) this.seeds.set(id, v.seed);
    if (fresh) for (const id of only ?? []) this.seeds.set(id, fresh);
    if (arg('collect') && existsSync(this.keyFile))
      for (const [id, seed] of Object.entries(
        (JSON.parse(readFileSync(this.keyFile, 'utf8')) as { seeds?: Record<string, string> })
          .seeds ?? {},
      ))
        this.seeds.set(id, seed);
  }

  /** The seeded sample of a one-sided group: commons and uncommons first, then by hash. */
  sample(id: string, group: CardRecord[]): CardRecord[] {
    return [...group]
      .sort(
        (a, b) =>
          Number(isBulk(b)) - Number(isBulk(a)) ||
          (this.rank(id, a.id) < this.rank(id, b.id) ? -1 : 1),
      )
      .slice(0, SAMPLE_SIZE);
  }

  /** An item's samples from its two one-sided groups. */
  draw(id: string, tags: CardRecord[], labels: CardRecord[]): Drawn {
    return {
      id,
      tags: this.sample(id, tags),
      labels: this.sample(id, labels),
      allTags: tags,
      allLabels: labels,
    };
  }

  /** How a group's judged sample came out: a yes on a tags-only card says the tags were right. */
  tally(id: string, group: Group, cards: CardRecord[], v: VerdictFile | undefined): Tally {
    const t: Tally = { sampled: cards.length, judged: 0, newRight: 0, oldRight: 0, arguable: 0 };
    for (const c of cards) {
      const j = this.items(v)?.[id]?.cards[c.id];
      if (!j || j.group !== group) continue;
      t.judged++;
      if (j.answer === 'arguable') t.arguable++;
      else if ((j.answer === 'yes') === (group === 'labels')) t.newRight++;
      else t.oldRight++;
    }
    return t;
  }

  /**
   * The verdict table's rows and the decision notes, per item: `name` as the
   * page shows it, `now` where the item reads today, `file` the config file
   * named when an item on labels fails its sample (counted in `bad`).
   */
  verdicts(
    drawn: Drawn[],
    v: VerdictFile | undefined,
    name: (id: string) => string,
    now: (id: string) => 'labels' | 'tags',
    file: string,
  ): { rows: (string | number)[][]; notes: string[]; bad: number } {
    const rows: (string | number)[][] = [];
    const notes: string[] = [];
    let bad = 0;
    for (const s of drawn) {
      const id = s.id;
      const t = this.tally(id, 'tags', s.tags, v);
      const l = this.tally(id, 'labels', s.labels, v);
      const pass = passes([t, l]);
      const iv = this.items(v)?.[id];
      const at = now(id);
      for (const [g, x] of [
        ['tags only', t],
        ['labels only', l],
      ] as const)
        rows.push([
          name(id),
          g,
          x.sampled,
          x.judged,
          x.newRight,
          x.oldRight,
          x.arguable,
          pass === undefined ? 'not judged' : pass ? 'passes' : 'fails',
          at,
        ]);
      if (at === 'labels' && pass === false) {
        bad++;
        console.error(`${id}: on labels in ${file}, but its sample fails`);
      }
      // An item judged with no reason yet ends at its colon: the formatter strips a trailing space.
      if (iv) notes.push(`- **${name(id)}** (${at}):${iv.why ? ` ${iv.why}` : ''}`);
      const old = [...s.tags, ...s.labels]
        .map((c) => ({ c, j: iv?.cards[c.id] }))
        .filter(
          ({ j }) =>
            j && j.answer !== 'arguable' && (j.answer === 'yes') !== (j.group === 'labels'),
        );
      if (old.length)
        notes.push(
          `  Old was right on: ${old.map(({ c, j }) => `${c.name} (${j!.group} only: ${j!.why})`).join('; ')}.`,
        );
    }
    return { rows, notes, bad };
  }

  /** Every sampled card with its labels and answer, for reading (not committed). */
  writeSamples(
    title: string,
    drawn: Drawn[],
    v: VerdictFile | undefined,
    name: (id: string) => string,
    withText = false,
  ): void {
    mkdirSync(this.o.work, { recursive: true });
    const list: string[] = [`# ${title}: samples`, ''];
    for (const s of drawn) {
      list.push(`## ${name(s.id)}`, '');
      for (const [g, cs] of [
        ['tags', s.tags],
        ['labels', s.labels],
      ] as const) {
        list.push(
          `### ${g} only (${cs.length} of ${g === 'tags' ? s.allTags.length : s.allLabels.length})`,
          '',
        );
        for (const c of cs) {
          const j = this.items(v)?.[s.id]?.cards[c.id];
          list.push(
            `- ${c.name} [${c.rarity}] ${j ? `${j.answer}: ${j.why}` : 'not judged'}`,
            ...(withText ? [`  text: ${c.text.replace(/\n/g, ' / ')}`] : []),
            `  labels: ${JSON.stringify(cardLabelEntries(c))} unread ${c.unread ?? 0}`,
            `  tags: ${c.tags.join(' ')}`,
          );
        }
        list.push('');
      }
    }
    writeFileSync(path.join(this.o.work, 'compare.md'), list.join('\n'));
  }

  /**
   * One blind packet per item: `header` (what the judge reads before the
   * cards) and its sampled cards in a seeded order, with a key apart. Given
   * the verdicts, only the sampled cards they have no answer for. A
   * `question` asks each card its own, under its text.
   */
  writePackets(
    drawn: Drawn[],
    dataVersion: string,
    judged: VerdictFile | undefined,
    header: (id: string) => string[],
    question?: (id: string, card: CardRecord) => string,
  ): number {
    const dir = path.join(this.o.work, 'packets');
    mkdirSync(dir, { recursive: true });
    mkdirSync(path.join(this.o.work, 'answers'), { recursive: true });
    const key: Record<string, Record<string, { id: string; group: Group }>> = {};
    for (const s of drawn) {
      const id = s.id;
      const answered = this.items(judged)?.[id]?.cards ?? {};
      const items = [
        ...s.tags.map((c) => ({ c, group: 'tags' as Group })),
        ...s.labels.map((c) => ({ c, group: 'labels' as Group })),
      ]
        .filter(({ c, group }) => answered[c.id]?.group !== group)
        .sort((a, b) =>
          this.rank(id, a.c.id, ':order') < this.rank(id, b.c.id, ':order') ? -1 : 1,
        );
      if (!items.length) continue;
      key[id] = {};
      const body: string[] = [
        ...header(id),
        `Write your answers as JSON to \`${this.o.answers}/${id}.json\`, an object keyed by card number: \`{ "1": { "answer": "yes", "why": "..." }, ... }\`, one entry for every card. Read no other file.`,
        '',
      ];
      items.forEach(({ c, group }, i) => {
        const n = String(i + 1);
        key[id]![n] = { id: c.id, group };
        body.push(`## Card ${n}`, '', cardText(c), '');
        if (question) body.push(`Question: ${question(id, c)}`, '');
      });
      writeFileSync(path.join(dir, `${id}.md`), body.join('\n'));
    }
    const seeds = Object.fromEntries(Object.keys(key).map((id) => [id, this.seedOf(id)]));
    writeFileSync(
      this.keyFile,
      JSON.stringify({ seed: this.o.seed, seeds, dataVersion, key }, null, 2) + '\n',
    );
    console.log(`wrote ${Object.keys(key).length} packets to ${path.relative(ROOT, dir)}`);
    return 0;
  }

  /**
   * Merge the judges' answers into the verdict file, keeping each item's decision and candidate.
   * An item whose packet was drawn with a new seed starts over with its new answers alone.
   */
  collect(drawn: Drawn[], dataVersion: string, old: VerdictFile | undefined): number {
    const keyFile = JSON.parse(readFileSync(this.keyFile, 'utf8')) as {
      seeds?: Record<string, string>;
      key: Record<string, Record<string, { id: string; group: Group }>>;
    };
    const items: Record<string, ItemVerdicts> = { ...(this.items(old) ?? {}) };
    const out: VerdictFile = {
      seed: this.o.seed,
      sampleSize: SAMPLE_SIZE,
      dataVersion,
      [this.o.field]: items,
    };
    let missing = 0;
    for (const s of drawn) {
      const id = s.id;
      const file = path.join(this.o.work, 'answers', `${id}.json`);
      const key = keyFile.key[id];
      if (!key || !existsSync(file)) continue;
      const answers = JSON.parse(readFileSync(file, 'utf8')) as Record<
        string,
        { answer: Answer; why: string }
      >;
      const prev = items[id];
      const seed = keyFile.seeds?.[id] ?? this.o.seed;
      const reseeded = seed !== (prev?.seed ?? this.o.seed);
      const item: ItemVerdicts = {
        ...(seed !== this.o.seed ? { seed } : {}),
        decision: prev?.decision ?? 'labels',
        why: prev?.why ?? '',
        cards: reseeded ? {} : { ...(prev?.cards ?? {}) },
        ...(prev?.candidate ? { candidate: prev.candidate } : {}),
        ...(prev?.themeCandidate ? { themeCandidate: prev.themeCandidate } : {}),
      };
      const names = new Map([...s.tags, ...s.labels].map((c) => [c.id, c.name]));
      for (const [n, { id: cardId, group }] of Object.entries(key)) {
        const a = answers[n];
        if (!a || !['yes', 'no', 'arguable'].includes(a.answer)) {
          missing++;
          console.error(`${id} card ${n}: no valid answer`);
          continue;
        }
        item.cards[cardId] = {
          name: names.get(cardId) ?? cardId,
          group,
          answer: a.answer,
          why: a.why,
        };
      }
      items[id] = item;
    }
    writeFileSync(this.o.verdicts, JSON.stringify(out, null, 2) + '\n');
    console.log(
      `wrote ${path.relative(ROOT, this.o.verdicts)}${missing ? `, ${missing} answers missing` : ''}`,
    );
    return missing ? 1 : 0;
  }
}
