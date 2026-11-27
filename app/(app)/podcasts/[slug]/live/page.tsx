import { Suspense } from "react";
import type { Metadata } from "next";
import { EventFitHole, EventFormRegion, EventFormSkeleton, eventFormRouteMetadata, type EventRouteProps } from "../_components/panel/eventRoutes";
import { SAVED_PAGES } from "@/app/_shared/lib/savedPages";

/**
 * The Beyond Tomorrow live panel's form, at the address its QR code was printed
 * with (`constants/podcastEvents.ts`, the event whose `path` is `live`). Later
 * events live at `/events/<key>`. A show without one is a 404.
 */

type RouteProps = Pick<EventRouteProps<{ slug: string }>, "params">;

export async function generateMetadata({ params }: RouteProps): Promise<Metadata> {
  const p = await params;
  return eventFormRouteMetadata(p.slug, "live");
}

/** One saved address per route turns on saved pages for the rest (docs/playbooks/caching.md §4). */
export function generateStaticParams() {
  return SAVED_PAGES.liveEvent.params();
}

export default function LiveEventPage({ params }: RouteProps) {
  const route = params.then((p) => ({ slug: p.slug, path: "live" }));
  return (
    <>
      <EventFitHole route={route} />
      <Suspense fallback={<EventFormSkeleton />}>
        <EventFormRegion route={route} />
      </Suspense>
    </>
  );
}
