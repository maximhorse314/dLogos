import { notFound } from "next/navigation";
import { catalystHeadOf, catalystModel, catalystOthersSlot, catalystRequestOf } from "../_lib/render";
import { CatalystHero } from "./CatalystView";

/**
 * THE CATALYST PAGE'S REGIONS, for a visitor (docs/playbooks/page.md §2): each awaits the route's
 * params and query inside its own boundary, then only the read it renders. Both reads start together
 * (`catalystHeadOf` starts the wave), so the list never waits for the hero and the hero never waits
 * for the list's counts.
 */

type Params = Promise<{ identifier: string }>;
type Search = Promise<Record<string, string | string[] | undefined>>;

/**
 * The card, its words, the action and the fine print, from the head read; the "Also from" list is a
 * nested boundary sized by the head's count of it (only once the hero is in, so it never moves it).
 */
export async function CatalystHeroRegion({ params, searchParams }: { params: Params; searchParams: Search }) {
  const [{ identifier }, query] = await Promise.all([params, searchParams]);
  const req = catalystRequestOf(identifier, query);
  const head = await catalystHeadOf(req);
  // Nothing at this address (an admin making a card gets it from the page's viewer hole, which answers first).
  if (!head) notFound();
  const model = catalystModel(req, head, null);
  return <CatalystHero head={head} model={model} others={catalystOthersSlot(req, head, model.firstName)} />;
}
