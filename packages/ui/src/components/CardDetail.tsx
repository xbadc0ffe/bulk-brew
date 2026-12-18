import { useEffect, useMemo, useRef, useState } from 'react';
import {
  deckCredits,
  type BulkBrewConfig,
  type CardIndex,
  type CardRecord,
  type Deck,
  type DisplayTagDef,
  type PrintingHint,
} from '@bulk-brew/core';
import { CardArt } from './CardArt.tsx';
import { Stepper, type Variant } from './controls.tsx';
import { ManaCost, SymbolText } from '../ManaCost.tsx';
import { DISPLAY_TAGS } from '../data/config.ts';
import { cardTags, majorTags, typeParts } from '../data/poolView.ts';
import { useMediaQuery } from '../data/useMediaQuery.ts';
import { phone as phoneStyles, ui } from '../styles.ts';

export interface CardDetailProps {
  card: CardRecord;
  printing?: PrintingHint | undefined;
  /** Copies in the pool, when shown from the pool. */
  qty?: number | undefined;
  index: CardIndex;
  config: BulkBrewConfig;
  showArt: boolean;
  /** Shows a close button and moves focus to it when a card opens. */
  onClose?: (() => void) | undefined;
  /** Close on Escape even without a close button. */
  onEscape?: (() => void) | undefined;
  onQtyChange?: ((qty: number) => void) | undefined;
  onRemove?: (() => void) | undefined;
  /** Shows a Replace button, for a card in a deck that can still change. */
  onReplace?: (() => void) | undefined;
  /** Names of saved decks that use this card. */
  inDecks?: string[] | undefined;
  /** The deck the card is shown in: its tags then show only what it earns there. */
  deck?: Deck | undefined;
  variant?: Variant;
}

interface FaceLike {
  name: string;
  manaCost?: string | undefined;
  typeLine: string;
  text?: string | undefined;
  power?: string | undefined;
  toughness?: string | undefined;
  loyalty?: string | undefined;
}

function stats(face: FaceLike): string | undefined {
  if (face.loyalty) return `Loyalty ${face.loyalty}`;
  if (face.power !== undefined || face.toughness !== undefined)
    return `${face.power ?? '?'}/${face.toughness ?? '?'}`;
  return undefined;
}

/** One face laid out like a card: name, cost, type, subtype, rules text, stats. */
function FaceBlock({ face, phone }: { face: FaceLike; phone: boolean }) {
  const { type, subtype } = typeParts(face.typeLine);
  const s = stats(face);
  const size = phone
    ? {
        name: 'text-[1.0625rem]',
        type: 'text-[0.875rem]',
        sub: 'text-[0.8125rem]',
        body: 'text-[0.9375rem]',
      }
    : {
        name: 'text-[1rem]',
        type: 'text-[0.8125rem]',
        sub: 'text-[0.78125rem]',
        body: 'text-[0.8125rem]',
      };
  return (
    <article className="flex flex-col rounded-lg border border-line-strong bg-surface">
      <header className="flex flex-col gap-1.5 px-3.5 pt-3 pb-2.5">
        <h2 className={`${size.name} leading-tight font-semibold`}>{face.name}</h2>
        {face.manaCost && (
          <div>
            <ManaCost cost={face.manaCost} />
          </div>
        )}
      </header>
      <div className="flex flex-col gap-0.5 border-t border-line px-3.5 py-2">
        <span className={`${size.type} font-semibold`}>{type}</span>
        {subtype && <span className={`${size.sub} text-fg-1 italic`}>{subtype}</span>}
      </div>
      {face.text && (
        <div
          className={`flex flex-col gap-1.5 border-t border-line px-3.5 py-2.5 ${size.body} leading-[1.55]`}
        >
          {face.text.split('\n').map((p, i) => (
            <p key={i}>
              <SymbolText text={p} />
            </p>
          ))}
        </div>
      )}
      {s && (
        <div
          className={`border-t border-line px-3.5 py-1.5 text-right font-semibold tabular-nums ${size.body}`}
        >
          {s}
        </div>
      )}
    </article>
  );
}

/** Everything the app knows about one card. Presentational; the host supplies the panel or sheet. */
export function CardDetail(props: CardDetailProps) {
  const {
    card,
    printing,
    qty,
    index,
    config,
    showArt,
    onClose,
    onEscape,
    variant = 'desktop',
  } = props;
  const phone = variant === 'phone';
  const credits = props.deck ? deckCredits(props.deck, index, config) : undefined;
  const major = useMemo(
    () => majorTags(index, config, DISPLAY_TAGS, card, credits),
    [index, config, card, credits],
  );
  const general = useMemo(() => {
    const seen = new Set<string>();
    return cardTags(index, config, card, credits).filter(
      (t) => !seen.has(t.label) && seen.add(t.label),
    );
  }, [index, config, card, credits]);
  const faces: FaceLike[] = card.faces && card.faces.length > 1 ? card.faces : [card];
  const closeButton = useRef<HTMLButtonElement>(null);

  // Keyboard users land on Close when a card opens and can leave with Escape.
  useEffect(() => {
    closeButton.current?.focus();
  }, [card.id]);
  const escape = onClose ?? onEscape;
  useEffect(() => {
    if (!escape) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      // Escape in a text field belongs to the field (a search box clears itself).
      if ((e.target as HTMLElement).closest?.('input, textarea, select')) return;
      escape();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [escape]);

  const label = phone ? phoneStyles.groupLabel : ui.sectionLabel;
  const small = phone ? 'text-[0.8125rem] text-fg-2' : 'text-[0.78125rem] text-fg-2';
  const bubble = phone ? 'px-2.5 py-1 text-[0.75rem]' : 'px-2.5 py-[3px] text-[0.75rem]';
  const editable = qty !== undefined && props.onQtyChange;

  return (
    <div className={`flex min-h-full flex-col ${phone ? 'gap-4' : 'gap-3.5'}`}>
      {(onClose || editable) && (
        <div className="flex items-center justify-between gap-3">
          {editable ? (
            <span className="flex items-center gap-2.5">
              <span className={phone ? 'text-[0.9375rem] text-fg-1' : 'text-[0.8125rem] text-fg-1'}>
                Quantity
              </span>
              <Stepper
                label="Quantity"
                value={qty}
                min={1}
                onChange={props.onQtyChange!}
                variant={variant}
              />
            </span>
          ) : (
            <span />
          )}
          {onClose && (
            <button
              ref={closeButton}
              type="button"
              className={
                phone
                  ? 'min-h-11 shrink-0 px-1 text-[0.9375rem] font-semibold text-ink'
                  : `${ui.quiet} shrink-0 px-1 text-[1rem] leading-none`
              }
              onClick={onClose}
              aria-label="Close card detail"
            >
              {phone ? 'Done' : '✕'}
            </button>
          )}
        </div>
      )}
      {props.onReplace && (
        <button
          type="button"
          className={phone ? phoneStyles.primary : `${ui.primary} w-full`}
          onClick={props.onReplace}
        >
          Replace this card
        </button>
      )}
      {qty !== undefined && !props.onQtyChange && (
        <p className={small}>{qty > 0 ? `${qty} in your bulk list` : 'Not in your bulk list'}</p>
      )}

      {showArt && (
        <CardArt
          card={card}
          printing={printing}
          size="normal"
          variant={variant}
          frameClassName={`mx-auto w-full rounded-[12px] ${phone ? 'max-w-xs' : 'max-w-[256px]'}`}
          // The card's shape is held while the image loads, so nothing under it jumps.
          className="block aspect-[63/88] w-full rounded-[12px] object-contain"
        />
      )}

      {faces.map((f, i) => (
        <FaceBlock key={i} face={f} phone={phone} />
      ))}

      {major.length > 0 && (
        <section className="flex flex-col gap-1.5">
          <h3 className={label}>Tags</h3>
          <MajorTags tags={major} bubble={bubble} small={small} />
        </section>
      )}

      {general.length > 0 && (
        <section className="flex flex-col gap-1.5">
          <h3 className={label}>Roles and archetypes</h3>
          <ul className="flex flex-wrap gap-1.5">
            {general.map((t) => (
              <li key={t.label} className={`rounded-full bg-surface-2 text-fg-1 ${bubble}`}>
                {t.label}
              </li>
            ))}
          </ul>
        </section>
      )}

      <details className={small}>
        <summary className="cursor-pointer">Scryfall tags ({card.tags.length})</summary>
        <ul className="mt-2 flex flex-wrap gap-1">
          {card.tags.length === 0 && <li>none</li>}
          {card.tags.map((t) => (
            <li
              key={t}
              className="rounded border border-line px-1.5 py-px font-mono text-[0.6875rem] text-fg-1"
            >
              {t}
            </li>
          ))}
        </ul>
      </details>

      {props.inDecks && (
        <p className={small}>
          {props.inDecks.length > 0
            ? `In saved decks: ${props.inDecks.length} (${props.inDecks.join(', ')})`
            : 'Not in any saved deck.'}
        </p>
      )}

      {card.unset && <p className={small}>Un-set card. Used only when the setting allows.</p>}

      {props.onRemove && (
        <div className="mt-auto pt-2">
          <button
            type="button"
            className={
              phone ? `${phoneStyles.secondary} text-fg-1` : `${ui.secondary} w-full text-fg-1`
            }
            onClick={props.onRemove}
          >
            Remove from bulk list
          </button>
        </div>
      )}
    </div>
  );
}

/** A screen that cannot hover never shows a title, so there a tap shows a tag's meaning. */
const NO_HOVER_QUERY = '(hover: none)';

function MajorTags(props: { tags: DisplayTagDef[]; bubble: string; small: string }) {
  const { tags, bubble, small } = props;
  const touch = useMediaQuery(NO_HOVER_QUERY);
  const [open, setOpen] = useState<string>();
  const look = `rounded-full border bg-surface font-semibold text-ink ${bubble}`;
  if (!touch)
    return (
      <ul className="flex flex-wrap gap-1.5">
        {tags.map((t) => (
          <li key={t.id} title={t.description} className={`${look} border-line-strong`}>
            {t.label}
          </li>
        ))}
      </ul>
    );
  const shown = tags.find((t) => t.id === open);
  // Each bubble sits in a 44px tall button, which also spaces the rows apart.
  return (
    <>
      <ul className="flex flex-wrap gap-x-1.5">
        {tags.map((t) => (
          <li key={t.id} className="flex">
            <button
              type="button"
              aria-expanded={t.id === open}
              onClick={() => setOpen(t.id === open ? undefined : t.id)}
              className="flex min-h-11 items-center rounded-full"
            >
              <span className={`${look} ${t.id === open ? 'border-ink' : 'border-line-strong'}`}>
                {t.label}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <p aria-live="polite" className={shown ? small : 'sr-only'}>
        {shown ? `${shown.label}: ${shown.description}` : ''}
      </p>
    </>
  );
}
