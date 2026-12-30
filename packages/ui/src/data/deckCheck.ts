// The judge's checks (core's judge/checks.ts, docs/judge.md) for the deck view:
// what they find in one deck, and what to say when they find nothing. They only
// explain. The builder never reads them, and they give no grade.

import { useEffect, useState } from 'react';
import {
  checkDeck,
  COLORS,
  judgeDeckOf,
  type BulkBrewConfig,
  type CardIndex,
  type CheckId,
  type Deck,
  type DeckSize,
  type Finding,
  type JudgeConfig,
} from '@bulk-brew/core';
import { JUDGE } from './config.ts';

/** Findings, worst first; undefined when the card data lacks a card, so no count could be trusted. */
export function deckFindings(
  deck: Deck,
  index: CardIndex,
  config: BulkBrewConfig,
  judge: JudgeConfig = JUDGE,
): Finding[] | undefined {
  const ids = deck.cards.map((c) => c.cardId);
  if (deck.commander) ids.push(deck.commander);
  if (ids.some((id) => !index.get(id))) return undefined;
  if (COLORS.some((c) => deck.basics[c] && !index.find(config.landRules.basics.names[c])))
    return undefined;
  try {
    return checkDeck(judgeDeckOf(deck, index, config), config, judge);
  } catch (err) {
    // An extra beside the deck: a deck it cannot read must still open.
    console.warn('The deck check failed:', err);
    return undefined;
  }
}

/** What was looked at, for a deck with no findings: only the checks in use at its size. */
export function nothingFoundLine(size: DeckSize, judge: JudgeConfig = JUDGE): string {
  const used = (...ids: CheckId[]) => ids.some((id) => judge.checks[id].includes(size));
  const looked = [
    used('deck-size', 'copies', 'banned', 'identity') && 'deck rules',
    used('few-lands', 'many-lands', 'far-too-few-lands', 'far-too-many-lands', 'hands') &&
      'land count',
    used('colors') && 'colors',
    used('stuck') && 'costs',
    used('needs') && 'cards that need others',
  ].filter((t) => t !== false);
  const list = `${looked.slice(0, -1).join(', ')}, and ${looked.at(-1)}`;
  return `Checked the ${list}: nothing to point out. This does not rate the deck.`;
}

/** One entry a deck object: decks are replaced when they change, never edited in place. */
const done = new WeakMap<Deck, { index: CardIndex; findings: Finding[] | undefined }>();

export interface DeckCheck {
  /** False until the first look at this deck is done. */
  ready: boolean;
  findings: Finding[] | undefined;
}

/**
 * The findings of the deck being shown. They are worked out after the deck is on
 * screen, once for each deck, so they never hold up its first frame. While a changed
 * deck is looked at again, the last findings stay.
 */
export function useDeckCheck(
  deck: Deck,
  index: CardIndex | undefined,
  config: BulkBrewConfig,
): DeckCheck {
  const [shown, setShown] = useState<{ id: string; findings: Finding[] | undefined }>();
  const kept = done.get(deck);
  const known = kept && kept.index === index ? kept : undefined;
  useEffect(() => {
    if (!index || done.get(deck)?.index === index) return;
    const timer = setTimeout(() => {
      const findings = deckFindings(deck, index, config);
      done.set(deck, { index, findings });
      setShown({ id: deck.id, findings });
    }, 30);
    return () => clearTimeout(timer);
  }, [deck, index, config]);
  if (known) return { ready: true, findings: known.findings };
  if (shown?.id === deck.id) return { ready: true, findings: shown.findings };
  return { ready: false, findings: undefined };
}
