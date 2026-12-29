// Exact draw odds for the judge: how often a hand holds enough lands, and
// whether the lands drawn can pay a cost's colored pips, a land of several
// colors paying any one of them once.

import { lnChoose } from '../colors.ts';

/** Cards seen by a turn: the opening seven and a draw each turn, the first one only on the draw. */
export function cardsSeen(turn: number, deck: number, onDraw: boolean): number {
  return Math.min(deck, 7 + Math.max(1, turn) - 1 + (onDraw ? 1 : 0));
}

/** Chance that `seen` cards from a deck of `deck` hold at least `want` of `copies`. */
export function drawChance(deck: number, copies: number, seen: number, want = 1): number {
  const total = lnChoose(deck, seen);
  let miss = 0;
  for (let k = 0; k < want; k++)
    miss += Math.exp(lnChoose(copies, k) + lnChoose(deck - copies, seen - k) - total);
  return Math.min(1, Math.max(0, 1 - miss));
}

/** Copies of mana sources that make the same colors. */
export interface SourceGroup {
  mask: number;
  copies: number;
}

export interface PipOdds {
  /** Chance to have seen at least `mana` sources. */
  mana: number;
  /** Chance that they pay every colored pip too, once `mana` of them are there. */
  colors: number;
}

/**
 * Odds of paying a cost of `mana` with these pips from `seen` cards. The
 * sources are drawn group by group; the state is how many are drawn and every
 * set of pips they can pay between them, so a two-color land never pays twice
 * and no order of paying is assumed.
 */
export function pipOdds(
  deck: number,
  groups: readonly SourceGroup[],
  pips: readonly number[],
  mana: number,
  seen: number,
): PipOdds {
  const kinds = [...new Set(pips)].sort((a, b) => a - b);
  const need = kinds.map((k) => pips.filter((p) => p === k).length);
  // A set of paid pips is one number, a digit per kind of pip.
  const place = need.map((_, i) => need.slice(0, i).reduce((n, x) => n * (x + 1), 1));
  const paidOf = (code: number, i: number) => Math.floor(code / place[i]!) % (need[i]! + 1);
  const full = need.reduce((n, x, i) => n + x * place[i]!, 0);

  // Groups that pay the same kinds of pip are one group.
  const merged = new Map<string, { pays: number[]; copies: number }>();
  let sources = 0;
  for (const g of groups) {
    if (g.copies <= 0) continue;
    sources += g.copies;
    const pays = kinds.flatMap((k, i) => (g.mask & k ? [i] : []));
    const key = pays.join();
    const at = merged.get(key);
    if (at) at.copies += g.copies;
    else merged.set(key, { pays, copies: g.copies });
  }

  let states = new Map<string, { drawn: number; paid: number[]; p: number }>([
    ['0|0', { drawn: 0, paid: [0], p: 1 }],
  ]);
  for (const { pays, copies } of merged.values()) {
    const next = new Map<string, { drawn: number; paid: number[]; p: number }>();
    for (const s of states.values()) {
      let paid = s.paid;
      for (let k = 0; k <= copies && s.drawn + k <= seen; k++) {
        if (k > 0 && pays.length) {
          const more = new Set(paid);
          for (const code of paid)
            for (const i of pays) if (paidOf(code, i) < need[i]!) more.add(code + place[i]!);
          paid = [...more].sort((a, b) => a - b);
        }
        const p = s.p * Math.exp(lnChoose(copies, k));
        const key = `${s.drawn + k}|${paid.join()}`;
        const at = next.get(key);
        if (at) at.p += p;
        else next.set(key, { drawn: s.drawn + k, paid, p });
      }
    }
    states = next;
  }
  let any = 0;
  let hit = 0;
  const total = lnChoose(deck, seen);
  for (const s of states.values()) {
    if (s.drawn < mana || seen - s.drawn > deck - sources) continue;
    const p = s.p * Math.exp(lnChoose(deck - sources, seen - s.drawn) - total);
    any += p;
    if (s.paid.includes(full)) hit += p;
  }
  return { mana: any, colors: any > 0 ? hit / any : 0 };
}
