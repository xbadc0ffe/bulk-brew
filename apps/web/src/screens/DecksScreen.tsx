import { useMemo, useRef, useState, type MouseEvent } from 'react';
import { COLOR_LABELS, COLORS, pairPackets, type Color, type Deck } from '@bulk-brew/core';
import {
  archetypeInfo,
  ChoiceDialog,
  type Choice,
  ConfirmDialog,
  DeckList,
  deckColors,
  Dropdown,
  landCount,
  MenuItem,
  PHONE_QUERY,
  Pip,
  savedLabel,
  ui,
  useDeckActions,
  useMediaQuery,
  useStatus,
} from '@bulk-brew/ui';
import { useAppState } from '../app-context.ts';
import { FilterIcon, SortIcon } from '../icons.tsx';
import { hapticSuccess } from '../native.ts';
import { useNav } from '../nav.ts';
import { BackButton, PackGate } from '../screens.tsx';
import { DeckCardPanel, DeckLayout, ExportButton } from './DeckLayout.tsx';
import { DeckFilterSheet, DeckSortSheet, type DeckFacets } from './DecksPhone.tsx';
import { IconButton } from './PoolPhone.tsx';

export function DecksScreen() {
  return (
    <PackGate>
      <Decks />
    </PackGate>
  );
}

type View = { kind: 'list' } | { kind: 'deck'; id: string } | { kind: 'pair'; id: string };

/** Why Pair with is off: a packet needs another of a different color. */
const NO_PAIR = 'Save a 20-card packet of another color to pair with this one.';

/** Move focus once the element that had it is gone. */
function focusLater(id: string) {
  requestAnimationFrame(() => document.getElementById(id)?.focus());
}

function useActions() {
  const { decks, pool, index, config, settings } = useAppState();
  return useDeckActions({ index, config, pool, decks, settings: settings.settings });
}

function Decks() {
  const { decks } = useAppState();
  const [view, setView] = useState<View>({ kind: 'list' });
  const toList = () => {
    setView({ kind: 'list' });
    focusLater('decks-title');
  };
  const current = view.kind !== 'list' ? decks.decks.find((d) => d.id === view.id) : undefined;

  if (!decks.loaded) return <p className={`${ui.note} p-8`}>Loading decks</p>;
  if (current && view.kind === 'pair')
    return (
      <PairPackets
        packet={current}
        onBack={() => setView({ kind: 'deck', id: current.id })}
        onMerged={(id) => setView({ kind: 'deck', id })}
      />
    );
  if (current)
    return (
      <SavedDeck
        deck={current}
        onBack={toList}
        onPair={() => setView({ kind: 'pair', id: current.id })}
      />
    );
  return <DeckTable onOpen={(id) => setView({ kind: 'deck', id })} />;
}

export type DeckSortKey = 'name' | 'size' | 'archetype' | 'saved';
export type DeckSort = { key: DeckSortKey; dir: 'asc' | 'desc' } | undefined;

function nextDeckSort(cur: DeckSort, key: DeckSortKey): DeckSort {
  const first = key === 'saved' ? 'desc' : 'asc';
  if (!cur || cur.key !== key) return { key, dir: first };
  if (cur.dir === first) return { key, dir: first === 'asc' ? 'desc' : 'asc' };
  return undefined;
}

function toggle<T>(list: T[], id: T): T[] {
  return list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
}

/**
 * The deck's name as a button; clicking it turns it into a field. Enter or
 * leaving the field saves, Escape keeps the old name.
 */
function DeckName({ deck, heading }: { deck: Deck; heading?: boolean }) {
  const { decks } = useAppState();
  const [draft, setDraft] = useState<string>();
  const id = `name-${deck.id}`;
  // Enter and Escape hand focus back to the name; leaving the field leaves it where it went.
  const done = (save: boolean, refocus: boolean) => {
    const next = draft?.trim();
    if (save && next && next !== deck.name) decks.update({ ...deck, name: next });
    setDraft(undefined);
    if (refocus) focusLater(id);
  };
  const size = heading ? 'text-[1.0625rem]' : 'text-[0.8125rem]';
  if (draft !== undefined) {
    return (
      <input
        autoFocus
        value={draft}
        aria-label="Deck name"
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => done(true, false)}
        onClick={(e) => e.stopPropagation()}
        onFocus={(e) => e.target.select()}
        onKeyDown={(e) => {
          if (e.key === 'Enter') done(true, true);
          if (e.key === 'Escape') {
            e.stopPropagation();
            done(false, true);
          }
        }}
        className={`${ui.field} ${size} min-w-64 py-[3px] font-semibold`}
      />
    );
  }
  const button = (
    <button
      id={id}
      type="button"
      title="Click to rename"
      aria-label={`Rename ${deck.name}`}
      onClick={(e) => {
        e.stopPropagation();
        setDraft(deck.name);
      }}
      className={`group inline-flex items-baseline gap-1.5 text-left font-semibold ${size} ${ui.reach}`}
    >
      <span className="decoration-fg-3 decoration-dotted underline-offset-4 group-hover:underline">
        {deck.name}
      </span>
      {/* A touch screen has no hover, so it always shows the pencil. */}
      <span
        aria-hidden
        className="text-[0.75rem] text-fg-3 opacity-0 group-hover:opacity-100 pointer-coarse:opacity-100"
      >
        ✎
      </span>
    </button>
  );
  return heading ? <h1>{button}</h1> : button;
}

/** Copies that go back to the bulk list on Disassemble: basics only when the deck took them. */
function cardTotal(deck: Deck): number {
  const basics = deck.basicsTaken
    ? Object.values(deck.basics).reduce((n: number, q) => n + (q ?? 0), 0)
    : 0;
  return deck.cards.reduce((n, c) => n + c.qty, basics);
}

/**
 * Remove asks how: Delete keeps the bulk list as it is, Disassemble puts the
 * cards back first. A deck whose cards never left the list only deletes.
 */
function RemoveDeckDialog(props: { deck: Deck | undefined; onRemoved(): void; onCancel(): void }) {
  const { deck, onRemoved, onCancel } = props;
  const actions = useActions();
  const remove = (how: 'delete' | 'disassemble') => {
    if (!deck) return;
    if (how === 'delete') actions.deleteOnly(deck);
    else actions.disassemble(deck);
    onRemoved();
  };
  const cancel: Choice = { label: 'Cancel', tone: 'neutral', onSelect: onCancel };
  const choices: Choice[] = !deck
    ? []
    : deck.committed
      ? [
          {
            label: 'Delete',
            detail: 'Its cards do not go back to your bulk list',
            tone: 'stop',
            onSelect: () => remove('delete'),
          },
          {
            label: 'Disassemble',
            detail: `Put its ${cardTotal(deck)} cards back in your bulk list`,
            tone: 'stop-soft',
            onSelect: () => remove('disassemble'),
          },
          cancel,
        ]
      : [
          {
            label: 'Delete',
            detail: 'Your bulk list stays as it is',
            tone: 'stop',
            onSelect: () => remove('delete'),
          },
          cancel,
        ];
  return (
    <ChoiceDialog
      open={!!deck}
      title={deck ? `Remove "${deck.name}"?` : ''}
      message={
        deck?.committed
          ? 'Its cards left your bulk list when you accepted it.'
          : 'Its cards are still in your bulk list.'
      }
      choices={choices}
      focus={choices.length - 1}
      onCancel={onCancel}
    />
  );
}

function DeckTable({ onOpen }: { onOpen(id: string): void }) {
  const { decks, config, index } = useAppState();
  const nav = useNav();
  const [status, setStatus] = useStatus();
  const [colors, setColors] = useState<Color[]>([]);
  const [sizes, setSizes] = useState<number[]>([]);
  const [styles, setStyles] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<DeckSort>(undefined);
  const [removing, setRemoving] = useState<Deck>();
  // A click on the row that ends a rename only saves the name; it does not open the deck.
  const endingRename = useRef(false);
  // The phone layout: a list where a tap opens the deck, with sheets for the filters and sort.
  const phone = useMediaQuery(PHONE_QUERY);
  const [sheet, setSheet] = useState<'filters' | 'sort'>();
  const list = decks.decks;

  const info = useMemo(
    () =>
      new Map(
        list.map((d) => [
          d.id,
          {
            colors: index ? deckColors(d, index) : [d.color],
            style: archetypeInfo(config, d.archetype).label,
          },
        ]),
      ),
    [list, index, config],
  );
  const present = {
    colors: COLORS.filter((c) => list.some((d) => info.get(d.id)!.colors.includes(c))),
    sizes: [100, 60, 40, 20].filter((s) => list.some((d) => d.size === s)),
    styles: [...new Set(list.map((d) => info.get(d.id)!.style))].sort(),
  };
  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const out = list.filter((d) => {
      const i = info.get(d.id)!;
      if (q && !d.name.toLowerCase().includes(q)) return false;
      if (colors.length && !i.colors.some((c) => colors.includes(c))) return false;
      if (sizes.length && !sizes.includes(d.size)) return false;
      if (styles.length && !styles.includes(i.style)) return false;
      return true;
    });
    if (!sort) return out;
    const sign = sort.dir === 'asc' ? 1 : -1;
    const by: Record<DeckSortKey, (a: Deck, b: Deck) => number> = {
      name: (a, b) => a.name.localeCompare(b.name),
      size: (a, b) => a.size - b.size,
      archetype: (a, b) => info.get(a.id)!.style.localeCompare(info.get(b.id)!.style),
      saved: (a, b) => a.createdAt.localeCompare(b.createdAt),
    };
    return [...out].sort((a, b) => sign * by[sort.key](a, b) || a.name.localeCompare(b.name));
  }, [list, info, search, colors, sizes, styles, sort]);

  if (list.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center">
        <p className={ui.note}>No saved decks yet. Build one and accept it.</p>
        <button type="button" className={ui.primary} onClick={() => nav.go('build')}>
          Build a deck
        </button>
      </div>
    );
  }

  const filterCount = colors.length + sizes.length + styles.length;
  const filtered = filterCount > 0 || search.trim() !== '';
  const clearFilters = () => {
    setColors([]);
    setSizes([]);
    setStyles([]);
    setSearch('');
  };
  const packets = list.filter((d) => d.size === 20).length;
  const searchBox = (
    <input
      type="search"
      value={search}
      onChange={(e) => setSearch(e.target.value)}
      placeholder="Search deck names"
      aria-label="Search deck names"
      className={`${ui.field} ${phone ? 'min-w-0' : 'min-w-40'} flex-1`}
    />
  );
  const statusLine = (
    <p role="status" className={status ? 'text-[0.78125rem] text-fg-2' : 'sr-only'}>
      {status}
    </p>
  );
  const removeDialog = (
    <RemoveDeckDialog
      deck={removing}
      onRemoved={() => {
        const d = removing!;
        const next = rows[rows.indexOf(d) + 1] ?? rows[rows.indexOf(d) - 1];
        setRemoving(undefined);
        focusLater(next ? `open-${next.id}` : 'decks-title');
      }}
      onCancel={() => setRemoving(undefined)}
    />
  );

  if (phone) {
    const count = (match: (d: Deck) => boolean) => list.filter(match).length;
    const facets: DeckFacets = {
      colors: present.colors.map((c) => ({
        id: c,
        label: COLOR_LABELS[c],
        count: count((d) => info.get(d.id)!.colors.includes(c)),
      })),
      sizes: present.sizes.map((s) => ({
        id: s,
        label: s === 20 ? 'Packets' : `${s} cards`,
        count: count((d) => d.size === s),
      })),
      styles: present.styles.map((s) => ({
        id: s,
        label: s,
        count: count((d) => info.get(d.id)!.style === s),
      })),
    };
    return (
      <div className="flex h-full flex-col">
        <header className="flex flex-col gap-2.5 px-4 pt-3 pb-3">
          {/* The folder tab names the page. */}
          <h1 id="decks-title" tabIndex={-1} className="sr-only">
            Decks
          </h1>
          <span className="text-[0.8125rem] text-fg-1">
            {list.length} saved · {packets} {packets === 1 ? 'packet' : 'packets'}
          </span>
          <div className="flex items-center gap-2">
            {searchBox}
            <IconButton
              label={filterCount > 0 ? `Filters, ${filterCount} on` : 'Filters'}
              badge={filterCount}
              onClick={() => setSheet('filters')}
            >
              <FilterIcon size={22} />
            </IconButton>
            <IconButton label="Sort" badge={sort !== undefined} onClick={() => setSheet('sort')}>
              <SortIcon size={22} />
            </IconButton>
          </div>
        </header>
        <ul
          aria-label="Saved decks"
          className="min-h-0 flex-1 overflow-y-auto border-t border-line"
        >
          {rows.map((d) => {
            const i = info.get(d.id)!;
            return (
              <li key={d.id} className="border-b-1 border-surface-2">
                {/* The whole row opens the deck, whose bar has Export, Remove, and the rest. */}
                <button
                  id={`open-${d.id}`}
                  type="button"
                  onClick={() => onOpen(d.id)}
                  className="flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left active:bg-surface-2"
                >
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="flex shrink-0 gap-0.5">
                        {i.colors.map((c) => (
                          <Pip key={c} symbol={c} size={16} label={COLOR_LABELS[c]} />
                        ))}
                      </span>
                      <span className="truncate text-[0.875rem] font-semibold">{d.name}</span>
                    </span>
                    <span className="flex min-w-0 items-center gap-2 text-[0.75rem] text-fg-1">
                      <span className="truncate">
                        {d.size} cards · {i.style} · {savedLabel(d.createdAt)}
                      </span>
                      {!d.committed && (
                        <span className={`${ui.badge} shrink-0`}>Cards in bulk list</span>
                      )}
                    </span>
                  </span>
                  <span aria-hidden className="text-[1.25rem] leading-none text-fg-3">
                    ›
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        {rows.length === 0 && (
          <div className="flex flex-col items-center gap-2 p-8 text-center">
            <p className={ui.note}>No decks match these filters.</p>
            <button type="button" className={ui.link} onClick={clearFilters}>
              Clear filters
            </button>
          </div>
        )}
        <div className="px-4">{statusLine}</div>
        <DeckFilterSheet
          open={sheet === 'filters'}
          onClose={() => setSheet(undefined)}
          facets={facets}
          colors={colors}
          setColors={setColors}
          sizes={sizes}
          setSizes={setSizes}
          styles={styles}
          setStyles={setStyles}
          filtered={filtered}
          onClear={clearFilters}
          shown={rows.length}
        />
        <DeckSortSheet
          open={sheet === 'sort'}
          onClose={() => setSheet(undefined)}
          sort={sort}
          onSort={(key) => setSort(nextDeckSort(sort, key))}
        />
        {removeDialog}
      </div>
    );
  }
  const header = (key: DeckSortKey, label: string, className: string) => {
    const dir = sort?.key === key ? sort.dir : undefined;
    return (
      <th
        aria-sort={dir === 'asc' ? 'ascending' : dir === 'desc' ? 'descending' : 'none'}
        className={`border-b border-line font-normal ${className}`}
      >
        <button
          type="button"
          className={`flex items-center gap-1 py-[9px] tracking-[0.04em] uppercase hover:text-ink ${dir ? 'text-ink' : ''}`}
          onClick={() => setSort(nextDeckSort(sort, key))}
        >
          {label}
          <span aria-hidden className="w-2 text-[0.5625rem]">
            {dir === 'asc' ? '▲' : dir === 'desc' ? '▼' : ''}
          </span>
        </button>
      </th>
    );
  };

  return (
    <div className="flex h-full flex-col gap-4 overflow-y-auto px-8 py-[22px]">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h1 id="decks-title" tabIndex={-1} className="text-[1.25rem] font-semibold">
          Decks
        </h1>
        <span className="text-[0.8125rem] text-fg-1">
          {list.length} saved · {packets} {packets === 1 ? 'packet' : 'packets'}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Colors" className="flex items-center gap-1">
          {present.colors.map((c) => {
            const on = colors.includes(c);
            return (
              <button
                key={c}
                type="button"
                aria-pressed={on}
                aria-label={COLOR_LABELS[c]}
                onClick={() => setColors(toggle(colors, c))}
                className={`rounded-md border p-1.5 ${on ? 'border-ink bg-surface' : 'border-transparent hover:bg-surface-2'}`}
              >
                <Pip symbol={c} />
              </button>
            );
          })}
        </div>
        <span aria-hidden className="mx-1 h-5 w-px bg-line" />
        <div role="group" aria-label="Size" className="flex items-center gap-1">
          {present.sizes.map((s) => {
            const on = sizes.includes(s);
            return (
              <button
                key={s}
                type="button"
                aria-pressed={on}
                onClick={() => setSizes(toggle(sizes, s))}
                className={`rounded-md border px-2.5 py-1.5 text-[0.78125rem] ${on ? 'border-ink bg-ink text-on-ink' : 'border-line-strong bg-surface text-fg-1 hover:bg-surface-2'}`}
              >
                {s === 20 ? '20 packets' : `${s} cards`}
              </button>
            );
          })}
        </div>
        <Dropdown
          label={
            styles.length
              ? `Archetype: ${styles.length <= 2 ? styles.join(', ') : `${styles.length} selected`}`
              : 'Archetype ▾'
          }
          buttonClassName={`rounded-md border px-2.5 py-1.5 text-[0.78125rem] ${styles.length ? 'border-ink bg-ink text-on-ink' : 'border-line-strong bg-surface text-fg-1 hover:bg-surface-2'}`}
        >
          {() =>
            present.styles.map((s) => (
              <MenuItem key={s} onSelect={() => setStyles(toggle(styles, s))}>
                {styles.includes(s) ? '✓ ' : ''}
                {s}
              </MenuItem>
            ))
          }
        </Dropdown>
        {searchBox}
        {filtered && (
          <button
            type="button"
            className={`${ui.quiet} px-1 text-[0.78125rem] underline`}
            onClick={clearFilters}
          >
            Clear filters
          </button>
        )}
      </div>

      <div className={`${ui.box} overflow-x-auto`}>
        <table className="w-full min-w-[760px] border-collapse text-[0.8125rem]">
          <thead>
            <tr className={`text-left ${ui.sectionLabel}`}>
              <th className="w-[60px] border-b border-line py-[9px] pl-[18px] font-normal">
                <span className="sr-only">Colors</span>
              </th>
              {header('name', 'Name', 'pr-3')}
              {header('size', 'Size', 'w-[72px] pr-3')}
              {header('archetype', 'Archetype', 'pr-3')}
              {header('saved', 'Saved', 'w-[110px] pr-3')}
              <th className="w-[220px] border-b border-line pr-[18px] font-normal">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((d) => (
              <tr
                key={d.id}
                onMouseDown={(e) => {
                  const active = document.activeElement;
                  endingRename.current =
                    active instanceof HTMLInputElement && e.currentTarget.contains(active);
                }}
                onClick={() => {
                  if (endingRename.current) endingRename.current = false;
                  else onOpen(d.id);
                }}
                className="h-12 cursor-pointer border-b-1 border-surface-2 last:border-b-0 hover:bg-surface-2"
              >
                <td className="pl-[18px]">
                  <button
                    id={`open-${d.id}`}
                    type="button"
                    aria-label={`Open ${d.name}`}
                    className="flex gap-0.5 rounded"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpen(d.id);
                    }}
                  >
                    {info.get(d.id)!.colors.map((c) => (
                      <Pip key={c} symbol={c} size={18} />
                    ))}
                  </button>
                </td>
                <td className="pr-3">
                  <span className="flex flex-wrap items-center gap-x-2">
                    <DeckName deck={d} />
                    {!d.committed && (
                      <span className={ui.badge} title="Its cards are still in your bulk list">
                        Cards in bulk list
                      </span>
                    )}
                  </span>
                </td>
                <td className="pr-3 font-mono text-[0.75rem] text-fg-1">{d.size}</td>
                <td className="pr-3 text-fg-1">{info.get(d.id)!.style}</td>
                <td className="pr-3 text-[0.78125rem] text-fg-2">{savedLabel(d.createdAt)}</td>
                <td className="pr-[18px]" onClick={(e) => e.stopPropagation()}>
                  <span className="flex items-center justify-end gap-2">
                    <ExportButton deck={d} onStatus={setStatus} />
                    <button type="button" className={ui.stop} onClick={() => setRemoving(d)}>
                      Remove
                    </button>
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && (
          <p className={`${ui.note} p-6 text-center`}>No decks match these filters.</p>
        )}
      </div>
      {statusLine}

      {removeDialog}
    </div>
  );
}

function SavedDeck({ deck, onBack, onPair }: { deck: Deck; onBack(): void; onPair(): void }) {
  const { decks, index } = useAppState();
  const actions = useActions();
  const [status, setStatus] = useStatus();
  const [confirm, setConfirm] = useState<'remove' | 'accept'>();
  if (!index) return null;
  const otherPackets = decks.decks.filter(
    (d) => d.size === 20 && d.id !== deck.id && d.color !== deck.color,
  );

  return (
    <>
      <DeckLayout
        deck={deck}
        lead={<BackButton label="Decks" onClick={onBack} />}
        title={<DeckName deck={deck} heading />}
        meta={`${deck.size} cards · ${landCount(deck, index)} lands · saved ${savedLabel(deck.createdAt).toLowerCase()}${deck.committed ? '' : ' · cards in bulk list'}`}
        status={status}
        actions={
          <>
            {!deck.committed && (
              <button type="button" className={ui.go} onClick={() => setConfirm('accept')}>
                Accept
              </button>
            )}
            {deck.size === 20 && (
              // Without a packet to pair, it looks disabled but a tap or click still says why,
              // which a hover title cannot do on a touch screen.
              <button
                type="button"
                className={`${ui.secondary} aria-disabled:cursor-default aria-disabled:opacity-50 aria-disabled:hover:bg-surface`}
                aria-disabled={otherPackets.length === 0 || undefined}
                title={otherPackets.length === 0 ? NO_PAIR : undefined}
                onClick={otherPackets.length === 0 ? () => setStatus(NO_PAIR) : onPair}
              >
                Pair with…
              </button>
            )}
            <ExportButton deck={deck} onStatus={setStatus} />
            <button type="button" className={ui.stop} onClick={() => setConfirm('remove')}>
              Remove
            </button>
          </>
        }
      />
      <RemoveDeckDialog
        deck={confirm === 'remove' ? deck : undefined}
        onRemoved={() => {
          setConfirm(undefined);
          onBack();
        }}
        onCancel={() => setConfirm(undefined)}
      />
      <ChoiceDialog
        open={confirm === 'accept'}
        title="Accept this deck?"
        message="Its cards are still in your bulk list. Accepting removes them."
        choices={[
          {
            label: 'Confirm',
            detail: 'Remove cards from bulk list',
            tone: 'go',
            onSelect: () => {
              setConfirm(undefined);
              const problem = actions.removeFromPool(deck);
              if (!problem) hapticSuccess();
              setStatus(problem ?? 'Accepted. Its cards left your bulk list.');
            },
          },
          { label: 'Decline', tone: 'stop', onSelect: () => setConfirm(undefined) },
        ]}
        onCancel={() => setConfirm(undefined)}
      />
    </>
  );
}

/** A what-if view: this packet plus another, with a Merge that makes it real. */
function PairPackets(props: { packet: Deck; onBack(): void; onMerged(id: string): void }) {
  const { packet, onBack, onMerged } = props;
  const { decks, index, config, settings, detail } = useAppState();
  const actions = useActions();
  const others = useMemo(
    () =>
      decks.decks.filter((d) => d.size === 20 && d.id !== packet.id && d.color !== packet.color),
    [decks.decks, packet],
  );
  const [otherId, setOtherId] = useState(others[0]?.id ?? '');
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string>();
  const other = others.find((d) => d.id === otherId);
  // One merged deck per pair, so the card detail reads its supply once.
  const pair = useMemo(
    () => (other && index ? pairPackets(packet, other, index, config) : undefined),
    [packet, other, index, config],
  );
  // A phone keeps Back and Merge in a bar at the bottom, as the deck view does.
  const phone = useMediaQuery(PHONE_QUERY);
  // Any action in the header or the bar closes the card detail.
  const dismissOnAction = (e: MouseEvent) => {
    if ((e.target as Element).closest('button')) detail.dismiss();
  };
  const back = <BackButton label={packet.name} onClick={onBack} />;
  const merge = (
    <button
      type="button"
      className={`${ui.primary} ${phone ? 'flex-1' : 'ml-auto'}`}
      disabled={!pair?.ok}
      onClick={() => setConfirm(true)}
    >
      Merge into one deck
    </button>
  );

  return (
    <div className="flex h-full flex-col">
      <header
        onClickCapture={dismissOnAction}
        className={`flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line bg-surface ${phone ? 'px-4 py-3' : 'px-6 py-3.5'}`}
      >
        {!phone && back}
        <h1 className="text-[1.0625rem] font-semibold">Pair packets</h1>
        <label
          className={`flex items-center gap-2 text-[0.8125rem] text-fg-1 ${phone ? 'w-full' : ''}`}
        >
          with
          <select
            value={otherId}
            onChange={(e) => {
              detail.dismiss();
              setOtherId(e.target.value);
            }}
            className={`${ui.field} ${phone ? 'min-w-0 flex-1' : 'min-w-56'}`}
          >
            {others.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({COLOR_LABELS[p.color]})
              </option>
            ))}
          </select>
        </label>
        {!phone && merge}
      </header>
      <div className="relative min-h-0 flex-1">
        <div className={`h-full overflow-y-auto ${phone ? 'px-4 py-4' : 'px-7 py-5'}`}>
          <p className="mb-4 max-w-2xl text-[0.8125rem] leading-[1.5] text-fg-1">
            This is a preview of the two packets played together as a 40-card deck. Nothing changes
            until you merge them. Merging replaces both packets with one deck.
          </p>
          {error && <p className={`${ui.error} mb-4`}>{error}</p>}
          {pair && !pair.ok && <p className={ui.error}>{pair.error}</p>}
          {pair?.ok && index && (
            <>
              <p className="mb-3 flex flex-wrap items-center gap-2 text-[0.8125rem]">
                <span className="flex gap-1">
                  {deckColors(pair.deck, index).map((c) => (
                    <Pip key={c} symbol={c} size={18} label={COLOR_LABELS[c]} />
                  ))}
                </span>
                <span className="font-semibold">{pair.deck.name}</span>
                <span className="text-fg-1">· 40 cards</span>
              </p>
              <DeckList
                deck={pair.deck}
                index={index}
                config={config}
                showArt={settings.settings.showArt}
                onOpenCard={detail.open}
              />
            </>
          )}
        </div>
        <DeckCardPanel deck={pair?.ok ? pair.deck : undefined} />
      </div>
      {phone && (
        <footer
          onClickCapture={dismissOnAction}
          className="flex shrink-0 items-center gap-2 border-t border-line-strong bg-surface px-3 py-2"
        >
          {back}
          {merge}
        </footer>
      )}
      <ConfirmDialog
        open={confirm}
        title="Merge these packets?"
        message={`"${packet.name}" and "${other?.name ?? ''}" are deleted and replaced by one 40-card deck. Cards still in your bulk list are removed from it.`}
        confirmLabel="Merge"
        focus="confirm"
        onConfirm={() => {
          setConfirm(false);
          if (!other) return;
          const r = actions.merge(packet, other);
          if ('error' in r) setError(r.error);
          else onMerged(r.deck.id);
        }}
        onCancel={() => setConfirm(false)}
      />
    </div>
  );
}
