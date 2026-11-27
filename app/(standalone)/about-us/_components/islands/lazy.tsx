"use client";

import dynamic from "next/dynamic";
import type { ComponentProps, ReactNode } from "react";
import { Deferred } from "@/app/_shared/islands/Deferred";

/*
 * The page's secondary islands, loaded late through `Deferred` (docs/playbooks/page.md §7): the
 * server renders each one's first state (`children`), and the island's code is a separate chunk
 * fetched after `load` (the hero's word field) or as the market nears the viewport.
 */

const WordFieldLive = dynamic(() => import("./WordField").then((m) => m.WordField));
const MarketStageLive = dynamic(() => import("./MarketStage").then((m) => m.MarketStage));

export function LazyWordField({ children, ...props }: ComponentProps<typeof WordFieldLive> & { children: ReactNode }) {
  return (
    <Deferred when="load" live={<WordFieldLive {...props} />}>
      {children}
    </Deferred>
  );
}

export function LazyMarketStage({ children, ...props }: ComponentProps<typeof MarketStageLive> & { children: ReactNode }) {
  return <Deferred live={<MarketStageLive {...props} />}>{children}</Deferred>;
}
