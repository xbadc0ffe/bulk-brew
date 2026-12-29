// Ridge logistic regression on win and loss counts, by Newton's method.
// Events stop at 7 wins or 3 losses. Given the win chance p, the chance of a
// finished event is a constant times p^wins (1-p)^losses, so counts are the
// right weights under that stopping rule; an event's win share is not.

export interface Row {
  /** Column numbers and values; the intercept is added by the fit. */
  cols: ArrayLike<number>;
  vals: ArrayLike<number>;
  wins: number;
  losses: number;
}

/** Solve A x = b for a symmetric positive definite A (row-major, n by n), in place. */
export function solve(a: Float64Array, b: Float64Array, n: number): Float64Array {
  for (let j = 0; j < n; j++) {
    let d = a[j * n + j]!;
    for (let k = 0; k < j; k++) d -= a[j * n + k]! ** 2;
    if (!(d > 0)) throw new Error('matrix is not positive definite');
    const root = Math.sqrt(d);
    a[j * n + j] = root;
    for (let i = j + 1; i < n; i++) {
      let s = a[i * n + j]!;
      for (let k = 0; k < j; k++) s -= a[i * n + k]! * a[j * n + k]!;
      a[i * n + j] = s / root;
    }
  }
  const x = Float64Array.from(b);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < i; k++) x[i]! -= a[i * n + k]! * x[k]!;
    x[i]! /= a[i * n + i]!;
  }
  for (let i = n - 1; i >= 0; i--) {
    for (let k = i + 1; k < n; k++) x[i]! -= a[k * n + i]! * x[k]!;
    x[i]! /= a[i * n + i]!;
  }
  return x;
}

/**
 * Weights for `width` columns and, last, the intercept. `ridge` is the
 * penalty per column (half of it times the squared weight); the intercept has
 * none. Rows are read by index so a caller can build them on the fly.
 */
export function fitLogit(
  count: number,
  row: (i: number) => Row,
  width: number,
  ridge: (col: number) => number,
  rounds = 8,
): Float64Array {
  const n = width + 1;
  const w = new Float64Array(n);
  for (let round = 0; round < rounds; round++) {
    const h = new Float64Array(n * n);
    const g = new Float64Array(n);
    for (let i = 0; i < count; i++) {
      const r = row(i);
      const m = r.cols.length;
      let z = w[width]!;
      for (let j = 0; j < m; j++) z += w[r.cols[j]!]! * r.vals[j]!;
      const p = 1 / (1 + Math.exp(-z));
      const games = r.wins + r.losses;
      const e = r.wins - games * p;
      const v = games * p * (1 - p);
      g[width]! += e;
      h[width * n + width]! += v;
      for (let j = 0; j < m; j++) {
        const cj = r.cols[j]!;
        const xj = r.vals[j]!;
        g[cj]! += e * xj;
        h[width * n + cj]! += v * xj;
        const t = v * xj;
        for (let k = 0; k <= j; k++) {
          const ck = r.cols[k]!;
          if (cj >= ck) h[cj * n + ck]! += t * r.vals[k]!;
          else h[ck * n + cj]! += t * r.vals[k]!;
        }
      }
    }
    for (let c = 0; c < width; c++) {
      const l = ridge(c);
      g[c]! -= l * w[c]!;
      h[c * n + c]! += l;
    }
    h[width * n + width]! += 1e-9;
    const step = solve(h, g, n);
    let size = 0;
    for (let c = 0; c < n; c++) {
      w[c]! += step[c]!;
      size = Math.max(size, Math.abs(step[c]!));
    }
    if (size < 1e-7) break;
  }
  return w;
}
