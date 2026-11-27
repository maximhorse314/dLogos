import { Suspense } from "react";
import type { Metadata } from "next";
import { EventFitHole, EventFormRegion, EventFormSkeleton, eventFormRouteMetadata, type EventRouteProps } from "../../_components/panel/eventRoutes";
import { SAVED_PAGES } from "@/app/_shared/lib/savedPages";

/**
 * A podcast event's question form (`constants/podcastEvents.ts`), the address
 * its short link sends people to. Only an event of this show, at this address,
 * renders; anything else is a 404.
 */

type RouteProps = Pick<EventRouteProps<{ slug: string; eventKey: string }>, "params">;

export async function generateMetadata({ params }: RouteProps): Promise<Metadata> {
  const p = await params;
  return eventFormRouteMetadata(p.slug, `events/${p.eventKey}`);
}

/** One saved address per route turns on saved pages for the rest (docs/playbooks/caching.md §4). */
export function generateStaticParams() {
  return SAVED_PAGES.namedEvent.params();
}

export default function PodcastEventPage({ params }: RouteProps) {
  const route = params.then((p) => ({ slug: p.slug, path: `events/${p.eventKey}` }));
  return (
    <>
      <EventFitHole route={route} />
      <Suspense fallback={<EventFormSkeleton />}>
        <EventFormRegion route={route} />
      </Suspense>
    </>
  );
}
