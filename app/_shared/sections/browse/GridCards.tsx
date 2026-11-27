import type { ReactNode } from "react";
import s from "@/app/_shared/styles/explore.module.css";
import type { BrowsePodcast, BrowseSpeaker } from "@/lib/browse/types";
import { SiteLink } from "../../primitives/SiteLink";
import { TextBone } from "../../primitives/SectionSkeleton";
import { formatCount, formatFollowers, plural } from "../../lib/browseLogic";
import { PersonMark, ShowMark } from "../nominationCard/Marks";

/**
 * Grid cards for the browse pages (`components/browse-delphi/cards.tsx`, copied): the object's
 * mark leading, then its numbers, then the primary action, a link into the nominate flow seeded
 * with this object (`nominateHref`). Hook-free, so the search results render the same card. On a
 * page built at deploy the numbers are a live hole (`facts`, from `live.tsx`); the fact components
 * below are what the hole and the default path both render.
 */

export function PodcastGridFacts({ nominations, votes }: { nominations: number; votes: number }) {
  return (
    <div className={s.podFact}>
      {formatCount(nominations)} {plural("nomination", nominations)} · {formatCount(votes)} {plural("vote", votes)}
    </div>
  );
}

export function PodcastGridFactsSkeleton() {
  return (
    <div className={s.podFact}>
      <TextBone text="00 nominations · 000 votes" />
    </div>
  );
}

export function PodcastGridCard({ pod, nominateHref, facts }: { pod: BrowsePodcast; nominateHref: string; facts?: ReactNode }) {
  return (
    <article className={s.browsePodCard}>
      <SiteLink href={pod.href} className={s.cardLink} aria-label={`${pod.name} — open the podcast page`} />
      <ShowMark name={pod.name} image={pod.image} />
      <h3 className={s.nomName}>{pod.name}</h3>
      {facts ?? (pod.countsKnown !== false && <PodcastGridFacts nominations={pod.nominations} votes={pod.votes} />)}
      <div className={s.nomActions}>
        <SiteLink href={nominateHref} className={s.browseCta}>
          Nominate a guest
        </SiteLink>
        <SiteLink href={pod.href} className={s.viewLink}>
          View show →
        </SiteLink>
      </div>
    </article>
  );
}

export function SpeakerGridFacts({
  votes,
  votes7d,
  followers,
  countsKnown = true,
}: {
  votes: number;
  votes7d: number;
  followers: number;
  countsKnown?: boolean;
}) {
  return (
    <>
      {!countsKnown ? (
        followers > 0 && <div className={s.podFact}>{formatFollowers(followers)} followers</div>
      ) : (
        <div className={s.podFact}>
          {formatCount(votes)} {plural("vote", votes)}
          {followers > 0 ? ` · ${formatFollowers(followers)} followers` : ""}
        </div>
      )}
      {votes7d > 0 && (
        <div className={s.browseUp}>
          {formatCount(votes7d)} {plural("vote", votes7d)} this week
        </div>
      )}
    </>
  );
}

/** The lines the built card had (a week line only when there was one). */
export function SpeakerGridFactsSkeleton({ weekLine }: { weekLine: boolean }) {
  return (
    <>
      <div className={s.podFact}>
        <TextBone text="000 votes · 0.0K followers" />
      </div>
      {weekLine && (
        <div className={s.browseUp}>
          <TextBone text="00 votes this week" />
        </div>
      )}
    </>
  );
}

export function SpeakerGridCard({ speaker, nominateHref, facts }: { speaker: BrowseSpeaker; nominateHref: string; facts?: ReactNode }) {
  return (
    <article className={s.browseSpkCard}>
      <SiteLink href={speaker.href} className={s.cardLink} aria-label={`${speaker.name} — open the speaker profile`} />
      <PersonMark name={speaker.name} image={speaker.image} />
      <h3 className={s.nomName}>{speaker.name}</h3>
      {facts ?? (
        <SpeakerGridFacts votes={speaker.votes} votes7d={speaker.votes7d} followers={speaker.followers} countsKnown={speaker.countsKnown !== false} />
      )}
      <div className={s.nomActions}>
        <SiteLink href={nominateHref} className={s.browseCta}>
          Nominate them
        </SiteLink>
        <SiteLink href={speaker.href} className={s.viewLink}>
          View profile →
        </SiteLink>
      </div>
    </article>
  );
}
