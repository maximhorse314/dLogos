import { ShowArtwork } from "@/app/_shared/primitives/avatars";
import { SECTION_CONTAINER } from "@/app/_shared/primitives/SectionFrame";
import type { PodcastEvent } from "@/constants/podcastEvents";
import { EventWhen } from "./EventWhen";
import { PanelModalButton } from "./PanelModalButton";
import { PanelSpeakerStack } from "./PanelSpeakerStack";

/**
 * A podcast event's banner under the podcast page's hero: one slim row whose
 * button opens the event's form in a modal, so the page keeps its space. The
 * full form also lives on the event's own page. `page.tsx` mounts it for the
 * show's next event (`nextPodcastEvent`), so the banner moves on by itself once
 * an event is over.
 */
export function PanelWidget({ event, slug, podcastArt }: { event: PodcastEvent; slug: string; podcastArt?: string | null }) {
  const art = event.art ?? podcastArt;
  return (
    <section id="panel" data-section-ref-key="panel" className="border-t border-gray-200 dark:border-white/10">
      <div className={`${SECTION_CONTAINER} py-4 sm:py-6`}>
        <div className="flex flex-col gap-4 rounded-2xl border border-dld-rule/15 bg-dld-surface p-4 sm:flex-row sm:items-center sm:gap-5 sm:p-5">
          <div className="flex min-w-0 items-center gap-4">
            <ShowArtwork
              name={event.showName}
              src={art}
              alt={event.artAlt}
              width={64}
              className="h-14 w-14 flex-shrink-0 rounded-xl border border-dld-rule/10 sm:h-16 sm:w-16"
            />
            <div className="min-w-0">
              <p className="text-[13px] font-medium text-dld-goldInk">{event.kicker}</p>
              <p className="mt-0.5 font-author text-[18px] font-medium leading-tight text-dld-text">{event.title}</p>
              <p className="mt-1 text-[14px] text-dld-textSoft">
                <EventWhen event={event} />
              </p>
            </div>
          </div>
          <div className="flex flex-col gap-3 sm:ml-auto sm:flex-shrink-0 sm:flex-row sm:items-center sm:gap-5">
            <PanelSpeakerStack people={event.onStage} />
            <PanelModalButton event={event} podcastSlug={slug} podcastArt={podcastArt} />
          </div>
        </div>
      </div>
    </section>
  );
}
