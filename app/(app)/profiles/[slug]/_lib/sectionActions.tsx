"use server";

import { z } from "zod";
import { guard } from "@/lib/guard";
import { SWAP_MAX, SwapState } from "@/app/_shared/lib/swapState";
import { VoicesBody, parseVoicesState } from "@/app/_shared/sections/voices";
import { BoardBody, parseBoardState } from "../_components/sections/BoardSection";
import { MEDIA_PAGE_SIZE, mediaSubject } from "../_components/sections/SpeakerSections";
import { FanActivityBody, FanActivityPages } from "../_components/fan/FanActivity";
import { ACTIVITY_LINK_MAX_PAGE } from "./loaders/fan";
import type { ProfilePageModel } from "./pageModel";
import { loadRequestModel, type SectionTarget } from "./requestModel";
import { readPageViewer } from "@/app/_shared/lib/viewer/session";
import { ViewerHoles } from "@/app/_shared/lib/viewer/slots";
import { profileViewerHoles } from "./viewerHoles";

/**
 * THE SECTION BODIES' SERVER ACTIONS — what `SwapRegion` calls for a new tab,
 * sort or page. Each renders the section's own server body for one state; only
 * that state's rows are read and sent. Each is `guard`ed (the route's swap limit,
 * the bound target and the client's state through `Swap`); each action then
 * clamps the state's values, and every gate is re-decided by `loadRequestModel`.
 * The bodies are the cached ones with their viewer holes; the fan activity body
 * reads whether the viewer is the owner (its empty-state copy). Null for a
 * refused request, a profile that no longer exists, or a body asked of the other view.
 */

type State = Record<string, unknown>;

/** The bound target and the client's state, as every body action takes them. */
const Swap = z.object({
  target: z.object({ slug: z.string().min(1).max(200), view: z.enum(["speaker", "fan"]) }),
  state: SwapState,
});

/** Every body action's guard: the route's swap limit, the bound target and the client's state. */
const SWAP = { schema: Swap, limit: { key: "profile-swap", max: SWAP_MAX } };

/** The guarded swap's input; null when refused (over the limit, a malformed target or state). */
const inputOf = ({ input }: { input: z.infer<typeof Swap> }) => input;
const refused = () => null;

async function render(
  target: SectionTarget,
  view: ProfilePageModel["view"],
  body: (model: ProfilePageModel) => React.ReactNode | Promise<React.ReactNode>,
): Promise<React.ReactNode> {
  const model = await loadRequestModel(target);
  if (!model || model.view !== view) return null;
  // The body's viewer slots (Vote / Shape / Rally) render for this viewer, as on the page.
  const route = Promise.resolve({ slug: target.slug, view: target.view });
  return <ViewerHoles render={profileViewerHoles(route)}>{await body(model)}</ViewerHoles>;
}

export async function loadBoardBody(target: SectionTarget, state: string) {
  const swap = await guard({ target, state }, SWAP).then(inputOf, refused);
  if (!swap) return null;
  return render(swap.target, "speaker", (model) => BoardBody({ model, ...parseBoardState(swap.state) }));
}

export async function loadMediaBody(target: SectionTarget, state: string) {
  const swap = await guard({ target, state }, SWAP).then(inputOf, refused);
  if (!swap) return null;
  const s: State = swap.state;
  return render(swap.target, "speaker", (model) =>
    VoicesBody({
      subject: mediaSubject(model),
      url: model,
      sectionId: "voices",
      ...parseVoicesState(s),
      pageSize: MEDIA_PAGE_SIZE,
      logPage: "profile",
      cached: true,
    }),
  );
}

export async function loadFanActivityBody(target: SectionTarget, state: string) {
  const swap = await guard({ target, state }, SWAP).then(inputOf, refused);
  if (!swap) return null;
  const tab = swap.state.tab === "comments" ? "comments" : "activity";
  return render(swap.target, "fan", async (model) => FanActivityBody({ model, owner: (await readPageViewer())?.profileId === model.profile.id, tab }));
}

/** The activity tab's "Show more" (`ActivityMore`): pages `from`..`to`, from 2. One page per
 *  click, with no last page; a span of pages (a `?activity_page=` arrival) stops at
 *  `ACTIVITY_LINK_MAX_PAGE`. Null for anything else. */
export async function loadFanActivityPages(target: SectionTarget, state: string) {
  const swap = await guard({ target, state }, SWAP).then(inputOf, refused);
  if (!swap) return null;
  const from = Math.floor(Number(swap.state.from));
  let to = Math.floor(Number(swap.state.to));
  if (!Number.isFinite(from) || !Number.isFinite(to) || from < 2 || to < from) return null;
  if (to > from) to = Math.max(from, Math.min(to, ACTIVITY_LINK_MAX_PAGE));
  return render(swap.target, "fan", (model) => FanActivityPages({ model, from, to }));
}
