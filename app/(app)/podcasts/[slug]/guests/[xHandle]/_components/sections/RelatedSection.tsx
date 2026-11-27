import { NomineeAvatar, ShowArtwork } from "@/app/_shared/primitives/avatars";
import { BlinkerArrow } from "@/app/_shared/primitives/BlinkerArrow";
import type { NominationCardData } from "@/lib/nomination/nominationCardData";
import { buildRelatedCards } from "../../_lib/relatedCards";
import type { EntitySectionProps } from "../../_lib/sectionTypes";
import { CarouselRoot, CarouselSlide, CarouselTrack } from "./scrollCarousel";
import s from "./RelatedSection.module.css";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";

/** One arrow element for every card: the RSC payload sends it once and refers to it after. */
const ARROW = <BlinkerArrow size="md" duration={4000} />;

/**
 * "More voices on <podcast>" + "Where else should <guest> appear?" — the
 * server copy of `components/nomination/RelatedNominations.tsx`.
 *
 * The CTA votes inline on the Pages route; here the whole card is the link to
 * that nomination (the original's behaviour without `onVoteClick`), where the
 * vote happens. The card's repeated class strings live in
 * `RelatedSection.module.css`.
 */
export async function RelatedSection({ model }: EntitySectionProps) {
  const discovery = await model.data.discovery();
  const { podcast, nominee } = model.core;
  const { moreVoicesOnPodcast, whereElseShouldAppear } = buildRelatedCards({
    podcast,
    nominee,
    xHandle: model.xHandle,
    discovery,
  });
  if (moreVoicesOnPodcast.length === 0 && whereElseShouldAppear.length === 0) return null;

  return (
    <section
      id="related"
      className="pt-10 sm:pt-16 border-t border-[#342249]/10 dark:border-white/10 space-y-12 scroll-mt-24"
    >
      <RelatedList
        title={
          <>
            More voices on{" "}
            <span className="bg-gradient-to-r from-purple-500 via-purple-600 to-purple-700 bg-clip-text text-transparent">
              {(podcast.name ?? "").trim()}
            </span>
          </>
        }
        nominations={moreVoicesOnPodcast}
      />
      <RelatedList
        title={
          <>
            Where else should{" "}
            <span className="bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 bg-clip-text text-transparent">
              {model.nomineeName.trim()}
            </span>
            {" appear?"}
          </>
        }
        nominations={whereElseShouldAppear}
      />
    </section>
  );
}

/**
 * One list: V3SectionHeader (non-collapsible, custom `titleNode`) around the
 * carousel. Written out rather than via `SectionShell` because the gradient
 * name has to sit INSIDE the <h2>. Same sticky-row structure and hooks.
 */
function RelatedList({ title, nominations }: { title: React.ReactNode; nominations: NominationCardData[] }) {
  if (nominations.length === 0) return null;

  return (
    <div className="relative [overflow-anchor:none] [&_*]:[overflow-anchor:none]" data-sticky-section>
      <div data-sticky-sentinel className="absolute top-0 h-px w-full pointer-events-none" aria-hidden />
      <div
        data-sticky-row
        className="group/hdr sticky top-0 md:top-[calc(var(--shell-top,0px)+47px)] z-20 mb-5 sm:mb-8 data-[stuck=true]:mb-0 sm:data-[stuck=true]:mb-0 data-[stuck=true]:bg-[#fbf6f0] dark:data-[stuck=true]:bg-[#0e0b16] data-[stuck=true]:border-b data-[stuck=true]:border-[#342249]/10 dark:data-[stuck=true]:border-white/10"
      >
        <div className="flex items-center justify-between gap-4 group-data-[stuck=true]/hdr:h-14">
          <div className="flex items-start gap-2.5 sm:gap-3 min-w-0">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="font-author font-[550] text-gray-900 dark:text-white tracking-[-0.015em] leading-[1.15] text-[22px] sm:text-[28px] group-data-[stuck=true]/hdr:text-lg sm:group-data-[stuck=true]/hdr:text-xl">
                  {title}
                </h2>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div data-sticky-spacer aria-hidden />

      {/* The original shows prev/next arrows only past 3 cards; both lists are capped at 3. */}
      <div className="relative">
        <CarouselRoot className="w-full">
          <CarouselTrack className="-ml-4">
            {nominations.map((nomination) => (
              <CarouselSlide key={nomination.id} slideClassName={s.slide}>
                <NominationCard nomination={nomination} />
              </CarouselSlide>
            ))}
          </CarouselTrack>
        </CarouselRoot>
      </div>
    </div>
  );
}

function NominationCard({ nomination }: { nomination: NominationCardData }) {
  const firstName = nomination.speakerName.split(" ")[0];

  return (
    <SiteLink href={nomination.href} className="block h-full snap-start">
      <div className={s.card}>
        <div className={s.body}>
          <div className={s.pair}>
            <div className={s.goldRing}>
              <div className={s.goldInner}>
                <NomineeAvatar src={nomination.speakerImage} name={nomination.speakerName} sizes="52px" />
              </div>
            </div>

            {ARROW}

            <div className={s.podRing}>
              <div className={s.podInner}>
                <ShowArtwork name={nomination.podcastName} src={nomination.podcastImage} alt="" width={52} className="h-full rounded-lg" />
              </div>
            </div>
          </div>

          <h3 className={s.name}>{nomination.speakerName}</h3>

          <p className={s.on}>
            on <span className={s.podName}>{nomination.podcastName}</span>
          </p>

          <div className={s.votes}>
            <span className={s.count}>{nomination.votes.toLocaleString()}</span>
            <span className={s.unit}>{nomination.votes === 1 ? "vote" : "votes"}</span>
          </div>

          {/* A <span>, not the original's <button>: interactive content can't nest in the link.
              It's a flex item, so it lays out exactly like the button did. */}
          <span className={s.cta}>{`Vote for ${firstName}`}</span>
        </div>
      </div>
    </SiteLink>
  );
}
