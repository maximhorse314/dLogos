"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { createPortal } from "react-dom";
import type { FeedCardData } from "./FeedHoverCard";

const FeedHoverCard = dynamic(() => import("./FeedHoverCard"), { ssr: false });

/**
 * The ticker's hover card, drawn on demand. The original only mounts the card
 * for the hovered chip; server-rendering one per chip (every chip, every
 * marquee copy) was the single heaviest block of the page's payload. So the
 * card's data goes down once per activity (`cards`, indexed by the chip's
 * `data-i`), and on hover the card is portalled INTO the chip — where the
 * existing `.chip:hover .popover` rule positions and shows it, exactly as the
 * server-rendered one did. The card's code loads on the first hover.
 */
export function FeedHover({
  cards,
  className,
  children,
}: {
  cards: FeedCardData[];
  className: string;
  children: React.ReactNode;
}) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  const index = host ? Number(host.dataset.i) : -1;

  return (
    <div
      className={className}
      onMouseOver={(event) => {
        const chip = (event.target as Element).closest<HTMLElement>("[data-i]");
        if (chip && chip !== host) setHost(chip);
      }}
    >
      {children}
      {host && cards[index] && createPortal(<FeedHoverCard card={cards[index]} />, host)}
    </div>
  );
}
