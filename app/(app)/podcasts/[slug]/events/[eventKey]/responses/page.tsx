import type { Metadata } from "next";
import { EventFitHole, EventResponsesRoute, eventResponsesRouteMetadata, type EventRouteProps } from "../../../_components/panel/eventRoutes";
import { SAVED_PAGES } from "@/app/_shared/lib/savedPages";

/** One event's responses (`/events/<key>/responses`): see `EventResponsesPage.tsx` for who may open it. */

type RouteProps = EventRouteProps<{ slug: string; eventKey: string }>;

export async function generateMetadata({ params }: RouteProps): Promise<Metadata> {
  const p = await params;
  return eventResponsesRouteMetadata(p.slug, `events/${p.eventKey}`);
}

/** One saved address per route turns on saved pages for the rest (docs/playbooks/caching.md §4). */
export function generateStaticParams() {
  return SAVED_PAGES.namedEvent.params();
}

export default function PodcastEventResponsesPage({ params, searchParams }: RouteProps) {
  const route = params.then((p) => ({ slug: p.slug, path: `events/${p.eventKey}` }));
  return (
    <>
      <EventFitHole route={route} />
      <EventResponsesRoute route={route} searchParams={searchParams} />
    </>
  );
}
