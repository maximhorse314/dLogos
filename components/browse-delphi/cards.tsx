import Link from "next/link";
import s from "@/components/explore-delphi/explore.module.css";
import { PersonMark, ShowMark } from "@/components/explore-delphi/Marks";
import { formatCount, plural, formatFollowers } from "./browseLogic";
import type { BrowsePodcast, BrowseSpeaker } from "./types";

/**
 * Grid cards for the browse pages — the explore grid-card grammar (whole-card
 * overlay link, actions above it on their own z layer) with the object's mark
 * leading. The primary action opens the engage modal seeded with this object;
 * the caller owns that wiring so the cards stay presentation-only.
 */

export function PodcastGridCard({
  pod,
  onNominate,
}: {
  pod: BrowsePodcast;
  onNominate: () => void;
}) {
  return (
    <article className={s.browsePodCard}>
      <Link
        href={pod.href}
        className={s.cardLink}
        aria-label={`${pod.name} — open the podcast page`}
      />
      <ShowMark name={pod.name} image={pod.image} />
      <h3 className={s.nomName}>{pod.name}</h3>
      {pod.countsKnown !== false && (
        <div className={s.podFact}>
          {formatCount(pod.nominations)} {plural("nomination", pod.nominations)} ·{" "}
          {formatCount(pod.votes)} {plural("vote", pod.votes)}
        </div>
      )}
      <div className={s.nomActions}>
        <button type="button" className={s.browseCta} onClick={onNominate}>
          Nominate a guest
        </button>
        <Link href={pod.href} className={s.viewLink}>
          View show →
        </Link>
      </div>
    </article>
  );
}

export function SpeakerGridCard({
  speaker,
  onNominate,
}: {
  speaker: BrowseSpeaker;
  onNominate: () => void;
}) {
  return (
    <article className={s.browseSpkCard}>
      <Link
        href={speaker.href}
        className={s.cardLink}
        aria-label={`${speaker.name} — open the speaker profile`}
      />
      <PersonMark name={speaker.name} image={speaker.image} />
      <h3 className={s.nomName}>{speaker.name}</h3>
      {speaker.countsKnown === false ? (
        // Search returns identity, not vote counts. Followers IS returned, so it
        // stands alone rather than the row disappearing entirely.
        speaker.followers > 0 && (
          <div className={s.podFact}>{formatFollowers(speaker.followers)} followers</div>
        )
      ) : (
        <div className={s.podFact}>
          {formatCount(speaker.votes)} {plural("vote", speaker.votes)}
          {speaker.followers > 0 ? ` · ${formatFollowers(speaker.followers)} followers` : ""}
        </div>
      )}
      {speaker.votes7d > 0 && (
        <div className={s.browseUp}>
          {formatCount(speaker.votes7d)} {plural("vote", speaker.votes7d)} this week
        </div>
      )}
      <div className={s.nomActions}>
        <button type="button" className={s.browseCta} onClick={onNominate}>
          Nominate them
        </button>
        <Link href={speaker.href} className={s.viewLink}>
          View profile →
        </Link>
      </div>
    </article>
  );
}
