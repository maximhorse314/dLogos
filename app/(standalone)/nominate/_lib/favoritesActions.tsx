"use server";

import type { ReactNode } from "react";
import { z } from "zod";
import { guard } from "@/lib/guard";
import { ViewerFavoritesTiles } from "../_components/VoteStep";
import { loadAccountFavorites } from "./data";
import { queryOf, resolveFlow } from "./flow";
import { routeStepOf } from "./state";

/**
 * THE PICKER'S FAVORITES TAB FOR A SIGNED-IN FAN, loaded in the browser (hint-gated `ViewerSwap`
 * in `pickerRail`): their account favourites ahead of this session's picks. Null keeps the
 * signed-out tab. `href` is the picker's own URL, re-resolved here as the page resolves it.
 *
 * Its own module, apart from the steps' viewer parts (`viewerActions.tsx`): the picker is built
 * into the landing hero too, and whatever the picker imports is in the landing's first load. The
 * steps' parts import the step islands (Pledge's form and its email-code client among them).
 *
 * `guard`: the rate limit (shared with the steps' parts), the signed-in viewer and the schema.
 */
const Input = z.object({ side: z.enum(["speaker", "show"]), href: z.string().min(1).max(2000) });

export async function loadPickerFavorites(side: "speaker" | "show", href: string): Promise<ReactNode> {
  const guarded = await guard({ side, href }, { schema: Input, auth: "viewer", limit: { key: "nominate-viewer-part", max: 120 } }).catch(() => null);
  if (!guarded?.viewer) return null;
  const url = new URL(guarded.input.href, "http://flow.local");
  if (routeStepOf(url.pathname) !== "vote") return null;
  const resolution = await resolveFlow("vote", await queryOf(Object.fromEntries(url.searchParams)));
  if (resolution.kind !== "ok") return null;
  const account = await loadAccountFavorites(guarded.viewer.profile_id);
  const own = guarded.input.side;
  return <ViewerFavoritesTiles side={own} state={resolution.model.state} account={own === "speaker" ? account.speakers : account.shows} />;
}
