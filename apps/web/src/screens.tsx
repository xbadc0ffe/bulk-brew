import { useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { removeFromPool, type PrintingHint } from '@bulk-brew/core';
import {
  CardDetail,
  CardImage,
  COLOR_KEYS,
  ConfirmDialog,
  DISPLAY_TAGS,
  Dropdown,
  EMPTY_FILTERS,
  filterCount,
  IMPORT_FORMAT_LABELS,
  majorTags,
  ManaCost,
  MenuCheck,
  MV_OPS,
  nextSort,
  PHONE_QUERY,
  Pip,
  poolFacets,
  poolRows,
  poolSummary,
  Sheet,
  typeParts,
  ui,
  useImport,
  useMediaQuery,
  useWindowedRows,
  type ColorKey,
  type Facet,
  type MvOp,
  type OpenLine,
  type PoolFilters,
  type SortKey,
} from '@bulk-brew/ui';
import { useAppState } from './app-context.ts';
import { FilterIcon, SortIcon } from './icons.tsx';
import { hapticSuccess } from './native.ts';
import { useNav, type OpenedFile } from './nav.ts';
import { ColorTiles, FilterSheet, IconButton, SortSheet } from './screens/PoolPhone.tsx';
import { AnalysisPanel } from './screens/AnalysisPanel.tsx';

const fmt = (n: number) => n.toLocaleString('en-US');
const plural = (n: number, word: string) => `${fmt(n)} ${word}${n === 1 ? '' : 's'}`;
const copies = (n: number) => `${fmt(n)} ${n === 1 ? 'copy' : 'copies'}`;

/** Shown in place of a screen while the card data loads or after it failed. */
export function PackGate({ children }: { children: ReactNode }) {
  const { pack } = useAppState();
  if (pack.status === 'error') {
    return (
      <div className="p-8">
        <div className={`${ui.error} flex flex-wrap items-center gap-3`}>
          <span>Card data failed to load: {pack.error}</span>
          <button type="button" className={ui.small} onClick={() => window.location.reload()}>
            Try again
          </button>
        </div>
      </div>
    );
  }
  if (pack.status !== 'ready') return <p className={`${ui.note} p-8`}>Loading card data</p>;
  return <>{children}</>;
}

/** The large back button on subpages. */
export function BackButton({ label, onClick }: { label: string; onClick(): void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-3.5 py-2 text-[0.875rem] font-semibold text-ink hover:bg-surface-2 pointer-coarse:min-h-11"
    >
      <span aria-hidden className="text-[1rem] leading-none">
        ‹
      </span>
      {label}
    </button>
  );
}

// ---------------------------------------------------------------- Import

export function ImportScreen() {
  const { index, pool, pack, settings } = useAppState();
  const nav = useNav();
  const imp = useImport(index, pool.actions.add, {
    includeUnsets: settings.settings.includeUnsets,
  });
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const preview = imp.preview;

  // A card list opened in the iOS app from another app joins the box like a chosen file.
  const { addFiles } = imp;
  const { takeOpened } = nav;
  const { opened } = nav;
  const taken = useRef(new WeakSet<OpenedFile>());
  useEffect(() => {
    const lists = opened.filter((o) => o.kind === 'list' && !taken.current.has(o));
    if (lists.length === 0) return;
    for (const o of lists) taken.current.add(o);
    takeOpened(lists);
    void addFiles(lists.map((o) => o.file));
  }, [opened, takeOpened, addFiles]);

  const importButton = (full = false) => (
    <button
      type="button"
      // Marked important: which of two text sizes wins otherwise depends on CSS order.
      className={`${ui.primary} px-6 py-2.5 text-[0.875rem]! ${full ? 'w-full' : ''}`}
      disabled={!imp.canImport}
      onClick={() => {
        if (imp.commit() > 0) hapticSuccess();
      }}
    >
      {preview && preview.cards > 0 ? `Import ${plural(preview.cards, 'card')}` : 'Import'}
    </button>
  );

  // Only file drags are caught; dragging text inside the box keeps its usual behavior.
  const hasFiles = (e: DragEvent) => e.dataTransfer.types.includes('Files');
  const onDrop = (e: DragEvent) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    setDragging(false);
    void imp.addFiles(Array.from(e.dataTransfer.files));
  };

  // A phone keeps Import in a bar at the bottom, as the deck view keeps its actions; the
  // header has no room for it beside the title.
  return (
    <div className="flex h-full flex-col">
      <header className="flex shrink-0 items-center gap-4 border-b border-line px-6 py-3 max-md:gap-3 max-md:px-4 max-md:py-2.5">
        <BackButton label="Bulk List" onClick={() => nav.go('pool')} />
        <h1 className="text-[1.25rem] font-semibold">Import</h1>
        <span className="ml-auto max-md:hidden lg:hidden">{importButton()}</span>
      </header>
      <div className="grid min-h-0 flex-1 overflow-y-auto max-md:block lg:grid-cols-2 lg:overflow-hidden">
        <section className="flex min-h-[520px] flex-col gap-3.5 border-line px-8 py-6 max-md:min-h-0 max-md:px-4 max-md:py-4 lg:min-h-0 lg:border-r">
          <p className="text-[0.8125rem] leading-[1.5] text-fg-1">
            Paste a decklist or collection export, or drop text files into the box. Accepted lines:{' '}
            <code className={ui.code}>4 Lightning Bolt</code>{' '}
            <code className={ui.code}>4x Lightning Bolt</code>{' '}
            <code className={ui.code}>4 Lightning Bolt (M10) 146</code>. CSV exports from ManaBox,
            Moxfield, and Deckbox work too. Each file goes below what is already there.
          </p>
          <div
            className="relative flex min-h-48 flex-1"
            onDragOver={(e) => {
              if (!hasFiles(e)) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = 'copy';
              setDragging(true);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragging(false);
            }}
            onDrop={onDrop}
          >
            <textarea
              value={imp.text}
              onChange={(e) => imp.setText(e.target.value)}
              aria-label="Card list"
              aria-describedby={imp.text ? undefined : 'import-hint'}
              spellCheck={false}
              className="w-full flex-1 resize-none rounded-lg border border-line-strong bg-surface px-3.5 py-3 font-mono text-[0.78125rem] leading-[1.7]"
            />
            {!imp.text && (
              // Stands in for a placeholder, since a placeholder cannot hold the file link.
              <div
                id="import-hint"
                className="pointer-events-none absolute inset-0 border border-transparent px-3.5 py-3 font-mono text-[0.78125rem] leading-[1.7] whitespace-pre-wrap text-fg-3"
              >
                {
                  '4 Lightning Bolt (M10) 146\n2 Llanowar Elves\n10 Forest\n-\nDrop .txt or .csv files here, or '
                }
                <button
                  type="button"
                  className={`pointer-events-auto text-fg-1 underline underline-offset-2 hover:text-ink ${ui.reach}`}
                  onClick={() => fileInput.current?.click()}
                >
                  choose files
                </button>
              </div>
            )}
            {dragging && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-lg border-2 border-dashed border-ink bg-surface/85 text-[0.875rem] font-semibold text-ink">
                Drop to add the files to the list
              </div>
            )}
            <input
              ref={fileInput}
              type="file"
              accept=".txt,.csv,.tsv,.dec,text/plain,text/csv"
              multiple
              className="sr-only"
              tabIndex={-1}
              onChange={(e) => {
                void imp.addFiles(Array.from(e.target.files ?? []));
                e.target.value = '';
              }}
            />
          </div>
          <p className="text-[0.78125rem] text-fg-1">
            {plural(imp.parsed.lines.length, 'line')} · {plural(imp.totalCards, 'card')} ·{' '}
            {fmt(imp.parsed.skipped.length)} unreadable
            {imp.text && imp.format !== 'decklist' && ` · ${IMPORT_FORMAT_LABELS[imp.format]}`}
          </p>
        </section>

        <section
          aria-label="Live check"
          className="flex flex-col gap-4 px-8 py-6 max-md:px-4 max-md:pt-2 max-md:pb-4 lg:overflow-y-auto"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p role="status" className="text-[0.8125rem] text-fg-1">
              {imp.done
                ? `Added ${plural(imp.done.cards, 'card')} to your bulk list.${
                    imp.done.left > 0
                      ? ` ${plural(imp.done.left, 'line')} did not match and ${imp.done.left === 1 ? 'is' : 'are'} still in the box.`
                      : ''
                  }`
                : ''}
            </p>
            <span className="ml-auto hidden lg:inline-flex">{importButton()}</span>
          </div>

          {pack.status === 'loading' && (
            <p className={ui.note}>
              Card data is still loading. The check starts once it is ready.
            </p>
          )}
          {!preview && pack.status === 'ready' && !imp.done && (
            <p className={ui.note}>
              Paste or type a list. Every line is checked as you go, and Import adds the cards that
              matched.
            </p>
          )}
          {imp.done && !preview && (
            <p>
              <button
                type="button"
                className={`${ui.link} pointer-coarse:min-h-11`}
                onClick={() => nav.go('pool')}
              >
                Back to the bulk list
              </button>
            </p>
          )}

          {preview && (
            <>
              <div className="flex flex-wrap gap-x-10 gap-y-3">
                <Stat value={preview.cards} caption="cards matched" />
                <Stat value={preview.distinct} caption="unique cards" muted />
                <Stat value={preview.unresolved.length} caption="lines not matched" muted />
              </div>
              <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.78125rem] text-fg-1">
                {COLOR_KEYS.filter((c) => preview.byColor[c.id] > 0).map((c) => (
                  <li key={c.id} className="flex items-center gap-1.5">
                    {c.id === 'M' ? <span>Multicolor</span> : <Pip symbol={c.id} label={c.label} />}
                    <span className="tabular-nums">{fmt(preview.byColor[c.id])}</span>
                  </li>
                ))}
              </ul>
              {preview.unresolved.length > 0 ? (
                <>
                  <div className="flex items-center justify-between">
                    <h2 className={ui.sectionLabel}>Not matched</h2>
                    <button
                      type="button"
                      className={`${ui.quiet} text-[0.78125rem] underline pointer-coarse:min-h-11`}
                      onClick={imp.skipAll}
                    >
                      Skip all
                    </button>
                  </div>
                  <ul className={`${ui.box} flex flex-col`}>
                    {preview.unresolved.slice(0, 50).map((u, i) => {
                      const next = preview.unresolved[i + 1] ?? preview.unresolved[i - 1];
                      const then = (fn: () => void) => () => {
                        fn();
                        setTimeout(() => {
                          if (next)
                            document.getElementById(`unresolved-${next.line.line}`)?.focus();
                        }, 0);
                      };
                      return (
                        <UnresolvedRow
                          key={`${u.line.line}:${u.line.raw}`}
                          line={u}
                          suggestions={imp.suggestionsFor(u.name)}
                          onEdit={(name) => imp.editLine(u.key, name)}
                          onSuggestion={(name) => then(() => imp.acceptSuggestion(u.key, name))()}
                          onSkip={then(() => imp.skip(u.key))}
                        />
                      );
                    })}
                  </ul>
                  {preview.unresolved.length > 50 && (
                    <p className={ui.note}>
                      Showing the first 50 of {fmt(preview.unresolved.length)} lines that did not
                      match.
                    </p>
                  )}
                </>
              ) : (
                <p className={ui.note}>
                  {preview.skipped > 0
                    ? `Skipped ${plural(preview.skipped, 'line')}. Everything else matched.`
                    : 'Every line matched a card.'}
                </p>
              )}
            </>
          )}
        </section>
      </div>
      <footer className="flex shrink-0 border-t border-line-strong bg-surface px-3 py-2 md:hidden">
        {importButton(true)}
      </footer>
    </div>
  );
}

function Stat({ value, caption, muted }: { value: number; caption: string; muted?: boolean }) {
  return (
    <div className="flex flex-col">
      <span
        className={`text-[1.75rem] leading-tight font-semibold tracking-[-0.02em] tabular-nums ${muted ? 'text-fg-1' : ''}`}
      >
        {fmt(value)}
      </span>
      <span className="text-[0.75rem] text-fg-2">{caption}</span>
    </div>
  );
}

function UnresolvedRow(props: {
  line: OpenLine;
  suggestions: string[];
  onEdit(name: string): void;
  onSuggestion(name: string): void;
  onSkip(): void;
}) {
  const { line, suggestions, onEdit, onSuggestion, onSkip } = props;
  const suggestion = suggestions[0];
  const phone = useMediaQuery(PHONE_QUERY);
  const submit = (value: string) => {
    const name = value.trim();
    if (name && name !== line.name) onEdit(name);
  };
  const qty = (
    <span className="pt-1.5 font-mono text-[0.75rem] text-fg-1 tabular-nums pointer-coarse:pt-3">
      {line.line.qty}
    </span>
  );
  const input = (
    <input
      id={`unresolved-${line.line.line}`}
      defaultValue={line.name}
      aria-label={`Card name, line ${line.line.line}`}
      onBlur={(e) => {
        // Moving to this row's own buttons should not re-check under the pointer.
        const row = e.currentTarget.closest('li');
        if (row && e.relatedTarget instanceof Node && row.contains(e.relatedTarget)) return;
        submit(e.currentTarget.value);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') submit(e.currentTarget.value);
      }}
      className="w-full min-w-0 rounded-[5px] border border-line-strong bg-surface px-[9px] py-[5px] text-[0.8125rem] pointer-coarse:min-h-11"
    />
  );
  const skip = (className: string) => (
    <button type="button" className={className} onClick={onSkip}>
      Skip
    </button>
  );

  // A phone gives the name the whole width, with Skip beside it, and the suggestions
  // as buttons under it.
  if (phone)
    return (
      <li className="grid grid-cols-[24px_1fr_auto] items-start gap-x-2.5 gap-y-2 border-b-1 border-surface-2 px-3 py-3 last:border-b-0">
        {qty}
        {input}
        {skip(`${ui.quiet} px-1.5 text-[0.8125rem] pointer-coarse:min-h-11`)}
        <div className="col-start-2 col-end-4 flex flex-col gap-1.5">
          {suggestion ? (
            <>
              <span className="text-[0.75rem] text-fg-1">Did you mean</span>
              <span className="flex flex-wrap gap-2">
                {suggestions.map((s) => (
                  <button
                    key={s}
                    type="button"
                    className={`${ui.small} text-[0.8125rem]`}
                    onClick={() => onSuggestion(s)}
                  >
                    {s}
                  </button>
                ))}
              </span>
            </>
          ) : (
            <span className="text-[0.75rem] text-fg-1">
              No close match. Edit the name and press Enter.
            </span>
          )}
        </div>
      </li>
    );

  return (
    <li className="grid grid-cols-[34px_1fr_auto] items-start gap-3 border-b-1 border-surface-2 px-3.5 py-2.5 last:border-b-0">
      {qty}
      <div className="flex min-w-0 flex-col gap-1">
        {input}
        <span className="text-[0.75rem] text-fg-1">
          {suggestion ? (
            <>
              Did you mean{' '}
              {suggestions.map((s, i) => (
                <span key={s}>
                  {i > 0 && (i === suggestions.length - 1 ? ' or ' : ', ')}
                  <button type="button" className={ui.link} onClick={() => onSuggestion(s)}>
                    {s}
                  </button>
                </span>
              ))}
              ?
            </>
          ) : (
            'No close match. Edit the name and press Enter.'
          )}
        </span>
      </div>
      <div className="flex items-center gap-3 pt-0.5">
        {suggestion && (
          <button type="button" className={ui.small} onClick={() => onSuggestion(suggestion)}>
            Use suggestion
          </button>
        )}
        {skip(`${ui.quiet} text-[0.78125rem] pointer-coarse:min-h-11`)}
      </div>
    </li>
  );
}

// ---------------------------------------------------------------- Bulk List

const chipBase = 'inline-flex items-center rounded-md border text-[0.78125rem]';
const chipOff = 'border-line-strong bg-surface text-fg-1 hover:bg-surface-2';
const chipOn = 'border-ink bg-ink text-on-ink';

/** A multi-select filter menu, optionally with a search box for long lists. */
function FilterChip<T extends string | number>(props: {
  name: string;
  options: Facet<T>[];
  selected: T[];
  onToggle(id: T): void;
  onClear(): void;
  searchable?: boolean;
}) {
  const { name, options, selected, onToggle, onClear, searchable } = props;
  const [q, setQ] = useState('');
  const chosen = options.filter((o) => selected.includes(o.id)).map((o) => o.label);
  const applied = selected.length > 0;
  const value = chosen.length <= 2 ? chosen.join(', ') : `${chosen.length} selected`;
  const query = q.trim().toLowerCase();
  const shown = query ? options.filter((o) => o.label.toLowerCase().includes(query)) : options;
  // One Dropdown in the same place either way, so the menu stays open as values change.
  return (
    <span className={`${chipBase} ${applied ? chipOn : chipOff}`}>
      <Dropdown
        label={applied ? `${name}: ${value}` : `${name} ▾`}
        buttonClassName={`max-w-56 truncate py-1.5 ${applied ? 'pr-1 pl-2.5' : 'px-2.5'}`}
      >
        {() => (
          <>
            {searchable && (
              <input
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={`Find a ${name.toLowerCase()}`}
                aria-label={`Find a ${name.toLowerCase()}`}
                className={`${ui.field} m-1 py-1`}
              />
            )}
            {shown.length === 0 && <p className={`${ui.note} px-2.5 py-1.5`}>Nothing matches.</p>}
            {shown.map((o) => (
              <MenuCheck
                key={String(o.id)}
                checked={selected.includes(o.id)}
                onToggle={() => onToggle(o.id)}
              >
                <span className="flex w-full justify-between gap-4">
                  <span>{o.label}</span>
                  <span className="text-fg-2 tabular-nums">{o.count}</span>
                </span>
              </MenuCheck>
            ))}
          </>
        )}
      </Dropdown>
      {applied && (
        <button
          type="button"
          aria-label={`Clear ${name.toLowerCase()} filter`}
          className="py-1.5 pr-2.5 pl-1"
          onClick={onClear}
        >
          ✕
        </button>
      )}
    </span>
  );
}

/** Mana value: a comparison and a value, linked. */
function ManaValueFilter(props: {
  values: number[];
  op: MvOp;
  value: number;
  onChange(op: MvOp, value: number): void;
}) {
  const { values, op, value, onChange } = props;
  const on = op !== 'any';
  const select = `appearance-none rounded bg-transparent px-1 py-1.5 text-[0.78125rem] ${on ? 'text-on-ink' : 'text-fg-1'}`;
  return (
    <span
      role="group"
      aria-label="Mana value"
      className={`${chipBase} gap-0.5 pr-1 pl-2.5 ${on ? chipOn : chipOff}`}
    >
      <span>Mana value</span>
      <select
        aria-label="Compare mana value"
        value={op}
        onChange={(e) => onChange(e.target.value as MvOp, value)}
        className={select}
      >
        {MV_OPS.map((o) => (
          <option key={o.id} value={o.id} className="bg-surface text-ink">
            {o.label}
          </option>
        ))}
      </select>
      <select
        aria-label="Mana value to compare with"
        value={value}
        hidden={!on}
        onChange={(e) => onChange(op, Number(e.target.value))}
        className={`${select} disabled:opacity-50`}
      >
        {(values.includes(value) ? values : [...values, value].sort((a, b) => a - b)).map((v) => (
          <option key={v} value={v} className="bg-surface text-ink">
            {v}
          </option>
        ))}
      </select>
    </span>
  );
}

function toggle<T>(list: T[], id: T): T[] {
  return list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
}

const COLUMNS: { key: SortKey; label: string; width?: number; pad: string; wideOnly?: boolean }[] =
  [
    { key: 'qty', label: 'Qty', width: 68, pad: 'pr-3 pl-6' },
    { key: 'name', label: 'Name', pad: 'pr-3' },
    { key: 'cost', label: 'Cost', width: 116, pad: 'pr-3' },
    { key: 'type', label: 'Type', width: 156, pad: 'pr-3' },
    { key: 'subtype', label: 'Subtype', width: 156, pad: 'pr-3', wideOnly: true },
    { key: 'tags', label: 'Tags', pad: 'pr-6', wideOnly: true },
  ];

export function PoolScreen() {
  return (
    <PackGate>
      <BulkList />
    </PackGate>
  );
}

/** Scroll the list just far enough to show the row at `index`. */
function revealRow(
  box: HTMLElement | null,
  body: HTMLElement | null,
  index: number,
  rowHeight: number,
) {
  if (!box || !body) return;
  const head = body.offsetTop;
  // Rows are sized in rem, so measure one; the text size changes their height.
  const height = body.querySelector<HTMLElement>('[data-row]')?.offsetHeight || rowHeight;
  const top = head + index * height;
  if (top - head < box.scrollTop) box.scrollTop = top - head;
  else if (top + height > box.scrollTop + box.clientHeight)
    box.scrollTop = top + height - box.clientHeight;
}

function BulkList() {
  const { index, pool, settings, detail, config, decks, appearance } = useAppState();
  const nav = useNav();
  const {
    poolFilters: filters,
    setPoolFilters: setFilters,
    poolSort: sort,
    setPoolSort: setSort,
    analyze,
    setAnalyze,
  } = nav;
  const showArt = settings.settings.showArt;
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [confirm, setConfirm] = useState<'remove'>();
  const searchRef = useRef<HTMLInputElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const tbodyRef = useRef<HTMLTableSectionElement>(null);
  const detailRef = useRef<HTMLElement>(null);
  const wide = useMediaQuery('(min-width: 1024px)');
  // The phone layout: a short header, sheets for the filters, a card, and Analyze.
  const phone = useMediaQuery('(max-width: 767.98px)');
  // Too narrow for columns: each card takes two lines. Larger text needs the room sooner.
  const twoLine = useMediaQuery(
    `(max-width: ${Math.round(6.4 * appearance.appearance.textSize) - 0.02}px)`,
  );
  const [sheet, setSheet] = useState<'filters' | 'sort'>();
  // A narrow window with larger text leaves the name no room beside Type; the card detail shows it.
  const showType = wide || appearance.appearance.textSize <= 100;

  const rows = useMemo(
    () =>
      index
        ? poolRows(pool.pool, index, { ...filters, sort, config, displayTags: DISPLAY_TAGS })
        : [],
    [index, pool.pool, filters, sort, config],
  );
  const summary = useMemo(
    () => (index ? poolSummary(pool.pool, index) : undefined),
    [index, pool.pool],
  );
  const facets = useMemo(
    () => (index ? poolFacets(pool.pool, index, config, DISPLAY_TAGS) : undefined),
    [index, pool.pool, config],
  );
  const rowHeight = twoLine ? (showArt ? 58 : 52) : showArt ? 38 : 34;
  const version = `${JSON.stringify(sort)}|${JSON.stringify(filters)}|${showArt}|${analyze}|${twoLine}`;
  const win = useWindowedRows(rows.length, rowHeight, tbodyRef, version);
  // A new filter or sort starts at the top of the list.
  const listKey = `${JSON.stringify(sort)}|${JSON.stringify(filters)}`;
  useEffect(() => {
    if (scroller.current) scroller.current.scrollTop = 0;
  }, [listKey]);
  // On the phone Analyze is a sheet over the list; leaving the list closes it.
  const phoneNow = useRef(phone);
  useEffect(() => {
    phoneNow.current = phone;
  });
  useEffect(
    () => () => {
      if (phoneNow.current) setAnalyze(false);
    },
    [setAnalyze],
  );
  const selectedId = detail.current?.cardId;
  const selectedIndex = rows.findIndex((r) => r.card.id === selectedId);

  // "/" focuses search; arrow keys move the selection through the filtered list.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const typing = el.closest('input, textarea, select, [contenteditable]') !== null;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === '/' && !typing) {
        e.preventDefault();
        searchRef.current?.focus();
        return;
      }
      if ((e.key !== 'ArrowDown' && e.key !== 'ArrowUp') || e.shiftKey) return;
      if (typing && el !== searchRef.current) return;
      // From the card's own sheet the arrows still move through the list.
      if (
        el.closest(
          '[data-menu], [role=alertdialog], [role=dialog]:not([aria-label="Card detail"])',
        ) ||
        rows.length === 0
      )
        return;
      e.preventDefault();
      const next =
        selectedIndex < 0
          ? 0
          : Math.max(
              0,
              Math.min(rows.length - 1, selectedIndex + (e.key === 'ArrowDown' ? 1 : -1)),
            );
      const row = rows[next]!;
      detail.open(row.card.id, row.entry.printing);
      // Focus follows the selection from a row, so Enter acts on the new card.
      if (el.closest('[data-row]') || el === document.body) {
        const id = `pool-row-${row.card.id}`;
        requestAnimationFrame(() =>
          requestAnimationFrame(() => document.getElementById(id)?.focus({ preventScroll: true })),
        );
      }
      revealRow(scroller.current, tbodyRef.current, next, rowHeight);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [rows, selectedIndex, detail, rowHeight]);

  if (!index || !pool.loaded || !summary || !facets)
    return <p className={`${ui.note} p-8`}>Loading your bulk list</p>;

  if (summary.distinct === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center">
        <p className={ui.note}>Your bulk list is empty. Import a list to start.</p>
        <button type="button" className={ui.primary} onClick={() => nav.go('import')}>
          Import
        </button>
      </div>
    );
  }

  const set = <K extends keyof PoolFilters>(key: K, value: PoolFilters[K]) =>
    setFilters((f) => ({ ...f, [key]: value }));
  const selected = selectedId ? index.get(selectedId) : undefined;
  const entry = selected ? pool.pool.entries[selected.id] : undefined;
  const inDecks = selected
    ? decks.decks.filter((d) => d.cards.some((c) => c.cardId === selected.id)).map((d) => d.name)
    : [];
  const filtered = filterCount(filters) > 0 || filters.search.trim() !== '';
  const visible = rows.slice(win.start, win.end);
  // Roving focus: one row is in the tab order, the selected one when it is rendered.
  const focusId = visible.some((r) => r.card.id === selectedId) ? selectedId : visible[0]?.card.id;
  // Picks hidden by the filters, or already removed, do not count and are not removed.
  const pickedRows = rows.filter((r) => picked.has(r.card.id));
  const pickedCopies = pickedRows.reduce((n, r) => n + r.entry.qty, 0);
  const shownColumns = COLUMNS.filter(
    (c) => (wide || !c.wideOnly) && (showType || c.key !== 'type'),
  );
  const columnCount = twoLine ? 1 : shownColumns.length + (selecting ? 1 : 0);
  const pick = (id: string) =>
    setPicked((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const openRow = (cardId: string, printing: PrintingHint | undefined) => {
    // Clicking the open card again closes the detail.
    if (cardId === selectedId) detail.close();
    else detail.open(cardId, printing);
  };

  const removePicked = () => {
    const ids = pickedRows.map((r) => r.card.id);
    pool.actions.transform((p) => ids.reduce((acc, id) => removeFromPool(acc, id), p));
    if (selectedId && ids.includes(selectedId)) detail.close();
    setPicked(new Set());
    setConfirm(undefined);
    // The Remove button is disabled now; land in the search box.
    requestAnimationFrame(() => searchRef.current?.focus());
  };

  // A swipe on the open card moves through the list as filtered and sorted, around the ends.
  const stepCard = (direction: 1 | -1) => {
    if (rows.length === 0) return;
    const next = (Math.max(0, selectedIndex) + direction + rows.length) % rows.length;
    const row = rows[next]!;
    // Closing returns focus to the row the list ends on, when it is rendered.
    detail.open(
      row.card.id,
      row.entry.printing,
      document.getElementById(`pool-row-${row.card.id}`),
    );
    revealRow(scroller.current, tbodyRef.current, next, rowHeight);
  };
  const searchBox = (
    <input
      ref={searchRef}
      type="search"
      value={filters.search}
      onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
      placeholder="Search name or text"
      aria-label="Search name or text"
      className={`${ui.field} ${phone ? 'min-w-0' : 'min-w-40'} flex-1`}
    />
  );
  const analyzeButton = (
    <button
      type="button"
      aria-pressed={analyze}
      // Glows while closed to invite a look; pressed in while open.
      className={`${ui.info} ${analyze ? 'shadow-[inset_0_2px_5px_rgb(0_0_0/0.35)]' : 'animate-glow motion-reduce:animate-none'}`}
      onClick={() => setAnalyze(!analyze)}
    >
      Analyze
    </button>
  );
  const selectBar = selecting && (
    <div className="flex flex-wrap items-center gap-2 rounded-md bg-surface-2 px-3 py-2 text-[0.78125rem]">
      <span className="mr-auto text-fg-1">
        {pickedRows.length > 0
          ? `${plural(pickedRows.length, 'card')} selected (${copies(pickedCopies)})`
          : 'Tick cards to select them.'}
      </span>
      <button
        type="button"
        className={ui.small}
        onClick={() => setPicked(new Set(rows.map((r) => r.card.id)))}
      >
        Select all {fmt(rows.length)}
      </button>
      <button
        type="button"
        className={ui.small}
        disabled={pickedRows.length === 0}
        onClick={() => setPicked(new Set())}
      >
        Clear selection
      </button>
      <button
        type="button"
        className={`${ui.primary} py-[5px]`}
        disabled={pickedRows.length === 0}
        onClick={() => setConfirm('remove')}
      >
        Remove{pickedRows.length > 0 ? ` ${fmt(pickedRows.length)}` : ''}
      </button>
      {phone && (
        <button
          type="button"
          className={ui.small}
          onClick={() => {
            setSelecting(false);
            setPicked(new Set());
          }}
        >
          Done
        </button>
      )}
    </div>
  );
  const sheetFilters = filterCount(filters) - filters.colors.length;

  return (
    <div className="flex h-full flex-col">
      {/* With Analyze open, the list half never gets shorter than its header and a few
          rows (large text can make the header taller than half); the Analysis pane gives way. */}
      <div className={`flex ${analyze && !phone ? 'basis-1/2' : 'min-h-0 flex-1'}`}>
        <section className="flex min-w-0 flex-1 flex-col">
          {phone ? (
            <header className="flex flex-col gap-2.5 px-4 pt-3">
              <div className="flex items-center gap-3">
                <h1 className="sr-only">Bulk List</h1>
                <span className="text-[0.8125rem] text-fg-1">
                  {plural(summary.cards, 'card')} · {fmt(summary.distinct)} unique
                </span>
                <button
                  type="button"
                  className={`${ui.primary} ml-auto`}
                  onClick={() => nav.go('import')}
                >
                  Import
                </button>
              </div>
              <ColorTiles
                summary={summary}
                selected={filters.colors}
                onToggle={(id) => set('colors', toggle(filters.colors, id))}
              />
              <div className="flex items-center gap-2">
                {searchBox}
                <IconButton
                  label={sheetFilters > 0 ? `Filters, ${sheetFilters} on` : 'Filters'}
                  badge={sheetFilters}
                  onClick={() => setSheet('filters')}
                >
                  <FilterIcon size={22} />
                </IconButton>
                <IconButton
                  label="Sort and select"
                  badge={sort !== undefined || selecting}
                  onClick={() => setSheet('sort')}
                >
                  <SortIcon size={22} />
                </IconButton>
                {analyzeButton}
              </div>
              {selectBar}
            </header>
          ) : (
            <header className="flex flex-col gap-3 px-6 pt-5">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <h1 className="text-[1.25rem] font-semibold">Bulk List</h1>
                <span className="text-[0.8125rem] text-fg-1">
                  {plural(summary.cards, 'card')} · {fmt(summary.distinct)} unique
                </span>
                <button
                  type="button"
                  className={`${ui.primary} ml-auto`}
                  onClick={() => nav.go('import')}
                >
                  Import
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div role="group" aria-label="Colors" className="flex flex-wrap items-center gap-1">
                  {COLOR_KEYS.filter((c) => c.id !== 'M' || summary.byColor.M > 0).map((c) => {
                    const on = filters.colors.includes(c.id as ColorKey);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        aria-pressed={on}
                        aria-label={`${c.label}, ${plural(summary.byColor[c.id], 'card')}`}
                        title={`Show only ${c.label.toLowerCase()} cards`}
                        onClick={() => set('colors', toggle(filters.colors, c.id))}
                        className={`flex items-center gap-1.5 rounded-md border px-2 py-1.5 text-[0.78125rem] ${
                          on
                            ? 'border-ink bg-surface font-semibold text-ink'
                            : 'border-transparent text-fg-1 hover:bg-surface-2'
                        }`}
                      >
                        {c.id === 'M' ? <span>Multi</span> : <Pip symbol={c.id} label={c.label} />}
                        <span className="tabular-nums">{fmt(summary.byColor[c.id])}</span>
                      </button>
                    );
                  })}
                </div>
                <span aria-hidden className="mx-1 h-5 w-px bg-line" />
                <FilterChip
                  name="Type"
                  options={facets.types}
                  selected={filters.types}
                  onToggle={(id) => set('types', toggle(filters.types, id))}
                  onClear={() => set('types', [])}
                />
                <FilterChip
                  name="Subtype"
                  options={facets.subtypes}
                  selected={filters.subtypes}
                  onToggle={(id) => set('subtypes', toggle(filters.subtypes, id))}
                  onClear={() => set('subtypes', [])}
                  searchable
                />
                <ManaValueFilter
                  values={facets.manaValues}
                  op={filters.mv.op}
                  value={
                    filters.mv.op === 'any' && !facets.manaValues.includes(filters.mv.value)
                      ? (facets.manaValues[0] ?? 0)
                      : filters.mv.value
                  }
                  onChange={(op, value) => set('mv', { op, value })}
                />
                <FilterChip
                  name="Tags"
                  options={facets.tags}
                  selected={filters.tags}
                  onToggle={(id) => set('tags', toggle(filters.tags, id))}
                  onClear={() => set('tags', [])}
                />
                <FilterChip
                  name="Subtags"
                  options={facets.subtags}
                  selected={filters.subtags}
                  onToggle={(id) => set('subtags', toggle(filters.subtags, id))}
                  onClear={() => set('subtags', [])}
                  searchable
                />
                {filtered && (
                  <button
                    type="button"
                    className={`${ui.quiet} px-1 text-[0.78125rem] underline`}
                    onClick={() => setFilters(EMPTY_FILTERS)}
                  >
                    Clear filters
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {searchBox}
                <button
                  type="button"
                  aria-pressed={selecting}
                  className={selecting ? ui.primary : ui.secondary}
                  onClick={() => {
                    setSelecting((s) => !s);
                    setPicked(new Set());
                  }}
                >
                  Select
                </button>
                {analyzeButton}
              </div>

              {selectBar}
            </header>
          )}

          <div ref={scroller} className="relative mt-3 min-h-[5rem] grow basis-0 overflow-y-auto">
            <table className="w-full table-fixed border-collapse text-[0.8125rem]">
              {!twoLine && (
                <colgroup>
                  {shownColumns.map((c) => (
                    <col key={c.key} style={c.width ? { width: c.width } : undefined} />
                  ))}
                  {selecting && <col style={{ width: 52 }} />}
                </colgroup>
              )}
              {/* Two-line rows have no columns to head; Sort and select has the sorting. */}
              {!twoLine && (
                <thead className="sticky top-0 z-10 bg-canvas text-left">
                  <tr className={ui.sectionLabel}>
                    {shownColumns.map((c) => {
                      const dir = sort?.key === c.key ? sort.dir : undefined;
                      return (
                        <th
                          key={c.key}
                          aria-sort={
                            dir === 'asc' ? 'ascending' : dir === 'desc' ? 'descending' : 'none'
                          }
                          className={`border-b border-line font-normal ${c.pad}`}
                        >
                          <button
                            type="button"
                            className={`flex items-center gap-1 py-1.5 tracking-[0.04em] uppercase hover:text-ink ${dir ? 'text-ink' : ''}`}
                            onClick={() => setSort(nextSort(sort, c.key))}
                          >
                            {c.label}
                            <span aria-hidden className="w-2 text-[0.5625rem]">
                              {dir === 'asc' ? '▲' : dir === 'desc' ? '▼' : ''}
                            </span>
                          </button>
                        </th>
                      );
                    })}
                    {selecting && (
                      <th className="border-b border-line pr-6 font-normal">
                        <input
                          type="checkbox"
                          aria-label="Select all shown"
                          checked={rows.length > 0 && pickedRows.length === rows.length}
                          onChange={(e) =>
                            setPicked(
                              e.target.checked ? new Set(rows.map((r) => r.card.id)) : new Set(),
                            )
                          }
                          className="size-4 accent-[var(--ink)]"
                        />
                      </th>
                    )}
                  </tr>
                </thead>
              )}
              <tbody ref={tbodyRef}>
                {win.topPad > 0 && (
                  <tr aria-hidden style={{ height: win.topPad }}>
                    <td colSpan={columnCount} />
                  </tr>
                )}
                {visible.map(({ entry: e, card }) => {
                  const on = card.id === selectedId;
                  const { type, subtype } = typeParts(card.typeLine);
                  const tags = wide ? majorTags(index, config, DISPLAY_TAGS, card) : [];
                  const nameButton = (
                    <button
                      id={`pool-row-${card.id}`}
                      type="button"
                      aria-pressed={on}
                      tabIndex={card.id === focusId ? 0 : -1}
                      className={`min-w-0 truncate text-left font-semibold ${twoLine ? 'text-[0.875rem]' : ''}`}
                      title={card.name}
                      onClick={(ev) => {
                        ev.stopPropagation();
                        openRow(card.id, e.printing);
                      }}
                      onKeyDown={(ev) => {
                        if (ev.key !== 'Enter' || on) return;
                        // Enter opens the card and moves into its detail.
                        ev.preventDefault();
                        detail.open(card.id, e.printing);
                        requestAnimationFrame(() => detailRef.current?.focus());
                      }}
                    >
                      {card.name}
                    </button>
                  );
                  // Narrow: the count and name, then the cost and type under the name.
                  if (twoLine)
                    return (
                      <tr
                        key={card.id}
                        data-row
                        onClick={() => openRow(card.id, e.printing)}
                        className={`cursor-pointer border-b-1 border-surface-2 ${on ? 'bg-surface-2' : ''}`}
                        style={{ height: `${rowHeight / 16}rem` }}
                      >
                        <td className="px-4">
                          <span className="flex min-w-0 items-center gap-2.5">
                            {showArt && (
                              <CardImage
                                card={card}
                                printing={e.printing}
                                size="small"
                                className="h-[44px] w-[32px] shrink-0 rounded-[3px] object-contain"
                              />
                            )}
                            <span className="grid min-w-0 flex-1 grid-cols-[auto_1fr] items-center gap-x-2.5 gap-y-0.5">
                              <span className="min-w-[1.25rem] text-right font-mono text-[0.8125rem] text-fg-1 tabular-nums">
                                {e.qty}
                              </span>
                              {nameButton}
                              <span className="col-start-2 flex min-w-0 items-center gap-2 text-[0.75rem] text-fg-1">
                                {card.manaCost && (
                                  <span className="shrink-0 whitespace-nowrap">
                                    <ManaCost cost={card.manaCost} />
                                  </span>
                                )}
                                <span className="truncate">
                                  {type}
                                  {subtype && <span className="italic"> {subtype}</span>}
                                </span>
                              </span>
                            </span>
                            {selecting && (
                              <input
                                type="checkbox"
                                aria-label={`Select ${card.name}`}
                                checked={picked.has(card.id)}
                                onClick={(ev) => ev.stopPropagation()}
                                onChange={() => pick(card.id)}
                                className="size-5 shrink-0 accent-[var(--ink)]"
                              />
                            )}
                          </span>
                        </td>
                      </tr>
                    );
                  return (
                    <tr
                      key={card.id}
                      data-row
                      onClick={() => openRow(card.id, e.printing)}
                      className={`cursor-pointer border-b-1 border-surface-2 ${on ? 'bg-surface-2' : 'hover:bg-surface-2'}`}
                      style={{ height: `${rowHeight / 16}rem` }}
                    >
                      <td className="pr-3 pl-6 font-mono text-[0.75rem] text-fg-1 tabular-nums">
                        {e.qty}
                      </td>
                      <td className="pr-3">
                        <span className="flex min-w-0 items-center gap-2">
                          {showArt && (
                            <CardImage
                              card={card}
                              printing={e.printing}
                              size="small"
                              className="h-[30px] w-[22px] shrink-0 rounded-[2px] object-contain"
                            />
                          )}
                          {nameButton}
                        </span>
                      </td>
                      <td className="pr-3 whitespace-nowrap">
                        <ManaCost cost={card.manaCost} />
                      </td>
                      {showType && (
                        <td className="truncate pr-3 text-fg-1" title={type}>
                          {type}
                        </td>
                      )}
                      {wide && (
                        <>
                          <td
                            className="truncate pr-3 text-[0.78125rem] text-fg-1 italic"
                            title={subtype}
                          >
                            {subtype}
                          </td>
                          <td className="pr-6" title={tags.map((t) => t.label).join(', ')}>
                            {/* Bubbles that do not fit wrap onto a hidden line, so none is cut. The
                                box is one bubble tall (a line of 11px text, 1px padding, 2px
                                borders), with a little room, at any text size. */}
                            <span className="flex h-[calc(1.03125rem+7.5px)] min-w-0 flex-wrap items-center gap-1 overflow-hidden">
                              {tags.map((t) => (
                                <span
                                  key={t.id}
                                  title={t.description}
                                  className="shrink-0 rounded-full border border-line px-2 py-px text-[0.6875rem] whitespace-nowrap text-fg-1"
                                >
                                  {t.label}
                                </span>
                              ))}
                            </span>
                          </td>
                        </>
                      )}
                      {selecting && (
                        <td className="pr-6" onClick={(ev) => ev.stopPropagation()}>
                          <input
                            type="checkbox"
                            aria-label={`Select ${card.name}`}
                            checked={picked.has(card.id)}
                            onChange={() => pick(card.id)}
                            className="size-4 accent-[var(--ink)]"
                          />
                        </td>
                      )}
                    </tr>
                  );
                })}
                {win.bottomPad > 0 && (
                  <tr aria-hidden style={{ height: win.bottomPad }}>
                    <td colSpan={columnCount} />
                  </tr>
                )}
              </tbody>
            </table>
            {rows.length === 0 && (
              <div className="flex flex-col items-center gap-2 p-8 text-center">
                <p className={ui.note}>No cards match these filters.</p>
                <button type="button" className={ui.link} onClick={() => setFilters(EMPTY_FILTERS)}>
                  Clear filters
                </button>
              </div>
            )}
          </div>

          <footer className="border-t border-line px-6 py-2 text-[0.75rem] text-fg-2">
            {filtered
              ? `Showing ${fmt(rows.length)} of ${fmt(summary.distinct)} unique`
              : `Showing all ${fmt(summary.distinct)} unique`}
          </footer>
        </section>

        {selected && wide && (
          <aside
            ref={detailRef}
            tabIndex={-1}
            aria-label="Card detail"
            // Sized by the row, not its content, so a long card never makes the list half taller.
            className="flex w-[320px] shrink-0 flex-col overflow-y-auto border-l border-line bg-surface p-[22px] [contain:size]"
          >
            <CardDetail
              card={selected}
              printing={detail.current?.printing ?? entry?.printing}
              qty={entry?.qty}
              index={index}
              config={config}
              showArt={showArt}
              inDecks={inDecks}
              onQtyChange={entry ? (q) => pool.actions.setQty(selected.id, q) : undefined}
              onRemove={
                entry
                  ? () => {
                      detail.close();
                      pool.actions.remove(selected.id);
                    }
                  : undefined
              }
              onEscape={detail.close}
            />
          </aside>
        )}
      </div>

      {/* Below 1024px a card rolls up from the bottom over the list. */}
      <Sheet
        open={selected !== undefined && !wide}
        onClose={detail.close}
        label="Card detail"
        onStep={rows.length > 1 ? stepCard : undefined}
        stepName="card"
      >
        {selected && (
          <CardDetail
            card={selected}
            printing={detail.current?.printing ?? entry?.printing}
            qty={entry?.qty}
            index={index}
            config={config}
            showArt={showArt}
            inDecks={inDecks}
            onQtyChange={entry ? (q) => pool.actions.setQty(selected.id, q) : undefined}
            onRemove={
              entry
                ? () => {
                    detail.close();
                    pool.actions.remove(selected.id);
                  }
                : undefined
            }
            variant="phone"
          />
        )}
      </Sheet>

      {phone ? (
        <>
          <Sheet open={analyze} onClose={() => setAnalyze(false)} label="Analysis" full flush>
            <AnalysisPanel />
          </Sheet>
          <FilterSheet
            open={sheet === 'filters'}
            onClose={() => setSheet(undefined)}
            facets={facets}
            filters={filters}
            setFilters={setFilters}
            filtered={filtered}
            shown={rows.length}
          />
          <SortSheet
            open={sheet === 'sort'}
            onClose={() => setSheet(undefined)}
            sort={sort}
            setSort={setSort}
            selecting={selecting}
            onSelecting={(on) => {
              setSelecting(on);
              setPicked(new Set());
            }}
          />
        </>
      ) : (
        analyze && (
          <section
            aria-label="Analysis"
            className="min-h-0 basis-1/2 overflow-y-auto border-t-2 border-line-strong"
          >
            <AnalysisPanel />
          </section>
        )
      )}

      <ConfirmDialog
        open={confirm === 'remove'}
        title={`Remove ${plural(pickedRows.length, 'card')}?`}
        message={`This removes all ${copies(pickedCopies)} of the ${plural(pickedRows.length, 'selected card')} from your bulk list.`}
        confirmLabel="Remove"
        onConfirm={removePicked}
        onCancel={() => setConfirm(undefined)}
      />
    </div>
  );
}
