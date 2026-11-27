import { cache } from "react";
import { inRequestRender, markRenderKind } from "@/app/_shared/lib/renderKind";
import { inWave2, startWave1 } from "@/app/_shared/lib/waves";
import { startOgPage } from "@/app/_shared/share/ogImage";
import { loadPollGate, loadPollLive, loadRelated } from "./loaders";

/** The og chain's page ref for a poll. */
export const pollOgRef = (slug: string) => ({ page: "poll" as const, ids: { poll: slug } });

const start = (read: () => Promise<unknown>) => void read().catch(() => {});

/**
 * TWO WAVES PER REQUEST (docs/playbooks/services.md §4, "Two waves"): every read of the page is keyed by
 * the route's slug and resolves the poll inside its own statement, so none waits for another's answer.
 * Wave 1 is the top of the page: the poll (the gate: the head, the subject line, the card with its saved
 * counts). Wave 2, once it has settled (`inWave2`): its related polls, the og chain's page facts (the
 * head's image) and, on a request render only (an uncached read a prerender started would be aborted),
 * the live counts. The viewer hole starts the viewer's own votes as soon as it has the session, beside
 * the gate (its marks paint the card). Each loader is `cache()`d on the slug, so a region that asks
 * later gets the promise in flight. Starting only: each region handles its read's failure.
 */
export const startPageReads = cache((slug: string): void => {
  // Before any cached read starts: `generateMetadata` may start the wave before the root layout runs.
  markRenderKind();
  start(() => startWave1(() => loadPollGate(slug)));
  start(() => loadRelated(slug));
  start(() => inWave2(() => startOgPage(pollOgRef(slug))));
  if (inRequestRender()) start(() => loadPollLive(slug));
});
