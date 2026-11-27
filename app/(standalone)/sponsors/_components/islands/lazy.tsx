"use client";

import dynamic from "next/dynamic";
import type { ComponentProps, ReactNode } from "react";
import { Deferred } from "@/app/_shared/islands/Deferred";
import s from "../sponsors.module.css";

/*
 * The page's secondary islands, loaded late through `Deferred` (docs/playbooks/page.md §7): the
 * server renders each one's first state (`children`, or the empty canvas), and the island's code is
 * a separate chunk fetched as its region nears the viewport (the hero canvas: right after hydration,
 * as a chunk of its own; measured, waiting for `load` cost more blocking time than it saved).
 */

const HeroFieldLive = dynamic(() => import("./HeroField").then((m) => m.HeroField));
const PlacementViewerLive = dynamic(() => import("./PlacementViewer").then((m) => m.PlacementViewer));

export function LazyHeroField() {
  return (
    <Deferred live={<HeroFieldLive />}>
      <canvas className={s.heroCanvas} aria-hidden="true" />
    </Deferred>
  );
}

export function LazyPlacementViewer({ children, ...props }: ComponentProps<typeof PlacementViewerLive> & { children: ReactNode }) {
  return <Deferred live={<PlacementViewerLive {...props} />}>{children}</Deferred>;
}
