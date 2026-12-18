import { describe, expect, it } from 'vitest';
import { printingImageUrl, type CardRecord } from '@bulk-brew/core';
import {
  API_SPACING_MS,
  BACKOFF_MS,
  NAMED_SPACING_MS,
  createScryfallGate,
  isScryfallApi,
} from '../src/data/scryfallGate.ts';

/** A clock the test moves by hand; timers run when their time comes. */
function fakeClock() {
  let now = 0;
  let timers: { at: number; fn: () => void }[] = [];
  return {
    now: () => now,
    setTimeout(fn: () => void, ms: number) {
      timers.push({ at: now + ms, fn });
    },
    /** Move time forward, running each timer that falls due, in order. */
    advance(ms: number) {
      const end = now + ms;
      for (;;) {
        const due = timers.filter((t) => t.at <= end).sort((a, b) => a.at - b.at)[0];
        if (!due) break;
        timers = timers.filter((t) => t !== due);
        now = Math.max(now, due.at);
        due.fn();
      }
      now = end;
    },
  };
}

const lookup = (n: number) => `https://api.scryfall.com/cards/m10/${n}?format=image&version=large`;
const named = (n: number) =>
  `https://api.scryfall.com/cards/named?exact=Card${n}&set=m10&format=image&version=large`;

/** Ask for each address; returns when each was answered and how. */
function askAll(
  gate: ReturnType<typeof createScryfallGate>,
  clock: { now(): number },
  urls: string[],
) {
  const answers: { url: string; go: boolean; at: number }[] = [];
  for (const url of urls) gate.ask(url, (go) => answers.push({ url, go, at: clock.now() }));
  return answers;
}

describe('the Scryfall gate', () => {
  it('lets a burst of lookups through one at a time, 10 a second', () => {
    const clock = fakeClock();
    const gate = createScryfallGate(clock);
    const answers = askAll(gate, clock, [1, 2, 3, 4, 5].map(lookup));
    expect(answers).toEqual([]); // never answered during the call
    clock.advance(1000);
    expect(answers.map((a) => a.go)).toEqual([true, true, true, true, true]);
    expect(answers.map((a) => a.at)).toEqual([0, 100, 200, 300, 400]);
    for (let i = 1; i < answers.length; i++)
      expect(answers[i]!.at - answers[i - 1]!.at).toBeGreaterThanOrEqual(API_SPACING_MS);
  });

  it('spaces lookups by name at 2 a second', () => {
    const clock = fakeClock();
    const gate = createScryfallGate(clock);
    const answers = askAll(gate, clock, [named(1), lookup(1), named(2)]);
    clock.advance(2000);
    expect(answers.map((a) => a.at)).toEqual([0, 100, NAMED_SPACING_MS]);
  });

  it('holds off after a failure, answering no to every waiting and new ask', () => {
    const clock = fakeClock();
    const gate = createScryfallGate(clock);
    const answers = askAll(gate, clock, [1, 2, 3].map(lookup));
    clock.advance(0);
    expect(answers).toEqual([{ url: lookup(1), go: true, at: 0 }]);
    // The first load fails: it may have been a 429, which an <img> cannot tell apart.
    gate.failed(lookup(1));
    clock.advance(1000);
    expect(answers.slice(1).map((a) => a.go)).toEqual([false, false]);
    const later = askAll(gate, clock, [lookup(4)]);
    clock.advance(BACKOFF_MS - 2000);
    expect(later.map((a) => a.go)).toEqual([false]);
    // Once the time is up, lookups go again; the failed address is remembered.
    clock.advance(1000);
    const after = askAll(gate, clock, [lookup(5)]);
    clock.advance(0);
    expect(after.map((a) => a.go)).toEqual([true]);
    expect(gate.hasFailed(lookup(1))).toBe(true);
    expect(gate.hasFailed(lookup(5))).toBe(false);
  });

  it('forgets an ask that is withdrawn before its turn', () => {
    const clock = fakeClock();
    const gate = createScryfallGate(clock);
    const answers: string[] = [];
    gate.ask(lookup(1), () => answers.push('one'));
    const withdraw = gate.ask(lookup(2), () => answers.push('two'));
    gate.ask(lookup(3), () => answers.push('three'));
    withdraw();
    clock.advance(1000);
    expect(answers).toEqual(['one', 'three']);
  });

  it('paces exactly the set-specific lookups, not the default images', () => {
    const card = { name: 'Lightning Bolt' } as CardRecord;
    expect(isScryfallApi(printingImageUrl({ set: 'm10', collectorNumber: '146' }, card.name))).toBe(
      true,
    );
    expect(isScryfallApi(printingImageUrl({ set: 'm10' }, card.name))).toBe(true);
    expect(isScryfallApi('https://cards.scryfall.io/small/front/a/b/ab.jpg')).toBe(false);
  });
});
