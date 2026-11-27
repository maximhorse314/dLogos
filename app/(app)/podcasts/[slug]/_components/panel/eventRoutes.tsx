import { Suspense } from "react";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { podcastEventAtPath, type PodcastEvent } from "@/constants/podcastEvents";
import { Bone, skeletonId } from "@/app/_shared/primitives/SectionSkeleton";
import { ViewerHoles, ViewerSlot } from "@/app/_shared/lib/viewer/slots";
import { SkeletonFitStyle } from "@/app/_shared/lib/skeletonFit";
import { loadPodcast } from "../../_lib/loaders";
import { EVENT_FIT_ID, EVENT_FIT_ROOT, eventFitVars } from "./eventFit";
import { EventFormPage, eventFormMetadata } from "./EventFormPage";
import { EVENT_RESPONSES_METADATA, EventResponsesFrame, EventResponsesHeading, ResponsesHeadSkeleton, ResponsesSkeleton } from "./EventResponsesPage";
import { EventResponsesBody } from "./EventResponsesBody";
import { PanelFormOnPage } from "./PanelForm";
import { eventResponsesViewerHoles } from "./responsesHoles";

/**
 * The four event routes (`live`, `events/<key>`, and each one's `/responses`) share this: the
 * address's event (`constants/podcastEvents.ts`), checked by `generateMetadata` so a wrong address is
 * a real 404, and the region each page renders inside its own `<Suspense>` with a skeleton of its
 * final size. The page frames are synchronous (docs/playbooks/page.md §2).
 *
 * The form pages read no row: the event is a constant, its art is the event's, and the submit finds
 * the show by the slug; the form reads `?preview=` in the browser, so the saved page holds the whole
 * page. The responses pages gate on the show's cached row (one statement by the slug); the responses'
 * viewer hole reads `?view=` beside the heading in a static frame, so its read starts with the gate,
 * not after it. Waves and reveal order: `services/__tests__/pglite/eventWaves.pglite.ts`,
 * `eventReveal.pglite.ts` (docs/routes/events.md).
 */

export type EventRouteQuery = Record<string, string | string[] | undefined>;
export type EventRouteProps<P> = { params: Promise<P>; searchParams: Promise<EventRouteQuery> };
export type Route = Promise<{ slug: string; path: string }>;

/** The address's event, else a 404 (no read). */
function eventAt(slug: string, path: string): PodcastEvent {
  const event = podcastEventAtPath(slug, path);
  if (!event) notFound();
  return event;
}

async function gate(slug: string, path: string): Promise<{ event: PodcastEvent; podcast: NonNullable<Awaited<ReturnType<typeof loadPodcast>>> }> {
  const event = eventAt(slug, path);
  const podcast = await loadPodcast(slug);
  if (!podcast) notFound();
  return { event, podcast };
}

export function eventFormRouteMetadata(slug: string, path: string): Metadata {
  return eventFormMetadata(eventAt(slug, path), slug);
}

export async function eventResponsesRouteMetadata(slug: string, path: string): Promise<Metadata> {
  await gate(slug, path);
  return EVENT_RESPONSES_METADATA;
}

export async function EventFormRegion({ route }: { route: Route }) {
  const { slug, path } = await route;
  const event = eventAt(slug, path);
  return <EventFormPage event={event} form={<PanelFormOnPage event={event} podcastSlug={slug} />} />;
}

/**
 * A responses page: the static frame, the heading on the gate (its own boundary), and the responses, one
 * viewer hole (`responsesHoles.tsx`) that reads the session and `?view=` and starts the list beside the
 * gate. Signed out, the hole keeps its default: the sign-in box.
 */
export function EventResponsesRoute({ route, searchParams }: { route: Route; searchParams: Promise<EventRouteQuery> }) {
  return (
    <ViewerHoles render={eventResponsesViewerHoles(route, searchParams)}>
      <EventResponsesFrame
        head={
          <Suspense fallback={<ResponsesHeadSkeleton />}>
            <EventResponsesHead route={route} />
          </Suspense>
        }
      >
        <ViewerSlot id="responses" pending={<ResponsesSkeleton />}>
          <SignedOutResponses route={route} />
        </ViewerSlot>
      </EventResponsesFrame>
    </ViewerHoles>
  );
}

/** The heading: `params` and the gate only, so the saved page holds it. */
async function EventResponsesHead({ route }: { route: Route }) {
  const { slug, path } = await route;
  const { event } = await gate(slug, path);
  return <EventResponsesHeading event={event} />;
}

/** The responses hole's default, for a visitor with no session: the sign-in box. */
async function SignedOutResponses({ route }: { route: Route }) {
  const { slug, path } = await route;
  const { event, podcast } = await gate(slug, path);
  return <EventResponsesBody event={event} podcast={podcast} slug={slug} view="questions" viewerEmail={null} state={{ kind: "denied" }} />;
}

/**
 * The skeletons' fit for this address's event (`eventFit.ts`): a `<style>` from the route's params
 * and the event constant, no read, so the saved page carries it and elsewhere it lands before the gate.
 */
async function EventFit({ route }: { route: Route }) {
  const { slug, path } = await route;
  const event = podcastEventAtPath(slug, path);
  return event ? <SkeletonFitStyle root={EVENT_FIT_ROOT} id={EVENT_FIT_ID} vars={eventFitVars(event)} /> : null;
}

/** Each event page renders this beside its region. */
export function EventFitHole({ route }: { route: Route }) {
  return (
    // No fallback: a <style> takes no space (noSpaceBoundaries.ts).
    <Suspense>
      <EventFit route={route} />
    </Suspense>
  );
}

/** The form's box in the page skeleton: the event's height (`--ev-fm-*`), the live panel's by default. */
function FormSkeleton() {
  return (
    <div {...skeletonId("event-form")}>
      <Bone className="h-[var(--ev-fm-m,1027px)] w-full rounded-2xl sm:h-[var(--ev-fm-d,857.5px)]" />
    </div>
  );
}

/** The form page's frame while the gate reads: art and title, the on-stage card, the form. */
export function EventFormSkeleton() {
  return (
    <div className="min-h-screen bg-white dark:bg-[#0e0b16]" aria-busy="true" aria-label="Loading the event" data-event-page="">
      <main className="mx-auto max-w-2xl px-4 pb-16 pt-8 sm:px-6 sm:pt-12">
        {/* Each part's height is the event's (`EventFit`); the defaults are the live panel's. */}
        <div className="flex min-h-[var(--ev-hd-m,141px)] items-start gap-4 sm:min-h-[var(--ev-hd-d,161px)] sm:gap-5" {...skeletonId("event-header")}>
          <Bone className="h-20 w-20 flex-shrink-0 rounded-2xl sm:h-28 sm:w-28" />
          <div className="min-w-0 flex-1">
            <Bone className="h-4 w-32 rounded-full" />
            <Bone className="mt-2 h-8 w-4/5 rounded-full sm:h-10" />
            <Bone className="mt-2 h-4 w-2/3 rounded-full" />
          </div>
        </div>
        <div className="mt-6" {...skeletonId("event-stage")}>
          <Bone className="h-[var(--ev-st-m,346.4px)] w-full rounded-2xl sm:h-[var(--ev-st-d,218.4px)]" />
        </div>
        <div className="mt-8">
          <FormSkeleton />
        </div>
      </main>
    </div>
  );
}
