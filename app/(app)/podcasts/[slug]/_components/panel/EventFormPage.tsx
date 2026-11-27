import type { Metadata } from "next";
import type { ReactNode } from "react";
import { SITE_URL } from "@/lib/seo";
import { SITE_OPEN_GRAPH } from "@/app/_shared/lib/metadata";
import { GoldRingAvatar, ShowArtwork } from "@/app/_shared/primitives/avatars";
import { skeletonTarget } from "@/app/_shared/primitives/SectionSkeleton";
import type { PodcastEvent } from "@/constants/podcastEvents";
import { EventWhen } from "./EventWhen";

/**
 * A podcast event's form on its own page, the page its link and QR code open:
 * the event's art, title and date, who is on stage, then the form. Rendered by
 * `/podcasts/<slug>/live` (the panel's address) and `/podcasts/<slug>/events/<key>`.
 * Not indexed: each is one event's page. Everything on it comes from the event
 * constant, so the saved page holds all of it, the form included (`eventRoutes.tsx`).
 */

export function eventFormMetadata(event: PodcastEvent, slug: string): Metadata {
  const title = `${event.askHeading} · ${event.title}`;
  const description = `${event.askHeading}, and tell ${event.showName} how you'd like to work with the show.`;
  const url = `${SITE_URL}/podcasts/${slug}/${event.path}`;
  const images = event.art ? [`${SITE_URL}${event.art}`] : undefined;
  return {
    title,
    description,
    alternates: { canonical: url },
    robots: { index: false, follow: false },
    openGraph: { ...SITE_OPEN_GRAPH, type: "website", url, title, description, ...(images ? { images } : {}) },
    twitter: { card: "summary", title, description, ...(images ? { images } : {}) },
  };
}

export function EventFormPage({ event, form }: { event: PodcastEvent; form: ReactNode }) {
  return (
    <div className="min-h-screen bg-white text-dld-text dark:bg-[#0e0b16]" data-event-page="">
      <main className="mx-auto max-w-2xl px-4 pb-16 pt-8 sm:px-6 sm:pt-12">
        <header className="flex items-start gap-4 sm:gap-5" {...skeletonTarget("event-header")}>
          <ShowArtwork
            name={event.showName}
            src={event.art}
            alt={event.artAlt}
            width={112}
            priority
            className="h-20 w-20 flex-shrink-0 rounded-2xl border border-dld-rule/10 sm:h-28 sm:w-28"
          />
          <div className="min-w-0">
            <p className="text-[14px] font-medium text-dld-goldInk">{event.kicker}</p>
            <h1 className="mt-1 font-author text-[26px] font-medium leading-tight sm:text-[34px]">{event.title}</h1>
            <p className="mt-1.5 text-[15px] text-dld-textSoft">
              <EventWhen event={event} placeOnNewLine />
            </p>
          </div>
        </header>

        <section aria-label="On stage" className="mt-6 rounded-2xl border border-dld-rule/10 px-4 py-4 sm:px-5" {...skeletonTarget("event-stage")}>
          <ul className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
            {event.onStage.map((p) => (
              <li key={p.name} className="flex items-center gap-3">
                <GoldRingAvatar name={p.name} imageUrl={p.photo} size="lg" />
                <div className="min-w-0 leading-snug">
                  <p className="text-[15px] font-medium">{p.name}</p>
                  <p className="text-[13px] text-dld-textMute">{p.role}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <div className="mt-8" {...skeletonTarget("event-form")}>
          {form}
        </div>
      </main>
    </div>
  );
}
