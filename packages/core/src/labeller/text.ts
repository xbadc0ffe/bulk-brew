// Splitting card text: sentences, separators outside quotes and braces, keyword
// lists, and the normalized text with a map back to the printed one. Shared by
// the structure reader (structure.ts) and the card needs reader. Pure: no DOM,
// Node, or network.

import type { CardRecord } from '../types.ts';

export function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Split at sentence ends outside quotes; offsets are into `text`. */
export function sentences(text: string): { text: string; start: number }[] {
  const out: { text: string; start: number }[] = [];
  let quote = false;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"' || ch === '“' || ch === '”') quote = !quote;
    if (
      ch === '.' &&
      !quote &&
      (i + 1 === text.length || text[i + 1] === ' ') &&
      !/(?:^|[\s.])(?:[A-WYZ]|Lt|Dr|Mr|Mrs|Ms|St|Jr|Sr|Capt|Cmdr|Gen|Sgt|Col|vs)$/.test(
        text.slice(start, i),
      )
    ) {
      const s = text.slice(start, i + 1);
      if (s.trim()) out.push({ text: s, start });
      start = i + 2;
    }
  }
  if (start < text.length && text.slice(start).trim()) out.push({ text: text.slice(start), start });
  return out;
}

/** Split at a separator outside quotes and braces. */
export function splitTop(text: string, sep: string): string[] {
  const out: string[] = [];
  let quote = false;
  let depth = 0;
  let last = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') quote = !quote;
    else if (ch === '{') depth++;
    else if (ch === '}') depth--;
    else if (!quote && depth === 0 && text.startsWith(sep, i)) {
      out.push(text.slice(last, i));
      last = i + sep.length;
      i += sep.length - 1;
    }
  }
  out.push(text.slice(last));
  return out;
}

/** Keyword parts of a line: a keyword with "—" takes the rest of the line as its cost. */
export function keywordParts(line: string): string[] {
  const out: string[] = [];
  for (const piece of splitTop(line.replace(/\.$/, ''), '; ')) {
    const dash = piece.indexOf('—');
    const head = dash >= 0 ? piece.slice(0, dash) : piece;
    const parts = splitTop(head, ', ');
    if (dash >= 0) parts[parts.length - 1] += piece.slice(dash);
    out.push(...parts);
  }
  return out.map((p) => p.trim());
}

/**
 * The card's own names (full, faces, short "Lo and Li" before a comma, a legend's "Uglúk" before
 * " of ") as "~", longest first.
 */
export function selfNames(card: CardRecord): RegExp[] {
  const names = new Set<string>();
  const legend = /\bLegendary\b/.test(card.typeLine);
  for (const n of [card.name, ...(card.faces ?? []).map((f) => f.name)]) {
    for (const part of n.split(' // ')) {
      names.add(part);
      const short = part.split(', ')[0]!;
      // "MJ, Rising Star" says "MJ": two capitals are a name too.
      if (short.length >= 3 || (short !== part && /^[A-Z]{2}$/.test(short))) names.add(short);
      const the = / the /.exec(part);
      if (the && the.index >= 3) names.add(part.slice(0, the.index));
      // "Uglúk of the White Hand" says "Uglúk".
      const of = legend && !part.includes(', ') ? / of /.exec(part) : null;
      if (of && of.index >= 3) names.add(part.slice(0, of.index));
    }
  }
  return (
    [...names]
      .filter((n) => n.length >= 3 || /^[A-Z]{2}$/.test(n))
      .sort((a, b) => b.length - a.length)
      // "A Lukka planeswalker" is any card of that planeswalker type, not this one.
      .map((n) => new RegExp(`(?<![\\w'])${escapeRe(n)}(?![\\w]| planeswalker\\b)`, 'g'))
  );
}

/**
 * A text normalized for reading, and where each of its characters came from:
 * character i stands for `printed.slice(from[i], to[i])` (a "~" for a whole name).
 */
export interface Normalized {
  text: string;
  from: number[];
  to: number[];
}

/** Replace every match of a regular expression (with no capture groups) with fixed text, keeping the map. */
function replaceMapped(m: Normalized, re: RegExp, by: string): Normalized {
  const from: number[] = [];
  const to: number[] = [];
  let last = 0;
  let changed = false;
  const copy = (end: number) => {
    for (let i = last; i < end; i++) {
      from.push(m.from[i]!);
      to.push(m.to[i]!);
    }
  };
  // The same replace call as plain normalizing, so the text cannot differ; the map rides along.
  const text = m.text.replace(re, (match: string, at: number) => {
    // A match replaced by itself (a single space) leaves the map as it is.
    if (match === by) return by;
    changed = true;
    copy(at);
    for (let i = 0; i < by.length; i++) {
      from.push(m.from[at]!);
      to.push(m.to[at + match.length - 1]!);
    }
    last = at + match.length;
    return by;
  });
  if (!changed) return m;
  copy(m.text.length);
  return { text, from, to };
}

/**
 * Text as the readers see it: straight quotes, a plain minus, single spaces,
 * and "~" for the card's names and the nouns it uses for itself ("this creature").
 * With `brackets`, a cleave card's square brackets go and their words stay: the
 * spell as cast for its mana cost.
 */
export function normalizeText(
  text: string,
  names: readonly RegExp[],
  selfNoun: RegExp,
  brackets = false,
): Normalized {
  let m: Normalized = { text, from: [], to: [] };
  for (let i = 0; i < text.length; i++) {
    m.from.push(i);
    m.to.push(i + 1);
  }
  if (brackets) m = replaceMapped(m, /[[\]]/g, '');
  m = replaceMapped(m, /[’‘]/g, "'");
  m = replaceMapped(m, /−/g, '-');
  m = replaceMapped(m, /\s+/g, ' ');
  const trimmed = m.text.trim();
  if (trimmed !== m.text) {
    const lead = m.text.length - m.text.trimStart().length;
    m = {
      text: trimmed,
      from: m.from.slice(lead, lead + trimmed.length),
      to: m.to.slice(lead, lead + trimmed.length),
    };
  }
  for (const re of names) m = replaceMapped(m, re, '~');
  // "~ enters with a shield counter on him", "return her to the battlefield transformed under
  // her owner's control": a named character is "it" to the rules.
  m = replaceMapped(
    m,
    /(?<=\b(?:counters? on|return|exile|put|untap|tap|sacrifice|destroy) )(?:him|her)\b/g,
    'it',
  );
  m = replaceMapped(m, /\b(?:his|her)(?= (?:owner's|other types)\b)/g, 'its');
  return replaceMapped(m, selfNoun, '~');
}
