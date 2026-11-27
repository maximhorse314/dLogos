import type { Metadata } from "next";
import { EventFitHole, EventResponsesRoute, eventResponsesRouteMetadata, type EventRouteProps } from "../../_components/panel/eventRoutes";
import { SAVED_PAGES } from "@/app/_shared/lib/savedPages";

/** The live panel's responses (the event at `live`): see `EventResponsesPage.tsx` for who may open it. */

type RouteProps = EventRouteProps<{ slug: string }>;

export async function generateMetadata({ params }: RouteProps): Promise<Metadata> {
  const p = await params;
  return eventResponsesRouteMetadata(p.slug, "live");
}

/** One saved address per route turns on saved pages for the rest (docs/playbooks/caching.md §4). */
export function generateStaticParams() {
  return SAVED_PAGES.liveEvent.params();
}

export default function LiveEventResponsesPage({ params, searchParams }: RouteProps) {
  const route = params.then((p) => ({ slug: p.slug, path: "live" }));
  return (
    <>
      <EventFitHole route={route} />
      <EventResponsesRoute route={route} searchParams={searchParams} />
    </>
  );
}
