"use server";

import { z } from "zod";
import { guard } from "@/lib/guard";
import { SWAP_MAX } from "@/app/_shared/lib/swapState";
import { pickerPairOf, pickerRail, showMark, speakerMark } from "../_components/VoteStep";
import type { PickerMarks, PickerPair, PickerRail } from "../_components/islands/PickerStage";
import { loadShow, loadShowRail, loadSpeaker, loadSpeakerRail } from "./data";
import { queryOf } from "./flow";
import { parseFlowUrl } from "./state";

/**
 * THE PICKER'S READS FOR THE URL'S STATE. The picker is built at deploy with nothing picked
 * (`BuiltPicker`); `PickerStage` applies the URL in the browser and asks these only for what the
 * built picker does not hold (docs/routes/nominate.md, "The picker applies the URL in the browser"):
 *
 * - `loadPickerRail`: a rail for a tab, category, search or page the build did not render
 *   (rankings deploy tier, search content tier).
 * - `loadPickerMarks`: a socket's mark for a slug that is in no list on screen (entity tier), for a
 *   URL naming one side only.
 * - `loadPickerPair`: for a URL naming both sides, the pair's live part (the payoff's count and
 *   faces), the server's pledge offer (C1), the layout rail's facts and both sides' marks, resolved
 *   as the page resolves them (`pickerPairOf`): one action, since Server Actions run one at a time.
 *
 * On the flow's `/nominate` the URL the page is served for needs none of them for its pair: the
 * page's holes answer it (`PickerHoles.tsx`, the same `pickerPairOf`) and seed these reads.
 *
 * The browser sends the picker's own query (or slugs); it is parsed and clamped here
 * (`parseFlowUrl`), so it is trusted no further than naming a state. `guard`: the schema and a
 * rate limit per IP; a refused request answers null, which the picker shows as a failed read.
 */

const Query = z.string().max(2000);
const Slug = z.string().max(300).nullable();

export async function loadPickerRail(side: "speaker" | "show", query: string, hero: boolean): Promise<PickerRail | null> {
  const input = z.object({ side: z.enum(["speaker", "show"]), query: Query, hero: z.boolean() });
  const guarded = await guard({ side, query, hero }, { schema: input, limit: { key: "nominate-picker-rail", max: SWAP_MAX } }).catch(() => null);
  if (!guarded) return null;
  const state = parseFlowUrl(new URLSearchParams(guarded.input.query), "vote");
  const read = guarded.input.side === "speaker" ? await loadSpeakerRail(state.speakerRail) : await loadShowRail(state.showRail);
  return pickerRail(guarded.input.side, state, read, guarded.input.hero);
}

export async function loadPickerMarks(guest: string | null, podcast: string | null): Promise<PickerMarks | null> {
  const input = z.object({ guest: Slug, podcast: Slug });
  const guarded = await guard({ guest, podcast }, { schema: input, limit: { key: "nominate-picker-marks", max: SWAP_MAX } }).catch(() => null);
  if (!guarded) return null;
  const [speaker, show] = await Promise.all([
    guarded.input.guest ? loadSpeaker(guarded.input.guest) : null,
    guarded.input.podcast ? loadShow(guarded.input.podcast) : null,
  ]);
  return { speaker: speaker ? speakerMark(speaker) : null, show: show ? showMark(show) : null };
}

export async function loadPickerPair(query: string): Promise<PickerPair | null> {
  const guarded = await guard({ query }, { schema: z.object({ query: Query }), limit: { key: "nominate-picker-pair", max: SWAP_MAX } }).catch(() => null);
  if (!guarded) return null;
  return pickerPairOf(await queryOf(Object.fromEntries(new URLSearchParams(guarded.input.query))));
}
