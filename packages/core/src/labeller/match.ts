// Matching a template against a whole clause: literals must match where they
// stand, and each placeholder must be read in full by its own reader. Where a
// placeholder could end at several places, each is tried in order until the
// rest of the template matches too. Pure: no DOM, Node, or network.

import type { Segment } from './grammar.ts';

export interface Capture {
  ph: string;
  /** Offsets in the sentence. */
  from: number;
  to: number;
  value: unknown;
}

/**
 * Match `segs` against all of `s.slice(from, to)`. `read` reads a placeholder's
 * words at `[a, b)` of `s`, or returns undefined when it cannot read all of them.
 */
export function matchSegments(
  segs: readonly Segment[],
  s: string,
  from: number,
  to: number,
  read: (ph: string, a: number, b: number) => unknown,
): Capture[] | undefined {
  const sub = s.slice(from, to);
  const caps: Capture[] = [];
  const go = (i: number, pos: number): boolean => {
    if (i === segs.length) return pos === sub.length;
    const seg = segs[i]!;
    if ('lit' in seg) {
      const re = i === segs.length - 1 ? seg.end : seg.lit;
      re.lastIndex = pos;
      const m = re.exec(sub);
      return !!m && go(i + 1, pos + m[0].length);
    }
    const next = segs[i + 1];
    if (!next) {
      if (pos >= sub.length) return false;
      const v = read(seg.ph, from + pos, to);
      if (v === undefined) return false;
      caps.push({ ph: seg.ph, from: from + pos, to, value: v });
      return true;
    }
    if ('ph' in next) return false;
    let q = pos + 1;
    while (q <= sub.length) {
      next.find.lastIndex = q;
      const m = next.find.exec(sub);
      if (!m) return false;
      const end = m.index;
      if (end > pos) {
        const v = read(seg.ph, from + pos, from + end);
        if (v !== undefined) {
          caps.push({ ph: seg.ph, from: from + pos, to: from + end, value: v });
          if (go(i + 1, end)) return true;
          caps.pop();
        }
      }
      q = m.index + 1;
    }
    return false;
  };
  return go(0, 0) ? caps : undefined;
}
