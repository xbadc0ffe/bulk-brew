import type { BulkBrewConfig, CardIndex, Deck, Finding, PrintingHint } from '@bulk-brew/core';
import { nothingFoundLine, useDeckCheck } from '../data/deckCheck.ts';
import { ui } from '../styles.ts';

type OpenCard = (cardId: string, printing?: PrintingHint | undefined) => void;

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** A reason with the names of its cards as buttons that open them, as in the decklist. */
function Reason(props: {
  finding: Finding;
  deck: Deck;
  index: CardIndex;
  onOpenCard?: OpenCard | undefined;
}) {
  const { finding, deck, index, onOpenCard } = props;
  const byName = new Map(
    finding.cards.flatMap((id) => {
      const name = index.get(id)?.name.split(' // ')[0];
      return name ? [[name, id] as const] : [];
    }),
  );
  if (!onOpenCard || !byName.size) return finding.reason;
  // The longest name first, so a name inside another does not split it.
  const names = [...byName.keys()].sort((a, b) => b.length - a.length).map(escape);
  return finding.reason.split(new RegExp(`(${names.join('|')})`)).map((part, i) => {
    const id = byName.get(part);
    if (!id) return part;
    const printing = deck.cards.find((c) => c.cardId === id)?.printing;
    return (
      <button
        key={i}
        type="button"
        onClick={() => onOpenCard(id, printing)}
        className={`text-left font-semibold hover:underline ${ui.reach}`}
      >
        {part}
      </button>
    );
  });
}

/** What the checks find in the deck, worst first, or one quiet line when they find nothing. */
export function DeckFindings(props: {
  deck: Deck;
  index: CardIndex;
  config: BulkBrewConfig;
  onOpenCard?: OpenCard | undefined;
}) {
  const { deck, index } = props;
  const { ready, findings } = useDeckCheck(deck, index, props.config);
  return (
    <section aria-label="Deck check" aria-busy={!ready} className="flex flex-col gap-2">
      <h3 className={ui.sectionLabel}>Deck check</h3>
      {findings?.length ? (
        <ul className="flex flex-col gap-2">
          {findings.map((f) => (
            <li key={f.id} className="border-l-2 border-line-strong pl-2.5 leading-[1.45]">
              <Reason finding={f} deck={deck} index={index} onOpenCard={props.onOpenCard} />
            </li>
          ))}
        </ul>
      ) : (
        // Holds its room while the first look runs, so nothing below it jumps.
        <p className={`leading-[1.45] text-fg-2 ${ready ? '' : 'invisible'}`}>
          {ready && !findings
            ? 'Not checked: the card data has no entry for some of its cards.'
            : nothingFoundLine(deck.size)}
        </p>
      )}
    </section>
  );
}
