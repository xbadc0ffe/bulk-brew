import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Candidate, Color } from '@bulk-brew/core';
import { hash32 } from '../src/corpus.ts';
import { collate, type AnswerFile } from '../src/review/collate.ts';
import {
  isThemedStyle,
  readRubric,
  RUBRIC_FILE,
  rubricFor,
  THEMED_END,
  THEMED_START,
  type BatchKey,
  type PairKey,
  type PlanJob,
} from '../src/review/packets.ts';
import {
  checkThemedCalibration,
  THEMED_LADDER,
  THEMED_PAIRS,
  themedOrder,
  type ThemedRung,
} from '../src/review/calibrate.ts';
import {
  movedCopies,
  themeSwapDeck,
  type ThemeFacts,
  type ThemeLook,
  type ThemeSide,
} from '../src/review/algos/themed-ladder.ts';
import type { BuiltDeck } from '../src/review/version.ts';

describe('the themed rubric section', () => {
  it('leaves plain batches the rubric the plain calibration passed on, byte for byte', () => {
    // FNV-1a of eval/panel-rubric.md as the cq1 calibration judged it; a change needs a new calibration.
    expect(hash32(readRubric(false)).toString(16).padStart(8, '0')).toBe('34359246');
    const file = readFileSync(RUBRIC_FILE, 'utf8');
    expect(file).toContain(THEMED_START);
    expect(readRubric(false)).not.toContain('### 7. Theme');
  });

  it('gives themed batches test 7 without the marker lines', () => {
    const themed = readRubric(true);
    expect(themed).toContain('### 7. Theme');
    expect(themed).toContain(
      '`decent_of_style` is true exactly when the deck is decent and passes test 7',
    );
    expect(themed).not.toContain('<!--');
    expect(themed).not.toMatch(/\n\n\n/);
    // Only the section is added: cutting it out again gives the plain rubric.
    const start = themed.indexOf('## Themed requests');
    const end = themed.indexOf('## Size notes');
    expect(themed.slice(0, start) + themed.slice(end)).toBe(readRubric(false));
  });

  it('refuses a rubric whose section markers are missing or out of order', () => {
    const ok = `a\n\n${THEMED_START}\n\nb\n\n${THEMED_END}\n\nc\n`;
    expect(rubricFor(ok, false)).toBe('a\n\nc\n');
    expect(rubricFor(ok, true)).toBe('a\n\nb\n\nc\n');
    expect(() => rubricFor('a\n', false)).toThrow(/themed:start/);
    expect(() => rubricFor(`${THEMED_END}\n\n${THEMED_START}\n\n`, true)).toThrow();
  });

  it('calls themes and tribes themed, never best fit or a shape', () => {
    const arche = [
      { id: 'aggro', kind: 'composition' },
      { id: 'tokens', kind: 'synergy' },
    ];
    expect(isThemedStyle('tokens', arche)).toBe(true);
    expect(isThemedStyle('tribal:Elf', arche)).toBe(true);
    expect(isThemedStyle('aggro', arche)).toBe(false);
    expect(isThemedStyle(undefined, arche)).toBe(false);
    expect(isThemedStyle('unknown', arche)).toBe(false);
  });
});

describe('themed rungs', () => {
  // p: payoffs, s: setup, x: neither in the deck; o: off-theme pool cards; t: an on-theme pool card.
  const facts: Record<string, ThemeFacts> = {
    p2: { spell: true, strength: 5, bucket: 2, creature: true, roles: [] },
    p4: { spell: true, strength: 6, bucket: 4, creature: false, roles: [] },
    s1: { spell: true, strength: 3, bucket: 1, creature: true, roles: [] },
    s3: { spell: true, strength: 4, bucket: 3, creature: true, roles: [] },
    x2: { spell: true, strength: 7, bucket: 2, creature: false, roles: ['removal'] },
    cmd: { spell: true, strength: 8, bucket: 4, creature: true, roles: [] },
    land: { spell: false, strength: 0, bucket: -1, creature: false, roles: [] },
    oa: { spell: true, strength: 5.2, bucket: 2, creature: true, roles: [] },
    ob: { spell: true, strength: 5.1, bucket: 2, creature: false, roles: [] },
    oc: { spell: true, strength: 5, bucket: 2, creature: true, roles: ['removal'] },
    od: { spell: true, strength: 9, bucket: 2, creature: true, roles: [] },
    oe: { spell: true, strength: 6, bucket: 4, creature: false, roles: [] },
    of: { spell: true, strength: 3, bucket: 1, creature: true, roles: [] },
    og: { spell: true, strength: 4, bucket: 3, creature: true, roles: [] },
    t2: { spell: true, strength: 5, bucket: 2, creature: true, roles: [] },
  };
  const side: Record<string, ThemeSide> = {
    p2: 'payoff',
    p4: 'payoff',
    s1: 'setup',
    s3: 'setup',
    cmd: 'payoff',
    t2: 'setup',
  };
  const look: ThemeLook = {
    facts: (id) => facts[id],
    sideOf: (id) => side[id],
    offTheme: (id) => id.startsWith('o'),
  };
  const deck: BuiltDeck = {
    name: 'd',
    archetype: 'tokens',
    colors: ['W'],
    commander: 'cmd',
    cards: [
      { id: 'cmd', qty: 1 },
      { id: 'p2', qty: 4 },
      { id: 'p4', qty: 2 },
      { id: 's1', qty: 4 },
      { id: 's3', qty: 4 },
      { id: 'x2', qty: 4 },
      { id: 'land', qty: 2 },
    ],
    basics: { W: 22 },
  };
  const cand = (id: string, available = 4) =>
    ({ facts: { card: { id }, ...facts[id] }, available }) as unknown as Candidate;
  const pool = ['oa', 'ob', 'oc', 'od', 'oe', 'of', 'og', 't2', 'x2'].map((id) => cand(id));
  const count = (d: BuiltDeck) => d.cards.reduce((n, c) => n + c.qty, 0);
  const ex = (d: BuiltDeck) =>
    d.explanation as {
      removed: { id: string; qty: number }[];
      added: { id: string; qty: number }[];
    };

  it('hollows: every payoff copy for an off-theme card of its mana value, kind, and strength', () => {
    const h = themeSwapDeck(deck, pool, 'payoff', look);
    expect(count(h)).toBe(count(deck));
    expect(h.basics).toEqual(deck.basics);
    expect(h.commander).toBe('cmd');
    expect(h.cards.find((c) => c.id === 'cmd')?.qty).toBe(1);
    // p2, a creature with no answer role: oa (creature, nearest strength), never ob (not a
    // creature), oc (removal), od (far in strength), or t2 (on theme).
    expect(ex(h).removed).toEqual([
      { id: 'p2', qty: 4 },
      { id: 'p4', qty: 2 },
    ]);
    expect(ex(h).added).toEqual([
      { id: 'oa', qty: 4 },
      { id: 'oe', qty: 2 },
    ]);
    expect(movedCopies(h)).toBe(6);
  });

  it('unsupports: the setup instead, and takes the next card when the first runs out', () => {
    const thin = pool.map((c) => (c.facts.card.id === 'of' ? cand('of', 3) : c));
    const u = themeSwapDeck(deck, thin, 'setup', look);
    expect(ex(u).removed).toEqual([
      { id: 's1', qty: 4 },
      { id: 's3', qty: 4 },
    ]);
    // s1 (mana value 1): 3 of, then the nearest mana value left with a creature, oa at 2.
    expect(ex(u).added).toEqual([
      { id: 'of', qty: 3 },
      { id: 'oa', qty: 1 },
      { id: 'og', qty: 4 },
    ]);
    expect(count(u)).toBe(count(deck));
  });

  it('keeps copies it has no replacement for', () => {
    const u = themeSwapDeck(deck, [cand('of', 2)], 'setup', look);
    expect(ex(u).removed).toEqual([{ id: 's1', qty: 2 }]);
    expect(u.cards.find((c) => c.id === 's1')?.qty).toBe(2);
    expect(u.cards.find((c) => c.id === 's3')?.qty).toBe(4);
    expect(count(u)).toBe(count(deck));
  });
});

describe('themed calibration', () => {
  const ref = (version: string, i: number) => ({
    file: `decks/${version}/r${i}.json`,
    version,
    pool: { id: `p${i}`, source: 's', kind: 'theme' },
    request: { size: 60 as const, colors: ['W' as Color], style: 'tokens', seed: 1 },
    archetype: 'tokens',
    copies: { 'Grave Looter': 4, Plains: 20 },
  });
  function themedKey(n: number): BatchKey {
    const packets: BatchKey['packets'] = {};
    let k = 0;
    for (let i = 0; i < n; i++)
      THEMED_PAIRS.forEach((p, r) => {
        const [A, B] =
          (i + r) % 2 ? [ref(p.high, i), ref(p.low, i)] : [ref(p.low, i), ref(p.high, i)];
        packets[`pair-${String(++k).padStart(4, '0')}`] = {
          kind: 'pair',
          pair: { A, B, match: 'same-request' },
          styleShown: 'tokens',
        };
      });
    return {
      batch: 'calt',
      options: {
        decks: 'ladder',
        seed: 1,
        quota: 0,
        twoJudges: 0,
        anchors: 0,
        ladder: { sizes: [60], perSize: n, themed: true },
        themed: true,
      },
      packets,
      inventory: [],
      notes: [],
    };
  }
  const rank = (v: string) => THEMED_LADDER.indexOf(v as ThemedRung);
  const side = (decent: boolean, ofStyle: boolean) => ({
    cut: [],
    failures: decent ? [] : ['plan'],
    decent,
    score: decent ? 4 : 2,
    decent_of_style: decent && ofStyle,
  });
  function answers(
    key: BatchKey,
    highWins: (low: string, high: string, i: number) => boolean,
  ): AnswerFile[] {
    return Object.entries(key.packets).map(([id, e]) => {
      const p = (e as PairKey).pair;
      const hi = rank(p.A.version) > rank(p.B.version) ? 'A' : 'B';
      const lo = hi === 'A' ? 'B' : 'A';
      const i = Number(p.A.pool.id.slice(1));
      const better = highWins(p[lo].version, p[hi].version, i) ? hi : lo;
      const decent = (v: string) => v !== 'random';
      const ofStyle = (v: string) => v === 'head' || v === 'weakened';
      const text = JSON.stringify({
        A: side(decent(p.A.version), ofStyle(p.A.version)),
        B: side(decent(p.B.version), ofStyle(p.B.version)),
        better,
        margin: 'clear',
        reason: 'r',
      });
      return { id, file: `j/${id}.json`, text };
    });
  }
  const key = themedKey(10);
  const failed = (k: ReturnType<typeof checkThemedCalibration>) =>
    k.checks.filter((x) => !x.ok && x.gated).map((x) => x.what);

  it('passes when the judges find the built-in order', () => {
    const k = checkThemedCalibration(
      collate(
        key,
        answers(key, (_, __, i) => i !== 0),
      ),
    );
    expect(failed(k)).toEqual([]);
    expect(k.passed).toBe(true);
    expect(k.pairs.filter((p) => p.size === null)).toHaveLength(THEMED_PAIRS.length);
    expect(
      k.checks.find((x) => x.what === 'hollow decks judged decent of their style'),
    ).toMatchObject({
      ok: true,
      gated: false,
    });
  });

  it('fails when judges cannot tell a hollow deck from the builder deck, but not on hollow against unsupported', () => {
    const flip = checkThemedCalibration(
      collate(
        key,
        answers(key, (low, high, i) =>
          low === 'hollow' && high === 'head' ? i % 2 === 0 : i !== 0,
        ),
      ),
    );
    expect(failed(flip)).toEqual(['head over hollow']);
    const report = checkThemedCalibration(
      collate(
        key,
        answers(key, (low, high, i) =>
          low === 'unsupported' && high === 'hollow' ? i % 2 === 0 : i !== 0,
        ),
      ),
    );
    expect(failed(report)).toEqual([]);
    expect(report.checks.find((x) => x.what === 'hollow over unsupported')).toMatchObject({
      ok: false,
      gated: false,
    });
  });

  it('takes tribe and theme requests in turn at 100, spread over pools', () => {
    const job = (pool: string, colors: string, style: string): PlanJob => ({
      pool,
      size: 100,
      colors,
      style,
    });
    const jobs = [
      job('data/review/pools/theme/x-theme-tokens-01.json', 'W', 'tokens'),
      job('data/review/pools/theme/x-theme-tokens-01.json', 'WB', 'tokens'),
      job('data/review/pools/theme/x-theme-lifegain-02.json', 'G', 'lifegain'),
      // A theme request on a tribe pool is a theme request.
      job('data/review/pools/tribe/x-tribe-elf-03.json', 'G', 'counters'),
      job('data/review/pools/tribe/x-tribe-elf-03.json', 'BG', 'tribal:Elf'),
      job('data/review/pools/tribe/x-tribe-elf-03.json', 'G', 'tribal:Elf'),
    ];
    const order = themedOrder(jobs, 100, 1);
    expect(order).toHaveLength(6);
    expect(order.map((j) => j.style!.startsWith('tribal:'))).toEqual([
      false,
      true,
      false,
      true,
      false,
      false,
    ]);
    // The three pools come before any repeats among the theme requests.
    const themes = order.filter((j) => !j.style!.startsWith('tribal:'));
    expect(new Set(themes.slice(0, 3).map((j) => j.pool)).size).toBe(3);
    expect(themedOrder(jobs, 100, 1)).toEqual(order);
  });
});
