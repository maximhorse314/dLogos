import type { ReactNode } from "react";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { Bone, skeletonId, skeletonTarget } from "@/app/_shared/primitives/SectionSkeleton";
import type { PodcastEvent } from "@/constants/podcastEvents";
import { SITE_URL } from "@/lib/seo";

/**
 * The host's live view of one event's form: questions first, newest on top,
 * refreshed every 10 seconds. Rendered by `<event path>/responses`. Only dLogos admins and the show's podcast
 * managers (`podcast_managers`, added in the Admin Hub) see it; the identity is
 * the verified `dlogos_user` cookie, read by the page's viewer hole on the server (`responsesHoles.tsx`).
 * It holds emails, so it is never cached or indexed. The frame is static; the heading is the event's,
 * on the show's gate (`head`); the responses are `children`, the viewer hole, so the saved page keeps
 * the frame, the heading and the list's skeleton.
 */

export const EVENT_RESPONSES_METADATA = { title: "Event responses", robots: { index: false, follow: false } };

export function EventResponsesFrame({ head, children }: { head: ReactNode; children: ReactNode }) {
  return (
    <div className="min-h-screen bg-white text-dld-text dark:bg-[#0e0b16]" data-event-page="">
      <main className="mx-auto max-w-3xl px-4 pb-16 pt-8 sm:px-6 sm:pt-10">
        {head}
        <div className="mt-6" {...skeletonTarget("event-responses")}>
          {children}
        </div>
      </main>
    </div>
  );
}

/** The event's title, "Responses" and the form's link. */
export function EventResponsesHeading({ event }: { event: PodcastEvent }) {
  return (
    <div {...skeletonTarget("event-responses-head")}>
      <p className="text-[14px] font-medium text-dld-goldInk">{event.title}</p>
      <h1 className="mt-1 font-author text-[28px] font-medium leading-tight">Responses</h1>
      <p className="mt-1 text-[14px] text-dld-textMute">
        The form:{" "}
        <SiteLink href={event.shortPath} className="underline underline-offset-2 hover:text-dld-text">
          {SITE_URL.replace(/^https?:\/\//, "")}
          {event.shortPath}
        </SiteLink>
      </p>
    </div>
  );
}

/** The heading while the gate reads: its three lines at the event's height (`--ev-rh-*`, `EventFit`). */
export function ResponsesHeadSkeleton() {
  return (
    <div className="h-[var(--ev-rh-m,85px)] sm:h-[var(--ev-rh-d,85px)]" {...skeletonId("event-responses-head")}>
      <Bone className="h-4 w-48 rounded-full" />
      <Bone className="mt-2 h-8 w-40 rounded-full" />
      <Bone className="mt-2 h-4 w-56 rounded-full" />
    </div>
  );
}

/**
 * The responses while the viewer hole reads: the count line, the tabs and the cards, at the answer's height
 * (`--ev-rb-*`, which every answer of the hole streams beside its body, `responsesFit.ts`); the list's 572 px by
 * default. The cards are one striped bone, so any height is filled.
 */
export function ResponsesSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading responses"
      className="flex h-[var(--ev-rb-m,572px)] flex-col overflow-hidden sm:h-[var(--ev-rb-d,572px)]"
      {...skeletonId("event-responses")}
    >
      <Bone className="h-5 w-3/4 shrink-0 rounded-full" />
      <Bone className="mt-4 h-8 w-64 shrink-0 rounded-full" />
      <div className="mt-5 min-h-0 flex-1 animate-pulse rounded-2xl bg-[repeating-linear-gradient(to_bottom,rgb(52_34_73/0.07)_0_112px,transparent_112px_124px)] dark:bg-[repeating-linear-gradient(to_bottom,rgb(255_255_255/0.06)_0_112px,transparent_112px_124px)]" />
    </div>
  );
}
