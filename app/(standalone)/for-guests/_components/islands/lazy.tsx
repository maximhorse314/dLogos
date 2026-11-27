"use client";

import dynamic from "next/dynamic";
import type { ComponentProps, ReactNode } from "react";
import { Deferred } from "@/app/_shared/islands/Deferred";
import s from "../guests.module.css";

/*
 * The page's secondary islands, loaded late through `Deferred` (docs/playbooks/page.md §7): the
 * server renders each one's first state (`children`, or the empty canvas), and the island's code is
 * a separate chunk fetched as its region nears the viewport (the hero canvas: right after hydration,
 * as a chunk of its own; measured, waiting for `load` cost more blocking time than it saved).
 */

const HeroFieldLive = dynamic(() => import("./HeroField").then((m) => m.HeroField));
const GatherPanelLive = dynamic(() => import("./GatherPanel").then((m) => m.GatherPanel));
const LivePageLive = dynamic(() => import("./LivePage").then((m) => m.LivePage));
const PitchToggleLive = dynamic(() => import("./PitchToggle").then((m) => m.PitchToggle));

export function LazyHeroField(props: ComponentProps<typeof HeroFieldLive>) {
  return (
    <Deferred live={<HeroFieldLive {...props} />}>
      <canvas className={s.heroCanvas} aria-hidden="true" />
    </Deferred>
  );
}

export function LazyGatherPanel({ children }: { children: ReactNode }) {
  return <Deferred live={<GatherPanelLive />}>{children}</Deferred>;
}

export function LazyLivePage({ children, ...props }: ComponentProps<typeof LivePageLive> & { children: ReactNode }) {
  return <Deferred live={<LivePageLive {...props} />}>{children}</Deferred>;
}

export function LazyPitchToggle({ children }: { children: ReactNode }) {
  return <Deferred live={<PitchToggleLive />}>{children}</Deferred>;
}
