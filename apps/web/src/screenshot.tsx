// Screenshot mode for the App Store images (docs/ios.md). This module loads only when a
// debug build of the iOS app was launched with -screenshot (AppViewController.swift);
// the web app and release builds never import it.
import { useEffect, useRef } from 'react';
import {
  addToPool,
  buildDeck,
  commitDeck,
  emptyPool,
  newDeckId,
  parseDecklist,
  resolveLines,
  toPoolEntries,
  type Color,
  type Deck,
  type DeckSize,
} from '@bulk-brew/core';
import { APPEARANCE_KEY, CONFIG, DEFAULT_SETTINGS, markTipSeen } from '@bulk-brew/ui';
import demoList from '../../../eval/pools/elf-tribe.txt?raw';
import { useAppState, type AppState } from './app-context.ts';
import type { ScreenshotRequest } from './native.ts';
import { useNav, type Nav } from './nav.ts';

/** The states a capture can ask for. */
const SHOTS = [
  'import',
  'pool',
  'build',
  'options',
  'deck',
  'why',
  'replace',
  'decks',
  'commanders',
  'commander',
] as const;
type Shot = (typeof SHOTS)[number];

/** The build the Build, options, deck, and Replace shots show. */
const BUILD: { size: DeckSize; colors: Color[] } = { size: 60, colors: ['B', 'G'] };
/** The Commander shot's commander and the tribe it leads. */
const COMMANDER = { name: 'Lathril, Blade of the Elves', style: 'tribal:Elf' };
/**
 * Left out of the demo list because they would show in the store images: a name that is a
 * blank reads as a glitch, and a character from another company's comics does not belong
 * in a store listing.
 */
const LEFT_OUT = ['_____ Bird Gets the Worm', 'Ant-Man, Scott Lang'];

/**
 * Decks on the Decks screen, oldest first, built from the demo list with fixed dates.
 * Each asks for an archetype as the Build screen does; `keep` leaves its cards in the list.
 */
const SAVED: { size: DeckSize; colors: Color[]; style: string; at: string; keep?: true }[] = [
  { size: 60, colors: ['W', 'U'], style: 'flyers', at: '2026-11-03T18:00:00.000Z' },
  { size: 20, colors: ['R'], style: 'aggro', at: '2026-11-08T18:00:00.000Z' },
  { size: 40, colors: ['U'], style: 'flyers', at: '2026-11-12T18:00:00.000Z' },
  { size: 60, colors: ['R', 'W'], style: 'aggro', at: '2026-11-15T18:00:00.000Z' },
  { size: 40, colors: ['W', 'B'], style: 'lifegain', at: '2026-11-19T18:00:00.000Z' },
  { size: 20, colors: ['B'], style: 'tokens', at: '2026-11-22T18:00:00.000Z' },
  { size: 20, colors: ['W'], style: 'flyers', at: '2026-11-22T18:30:00.000Z' },
  { size: 60, colors: ['U', 'R'], style: 'spells', at: '2026-11-26T18:00:00.000Z' },
  { size: 40, colors: ['R'], style: 'burn', at: '2026-12-01T18:00:00.000Z' },
  { size: 40, colors: ['U', 'B'], style: 'control', at: '2026-12-05T18:00:00.000Z' },
  { size: 60, colors: ['W', 'G'], style: 'tokens', at: '2026-12-09T18:00:00.000Z', keep: true },
];
const SEEDED_AT = '2026-11-01T18:00:00.000Z';

/** What the Import shot has typed in: a short list with one misspelled name. */
const IMPORT_TEXT = [
  '1 Lathril, Blade of the Elves',
  '4 Llanowar Elves',
  '3 Elvish Warmaster',
  '2 Wirewood Symbiote',
  '1 Elvish Visonary',
  '12 Forest',
].join('\n');

/**
 * Before the first render: the appearance asked for, at the normal size and theme, and
 * the backup tip already seen, so it never covers a capture.
 */
// eslint-disable-next-line react-refresh/only-export-components -- loaded once, never hot-reloaded
export function prepare(request: ScreenshotRequest): void {
  localStorage.setItem(
    APPEARANCE_KEY,
    JSON.stringify({ mode: request.appearance, theme: 'grey', textSize: 100 }),
  );
  markTipSeen();
}

type Live = () => { app: AppState; nav: Nav };

/**
 * Inside the shell: replaces the bulk list, decks, and settings with the demo ones, opens
 * the screen asked for, waits for it to settle, and logs "screenshot ready" for the capture
 * script (Capacitor prints the page's console to the app's standard output).
 */
export default function ScreenshotDriver({ request }: { request: ScreenshotRequest }) {
  const app = useAppState();
  const nav = useNav();
  const latest = useRef({ app, nav });
  useEffect(() => {
    latest.current = { app, nav };
  });
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    drive(request, () => latest.current).then(
      () => console.log(`screenshot ready: ${request.shot}`),
      (err: unknown) => console.error(`screenshot failed: ${request.shot}: ${String(err)}`),
    );
  }, [request]);
  return null;
}

async function drive(request: ScreenshotRequest, live: Live): Promise<void> {
  const shot = request.shot as Shot;
  if (!SHOTS.includes(shot)) throw new Error(`unknown shot; one of ${SHOTS.join(', ')}`);
  await until(() => {
    const { app } = live();
    return app.index !== undefined && app.pool.loaded && app.decks.loaded && app.settings.loaded;
  });
  seed(live().app, request.art === 'on');
  await until(() => live().app.decks.decks.length === SAVED.length);

  if (shot === 'pool') {
    live().nav.go('pool');
  } else if (shot === 'import') {
    live().nav.go('import');
    const box = await until(() => document.querySelector('textarea'));
    type(box, IMPORT_TEXT);
    await until(() => /cards matched/.test(document.body.innerText));
  } else if (shot === 'decks') {
    live().nav.go('decks');
  } else {
    await openBuild(shot, live);
  }
  await settle();
}

/** The Build screen, then as far into a build as the shot asks. */
async function openBuild(shot: Shot, live: Live): Promise<void> {
  live().nav.go('build');
  await until(() => document.getElementById('build-title'));
  if (shot === 'commanders' || shot === 'commander') {
    live().app.build.setSize(100);
    await until(() => live().app.commanders.list);
    if (shot === 'commanders') {
      for (const c of ['B', 'G'] as const) live().app.build.toggleColor(c);
      return;
    }
    const lead = live().app.index!.find(COMMANDER.name);
    if (!lead) throw new Error(`${COMMANDER.name} is not in the card data`);
    // The style first: picking one drops a picked commander.
    live().app.build.setStyle(COMMANDER.style);
    await sleep(100);
    live().app.build.setCommander(lead.id);
  } else {
    live().app.build.setSize(BUILD.size);
    for (const c of BUILD.colors) live().app.build.toggleColor(c);
  }
  // Options arrive one by one; wait until the list stops changing.
  await stable(() => {
    const o = live().app.options;
    return o.working || o.options.length === 0 ? undefined : o.options.map((x) => x.key).join();
  });
  if (shot === 'build') return;
  if (shot === 'options') {
    document.getElementById('options-title')?.scrollIntoView({ block: 'start' });
    return;
  }
  live().app.build.open(live().app.options.options[0]!.result);
  await until(() => document.querySelector('[data-card-id]'));
  if (shot === 'why') {
    document.querySelector('aside[aria-label="Deck details"]')?.scrollIntoView({ block: 'start' });
  } else if (shot === 'replace') {
    // The first card of the list that can be swapped: not the commander, not a basic land.
    const deck = live().app.build.result!.deck;
    const id = [...document.querySelectorAll<HTMLElement>('[data-card-id]')]
      .map((el) => el.dataset.cardId!)
      .find(
        (cid) => cid !== deck.commander && !live().app.index!.get(cid)?.typeLine.includes('Basic'),
      );
    if (!id) throw new Error('no card to replace');
    live().app.detail.open(id);
    const button = await until(() =>
      [...document.querySelectorAll('button')].find((b) => b.textContent === 'Replace this card'),
    );
    button.click();
    await until(() => document.querySelector('[data-option-id]'));
  }
}

/** The demo bulk list less the accepted decks' cards, those decks, and the default settings. */
function seed(app: AppState, art: boolean): void {
  const index = app.index!;
  const settings = DEFAULT_SETTINGS;
  const list = demoList
    .split('\n')
    .filter((line) => !LEFT_OUT.some((name) => line.endsWith(name)))
    .join('\n');
  const lines = resolveLines(parseDecklist(list).lines, index, { suggest: false }).resolved;
  let pool = addToPool(emptyPool(SEEDED_AT), toPoolEntries(lines), SEEDED_AT);
  const decks: Deck[] = [];
  for (const s of SAVED) {
    const request = {
      size: s.size,
      colors: s.colors,
      settings,
      style: s.style,
      requireStyle: true,
    };
    const { deck } = buildDeck(request, pool, index, CONFIG);
    const fresh: Deck = {
      ...deck,
      id: newDeckId(`${s.at}:${deck.name}`),
      createdAt: s.at,
      committed: false,
    };
    if (s.keep) {
      decks.unshift(fresh);
      continue;
    }
    const done = commitDeck(pool, fresh, settings, index, CONFIG, s.at);
    pool = done.pool;
    decks.unshift(done.deck);
  }
  app.pool.actions.transform(() => pool);
  app.decks.replaceAll(decks);
  app.settings.reset();
  app.settings.update({ showArt: art });
}

/** Set a text box's value the way typing does, so React sees the change. */
function type(box: HTMLTextAreaElement, text: string): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
  setter.call(box, text);
  box.dispatchEvent(new Event('input', { bubbles: true }));
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Poll until the check returns something truthy, and return it. */
async function until<T>(check: () => T | undefined | null | false, ms = 60_000): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    const value = check();
    if (value) return value;
    if (Date.now() > end) throw new Error(`timed out waiting for ${check.toString()}`);
    await sleep(100);
  }
}

/** Poll until the check gives the same defined answer for a second. */
async function stable(check: () => string | undefined, ms = 120_000): Promise<void> {
  const end = Date.now() + ms;
  let last: string | undefined;
  let since = Date.now();
  for (;;) {
    const value = check();
    if (value === undefined || value !== last) {
      last = value;
      since = Date.now();
    } else if (Date.now() - since >= 1000) return;
    if (Date.now() > end) throw new Error('timed out waiting for the deck options');
    await sleep(100);
  }
}

/**
 * Every image on screen loaded and faded in, and the layout still. Focus set by script
 * shows a keyboard focus ring that a tap would not, so it goes.
 */
async function settle(): Promise<void> {
  await sleep(500);
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  await until(() =>
    [...document.images].every((img) => !img.getClientRects().length || img.complete),
  );
  await sleep(1500);
}
