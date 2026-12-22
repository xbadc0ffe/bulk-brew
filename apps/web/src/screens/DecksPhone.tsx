import type { Color } from '@bulk-brew/core';
import { Pip, Sheet, ui, type Facet } from '@bulk-brew/ui';
import type { DeckSort, DeckSortKey } from './DecksScreen.tsx';
import { FacetGroup, pill, pillOff, pillOn } from './PoolPhone.tsx';

// The Decks screen's phone parts: the sheets behind its Filters and Sort buttons.

export interface DeckFacets {
  colors: Facet<Color>[];
  sizes: Facet<number>[];
  styles: Facet<string>[];
}

/** The colors, sizes, and archetypes the desktop shows above its table. */
export function DeckFilterSheet(props: {
  open: boolean;
  onClose(): void;
  facets: DeckFacets;
  colors: Color[];
  setColors(next: Color[]): void;
  sizes: number[];
  setSizes(next: number[]): void;
  styles: string[];
  setStyles(next: string[]): void;
  /** Whether any filter or search is on, so Clear has something to do. */
  filtered: boolean;
  onClear(): void;
  /** Decks the filters leave. */
  shown: number;
}) {
  const { open, onClose, facets, filtered, onClear, shown } = props;
  return (
    <Sheet
      open={open}
      onClose={onClose}
      label="Filters"
      title={
        <div className="flex items-center justify-between gap-3">
          <span>Filters</span>
          <button
            type="button"
            className={`${ui.small} font-normal`}
            disabled={!filtered}
            onClick={onClear}
          >
            Clear filters
          </button>
        </div>
      }
      footer={(close) => (
        <button type="button" className={`${ui.primary} w-full`} onClick={close}>
          Show {shown} {shown === 1 ? 'deck' : 'decks'}
        </button>
      )}
    >
      <div className="flex flex-col gap-5">
        <FacetGroup
          name="Colors"
          find="Find a color"
          options={facets.colors}
          selected={props.colors}
          onChange={props.setColors}
          lead={(c) => <Pip symbol={c} size={16} />}
        />
        <FacetGroup
          name="Size"
          find="Find a size"
          options={facets.sizes}
          selected={props.sizes}
          onChange={props.setSizes}
        />
        <FacetGroup
          name="Archetype"
          find="Find an archetype"
          options={facets.styles}
          selected={props.styles}
          onChange={props.setStyles}
        />
      </div>
    </Sheet>
  );
}

const SORT_KEYS: { key: DeckSortKey; label: string }[] = [
  { key: 'name', label: 'Name' },
  { key: 'size', label: 'Size' },
  { key: 'archetype', label: 'Archetype' },
  { key: 'saved', label: 'Saved' },
];

/** Sorting, which the column headings do on a wide screen. */
export function DeckSortSheet(props: {
  open: boolean;
  onClose(): void;
  sort: DeckSort;
  onSort(key: DeckSortKey): void;
}) {
  const { open, onClose, sort, onSort } = props;
  return (
    <Sheet open={open} onClose={onClose} label="Sort" title="Sort">
      <section className="flex flex-col gap-2">
        <h3 className={ui.sectionLabel}>Sort by</h3>
        <div className="flex flex-wrap gap-1.5">
          {SORT_KEYS.map((k) => {
            const dir = sort?.key === k.key ? sort.dir : undefined;
            return (
              <button
                key={k.key}
                type="button"
                aria-pressed={dir !== undefined}
                aria-label={
                  dir ? `${k.label}, ${dir === 'asc' ? 'ascending' : 'descending'}` : k.label
                }
                onClick={() => onSort(k.key)}
                className={`${pill} ${dir ? pillOn : pillOff}`}
              >
                {k.label}
                {dir && (
                  <span aria-hidden className="text-[0.625rem]">
                    {dir === 'asc' ? '▲' : '▼'}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <p className={ui.hint}>
          Tap again to reverse the order, and once more to go back to the newest first.
        </p>
      </section>
    </Sheet>
  );
}
