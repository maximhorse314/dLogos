"use server";

import { z } from "zod";
import { guard, toEnvelope } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { getPodcastGate } from "@/services/podcasts";
import { VoicesBody, parseVoicesState } from "@/app/_shared/sections/voices";
import { HIGHLIGHTS_PAGE_SIZE, highlightsSubject } from "../_components/sections/HighlightsSection";
import { LeaderboardBody, parseLeaderboardState } from "../_components/sections/LeaderboardSection";
import { EpisodesBody, MAX_EPISODES_PAGE } from "../_components/sections/EpisodesSection";
import { topicsBodyProps } from "../_components/sections/TopicsSection";
import { ShapeSectionBody, parseShapeState } from "@/app/_shared/sections/shape";
import { buildPodcastPageModel, type PodcastPageModel } from "./pageModel";
import { toPodcast } from "./loaders";
import type { SectionTarget } from "./requestModel";
import { readPageViewer } from "@/app/_shared/lib/viewer/session";
import { ViewerHoles } from "@/app/_shared/lib/viewer/slots";
import { podcastViewerHoles } from "./viewerHoles";

/**
 * THE SECTION BODIES' SERVER ACTIONS: what `SwapRegion` calls for a new tab, sort or page. Each is
 * `guard` (a per-IP limit, the bound slug and the state string) → the show re-read through
 * `services/podcasts` `getPodcastGate` (so every gate is decided now, on the server) → the section's
 * own server body for one state; only that state's rows are read and sent. The state is parsed and
 * clamped by the section. Topics read the viewer (own rows, upvotes); the other bodies are the cached
 * ones, with their viewer holes. Null for bad input, a refused request or a show that no longer exists.
 */

type State = Record<string, unknown>;

const BODY = {
  schema: z.object({ slug: z.string().trim().min(1).max(200), state: z.string().max(2000) }),
  limit: { key: "podcast-section-swap", max: 120 },
};

/** The bound target and the requested state, as `guard` takes them. */
const bodyInput = (target: SectionTarget, state: string) => ({ slug: target?.slug, state });

async function render(
  input: { slug: string; state: string },
  body: (model: PodcastPageModel, s: State) => React.ReactNode | Promise<React.ReactNode>,
): Promise<React.ReactNode> {
  let parsed: State;
  try {
    parsed = JSON.parse(input.state) ?? {};
  } catch {
    return null;
  }
  const { data: gate } = await callService(getPodcastGate, { slug: input.slug });
  if (!gate) return null;
  const model = buildPodcastPageModel({ podcast: toPodcast({ ...gate }), routeSlug: input.slug });
  // The body's viewer slots (Voted, hearts) render for this viewer, as on the page.
  return <ViewerHoles render={podcastViewerHoles(input.slug)}>{await body(model, parsed)}</ViewerHoles>;
}

/** A refused or failed swap renders nothing (the region keeps its body); anything unexpected is reported. */
function nothing(error: unknown): null {
  toEnvelope(error);
  return null;
}

export async function loadHighlightsBody(target: SectionTarget, state: string) {
  try {
    const { input } = await guard(bodyInput(target, state), BODY);
    return await render(input, (model, s) =>
      VoicesBody({ subject: highlightsSubject(model), url: model, sectionId: "voices", ...parseVoicesState(s), pageSize: HIGHLIGHTS_PAGE_SIZE, logPage: "podcast", cached: true }),
    );
  } catch (error) {
    return nothing(error);
  }
}

export async function loadLeaderboardBody(target: SectionTarget, state: string) {
  try {
    const { input } = await guard(bodyInput(target, state), BODY);
    return await render(input, (model, s) => LeaderboardBody({ model, ...parseLeaderboardState(s) }));
  } catch (error) {
    return nothing(error);
  }
}

export async function loadEpisodesBody(target: SectionTarget, state: string) {
  try {
    const { input } = await guard(bodyInput(target, state), BODY);
    return await render(input, (model, s) => {
      const page = Math.floor(Number(s.page));
      return EpisodesBody({ model, page: Number.isFinite(page) && page > 0 ? Math.min(page, MAX_EPISODES_PAGE) : 1 });
    });
  } catch (error) {
    return nothing(error);
  }
}

export async function loadTopicsBody(target: SectionTarget, state: string) {
  try {
    const { input } = await guard(bodyInput(target, state), BODY);
    return await render(input, async (model, s) => ShapeSectionBody({ ...topicsBodyProps(model, (await readPageViewer())?.profileId ?? null), ...parseShapeState(s) }));
  } catch (error) {
    return nothing(error);
  }
}
