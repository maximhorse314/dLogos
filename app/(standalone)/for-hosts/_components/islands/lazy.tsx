"use client";

import dynamic from "next/dynamic";
import type { ComponentProps } from "react";
import { Deferred } from "@/app/_shared/islands/Deferred";
import s from "../shows.module.css";

/*
 * The page's canvases, loaded late through `Deferred` (docs/playbooks/page.md §7): the server
 * renders the empty canvas (the same box), and the island's code is a separate chunk fetched
 * as its region nears the viewport (the hero: right after hydration; measured, waiting for `load`
 * cost more blocking time than it saved).
 */

const HeroFieldLive = dynamic(() => import("./HeroField").then((m) => m.HeroField));
const CloseFieldLive = dynamic(() => import("./CloseField").then((m) => m.CloseField));

export function LazyHeroField(props: ComponentProps<typeof HeroFieldLive>) {
  return (
    <Deferred live={<HeroFieldLive {...props} />}>
      <canvas className={s.heroCanvas} aria-hidden="true" />
    </Deferred>
  );
}

export function LazyCloseField(props: ComponentProps<typeof CloseFieldLive>) {
  return (
    <Deferred live={<CloseFieldLive {...props} />}>
      <canvas className={s.fieldCanvas} aria-hidden="true" />
    </Deferred>
  );
}
