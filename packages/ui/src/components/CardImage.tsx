import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  imageUrl,
  printingImageUrl,
  type CardRecord,
  type ImageFace,
  type ImageSize,
  type PrintingHint,
} from '@bulk-brew/core';
import { isScryfallApi, scryfallGate } from '../data/scryfallGate.ts';

export interface CardImageProps {
  card: CardRecord;
  /**
   * Printing to show when known; falls back to the default printing, then to nothing.
   * Only for a single large card: each one is a request to Scryfall's API, which
   * limits how often it is asked. Lists show the default image (SPEC "Images").
   */
  printing?: PrintingHint | undefined;
  size?: ImageSize;
  /** The printed side to show; only two-sided cards have a back image. */
  face?: ImageFace;
  className?: string;
  /** Shown instead when no image loads. */
  fallback?: ReactNode;
  /** Called when an image has loaded. */
  onLoad?(): void;
}

/**
 * A Scryfall card image, always shown whole, fading in once it has loaded.
 * Sources are tried in order and failures are remembered per URL, so a
 * missing printing degrades quietly. A printing's lookup waits its turn at
 * the shared gate (scryfallGate.ts), which may send it to the default image.
 */
export function CardImage({
  card,
  printing,
  size = 'normal',
  face = 'front',
  className,
  fallback = null,
  onLoad,
}: CardImageProps) {
  const [failed, setFailed] = useState<Record<string, true>>({});
  // The image that has arrived; it fades in, so a card never pops into place.
  const [shown, setShown] = useState<string>();
  // The lookup the gate let through, so it loads.
  const [granted, setGranted] = useState<string>();
  const sources = useMemo(() => {
    const list: string[] = [];
    if (printing) list.push(printingImageUrl(printing, card.name, size, face));
    list.push(imageUrl(card.img, size, face));
    return list;
  }, [card, printing, size, face]);
  const src = sources.find((s) => !failed[s] && !scryfallGate.hasFailed(s));
  const waiting = src !== undefined && isScryfallApi(src) && granted !== src;
  useEffect(() => {
    if (!waiting) return;
    // The gate answers later; holding off reads as a failure here, not for the session.
    return scryfallGate.ask(src, (go) =>
      go ? setGranted(src) : setFailed((f) => ({ ...f, [src]: true })),
    );
  }, [waiting, src]);
  if (!src) return <>{fallback}</>;
  return (
    <img
      // A new element per image: the last card's picture never lingers while this one loads.
      key={src}
      // No address until the gate lets the lookup go; the element stays hidden until then.
      src={waiting ? undefined : src}
      alt={(face === 'back' ? card.faces?.[1]?.name : undefined) ?? card.name}
      loading="lazy"
      decoding="async"
      className={`${className ?? ''} transition-opacity duration-300 motion-reduce:transition-none ${shown === src ? 'opacity-100' : 'opacity-0'}`}
      onLoad={() => {
        setShown(src);
        onLoad?.();
      }}
      onError={() => {
        if (isScryfallApi(src)) scryfallGate.failed(src);
        setFailed((f) => ({ ...f, [src]: true }));
      }}
    />
  );
}
