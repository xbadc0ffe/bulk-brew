// Finished draft events from 17Lands' public game data: one deck, its record,
// and the pilot's rank and win rate. The raw files (data/corpus/raw) and what
// is read from them stay local. The sealed sets are read only by exams.ts.

import { createReadStream, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createGunzip } from 'node:zlib';
import { normalizeName, type CardIndex } from '@bulk-brew/core';
import { CORPUS_DIR, CORPUS_RAW, splitCsvLine } from '../corpus.ts';

/** docs/judge.md, "Which data may be used for what". */
export const DESIGN_SETS = ['FDN', 'BLB', 'TDM', 'FIN', 'EOE', 'TLA', 'ECL', 'TMT'] as const;
export const CHOOSING_SETS = ['SOS', 'MSH'] as const;
export const SEALED_SETS = ['HOB', 'FRA', 'TRK'] as const;

/** Below this many games the win rate bucket mostly repeats the event being judged. */
const MIN_GAMES_BUCKET = 100;

export interface DraftEvent {
  id: string;
  set: string;
  /** Draft start, "YYYY-MM-DD HH:MM:SS". */
  time: string;
  rank: string;
  /** The player's win rate bucket. */
  skill: number;
  wins: number;
  losses: number;
  /** [oracle id, copies], basics included. */
  cards: [string, number][];
}

export interface EventFile {
  set: string;
  events: DraftEvent[];
  counts: {
    games: number;
    otherEventTypes: number;
    drafts: number;
    finishedSingleBuild: number;
    withSkillAndRank: number;
    droppedUnmatched: number;
    cardColumns: number;
    unmatchedColumns: string[];
  };
}

interface Draft {
  builds: Set<string>;
  time: string;
  rank: string;
  games: string;
  skill: string;
  matches: number[];
  wins: number;
  deck: [number, number][];
}

const rawFile = (set: string) => {
  const plain = path.join(CORPUS_RAW, `game_data_public.${set}.PremierDraft.csv.gz`);
  return existsSync(plain)
    ? plain
    : path.join(CORPUS_RAW, `game_data_public.${set}.PremierDraftCombined.csv.gz`);
};

/** A card by its name; a letter the export could not write is a "?" there ("Bespoke B?") and stands for any letter. */
function cardNamed(index: CardIndex, name: string): string | undefined {
  const hit = index.find(name);
  if (hit || !name.includes('?')) return hit?.id;
  const parts = name.split('?').map((p) => normalizeName(p).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const like = new RegExp(`^${parts.join('.')}$`);
  const names = [...index.names()].filter((n) => like.test(n));
  return names.length === 1 ? index.find(names[0]!)?.id : undefined;
}

/** Read one set's raw file: finished 40-card events with one build, a rank, and 100 or more games. */
export async function readEvents(set: string, index: CardIndex): Promise<EventFile> {
  const input = createReadStream(rawFile(set)).pipe(createGunzip({ chunkSize: 1 << 20 }));
  const drafts = new Map<string, Draft>();
  let header: string[] | undefined;
  const deckCols: { col: number; id: string | undefined; name: string }[] = [];
  let at: Record<string, number> = {};
  let games = 0;
  let other = 0;
  let rest: Buffer = Buffer.alloc(0);

  const line = (b: Buffer) => {
    if (b.length === 0) return;
    if (!header) {
      header = splitCsvLine(b.toString('utf8').trimEnd());
      header.forEach((name, col) => {
        if (!name.startsWith('deck_')) return;
        deckCols.push({ col, name: name.slice(5), id: cardNamed(index, name.slice(5)) });
      });
      at = Object.fromEntries(header.slice(0, 18).map((name, i) => [name, i]));
      const last = header.slice(-2).join();
      if (at.won !== 17 || last !== 'user_n_games_bucket,user_game_win_rate_bucket')
        throw new Error(`${set}: unexpected columns in the game data`);
      return;
    }
    // Only the first and last fields are needed once a draft's deck is known.
    const f = b.toString('latin1', 0, Math.min(b.length, 600)).split(',', 18);
    if (f[at.event_type!] !== 'PremierDraft') {
      other++;
      return;
    }
    games++;
    const id = f[at.draft_id!]!;
    let d = drafts.get(id);
    if (!d) {
      const all = b.toString('latin1').trimEnd().split(',');
      if (all.length !== header.length) throw new Error(`${set}: a row with quoted fields`);
      const deck: [number, number][] = [];
      deckCols.forEach(({ col }, i) => {
        const n = Number(all[col]);
        if (n > 0) deck.push([i, n]);
      });
      d = {
        builds: new Set(),
        time: f[at.draft_time!]!,
        rank: f[at.rank!]!,
        games: all.at(-2)!,
        skill: all.at(-1)!,
        matches: [],
        wins: 0,
        deck,
      };
      drafts.set(id, d);
    }
    d.builds.add(f[at.build_index!]!);
    d.matches.push(Number(f[at.match_number!]));
    if (f[at.won!]!.trimEnd() === 'True') d.wins++;
  };

  for await (const chunk of input as AsyncIterable<Buffer>) {
    const buf = rest.length ? Buffer.concat([rest, chunk]) : chunk;
    let from = 0;
    for (let to = buf.indexOf(10); to >= 0; to = buf.indexOf(10, from)) {
      line(buf.subarray(from, to));
      from = to + 1;
    }
    rest = buf.subarray(from);
  }
  line(rest);

  const events: DraftEvent[] = [];
  let finished = 0;
  let known = 0;
  let unmatched = 0;
  for (const [id, d] of drafts) {
    const losses = d.matches.length - d.wins;
    const inOrder = d.matches.sort((a, b) => a - b).every((m, i) => m === i + 1);
    const size = d.deck.reduce((n, [, q]) => n + q, 0);
    const over = (d.wins === 7 && losses < 3) || (losses === 3 && d.wins < 7);
    if (d.builds.size !== 1 || !inOrder || !over || size !== 40) continue;
    finished++;
    if (Number(d.games) < MIN_GAMES_BUCKET || !d.skill || !d.rank || d.rank === 'None') continue;
    known++;
    const cards = new Map<string, number>();
    let all = true;
    for (const [i, n] of d.deck) {
      const card = deckCols[i]!.id;
      if (card) cards.set(card, (cards.get(card) ?? 0) + n);
      else all = false;
    }
    if (!all) {
      unmatched++;
      continue;
    }
    events.push({
      id,
      set,
      time: d.time,
      rank: d.rank,
      skill: Number(d.skill),
      wins: d.wins,
      losses,
      cards: [...cards],
    });
  }
  events.sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : a.id < b.id ? -1 : 1));
  return {
    set,
    events,
    counts: {
      games,
      otherEventTypes: other,
      drafts: drafts.size,
      finishedSingleBuild: finished,
      withSkillAndRank: known,
      droppedUnmatched: unmatched,
      cardColumns: deckCols.length,
      unmatchedColumns: deckCols.filter((c) => !c.id).map((c) => c.name),
    },
  };
}

const CACHE = path.join(CORPUS_DIR, 'judge');

/** Events of a design or choosing set, read once and kept in data/corpus/judge. */
export async function openEvents(set: string, index: CardIndex): Promise<EventFile> {
  if ((SEALED_SETS as readonly string[]).includes(set))
    throw new Error(`${set} is sealed: only the exam maker reads it`);
  const file = path.join(CACHE, `events-${set}.json`);
  if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8')) as EventFile;
  const out = await readEvents(set, index);
  mkdirSync(CACHE, { recursive: true });
  writeFileSync(file, JSON.stringify(out));
  return out;
}
