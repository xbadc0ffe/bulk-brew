// Paces the set-specific art lookups, the app's only requests to api.scryfall.com
// (printingImageUrl in packages/core/src/images.ts). Scryfall allows 10 requests a
// second there, 2 a second for /cards/named, and asks that a 429 is never ignored.
// Default images come from cards.scryfall.io, which has no such limit, and skip this.
//
// The lookups are <img> loads, so the app never sees a status code: a 429 and a 404 (a
// printing Scryfall does not know) look the same. So every failed lookup counts as a
// possible rate limit: the app asks Scryfall nothing more for a while and shows the
// default image meanwhile, and never asks for that address again this session.

/** At least this long between two lookups: Scryfall's 10 a second. */
export const API_SPACING_MS = 100;
/** At least this long between two lookups by name: Scryfall's 2 a second for /cards/named. */
export const NAMED_SPACING_MS = 500;
/** How long the app asks nothing after a failed lookup. */
export const BACKOFF_MS = 60_000;

export interface Clock {
  now(): number;
  setTimeout(fn: () => void, ms: number): unknown;
}

export interface ScryfallGate {
  /**
   * Ask to load `url`. `answer` runs once, later: true when it may load now, false
   * when the app is holding off and the caller should show the default image. Returns
   * a function that withdraws a waiting ask.
   */
  ask(url: string, answer: (go: boolean) => void): () => void;
  /** The load failed; hold off, and never ask for this address again. */
  failed(url: string): void;
  /** True when a load of this address failed earlier in the session. */
  hasFailed(url: string): boolean;
}

/** True for an address the gate paces: anything on api.scryfall.com. */
export function isScryfallApi(url: string): boolean {
  return url.startsWith('https://api.scryfall.com/');
}

const isNamed = (url: string) => url.startsWith('https://api.scryfall.com/cards/named');

interface Waiting {
  url: string;
  answer: (go: boolean) => void;
}

export function createScryfallGate(clock: Clock): ScryfallGate {
  const queue: Waiting[] = [];
  const failures = new Set<string>();
  let nextAny = 0;
  let nextNamed = 0;
  let holdUntil = 0;
  let timer = false;

  /** Answer the waiting asks in order, each when its turn comes; one timer at a time. */
  const pump = () => {
    timer = false;
    while (queue.length > 0) {
      const now = clock.now();
      const head = queue[0]!;
      if (now < holdUntil) {
        queue.shift();
        head.answer(false);
        continue;
      }
      const due = Math.max(nextAny, isNamed(head.url) ? nextNamed : 0);
      if (now < due) {
        timer = true;
        clock.setTimeout(pump, due - now);
        return;
      }
      queue.shift();
      nextAny = now + API_SPACING_MS;
      if (isNamed(head.url)) nextNamed = now + NAMED_SPACING_MS;
      head.answer(true);
    }
  };

  return {
    ask(url, answer) {
      const entry: Waiting = { url, answer };
      queue.push(entry);
      // Always answered from a timer, never during the call, so callers see one order.
      if (!timer) {
        timer = true;
        clock.setTimeout(pump, 0);
      }
      return () => {
        const at = queue.indexOf(entry);
        if (at >= 0) queue.splice(at, 1);
      };
    },
    failed(url) {
      failures.add(url);
      holdUntil = clock.now() + BACKOFF_MS;
    },
    hasFailed: (url) => failures.has(url),
  };
}

/** The one gate every card image shares. */
export const scryfallGate = createScryfallGate({
  now: () => Date.now(),
  setTimeout: (fn, ms) => setTimeout(fn, ms),
});
