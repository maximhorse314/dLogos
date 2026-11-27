import Link from "next/link";
import { ChevronUp } from "lucide-react";
import s from "./explore.module.css";
import { PersonMark, ShowMark } from "./Marks";
import { formatCount, plural } from "./exploreLogic";
import type {
  ExplorePodcastCard,
  ExploreQuestionCard,
  ExploreSpeakerCard,
} from "./types";

/**
 * Rail cards — one anatomy per object type: plate-led show, ring-led person,
 * text-led question. The whole card is one link; these are discovery surfaces
 * for objects that are not nominations.
 *
 * A NOMINATION rail card is NOT here any more. It was a compact card with no
 * vote control and no money figures, so the same nomination offered an action
 * in the grid and none in the rail directly beneath it; the rails now render
 * components/nomination/card at its rail scale, exactly as the grid does at its
 * own (see ExploreNominationCard).
 */

export function PodcastRailCard({ pod }: { pod: ExplorePodcastCard }) {
  return (
    <article className={s.podCard}>
      <Link
        href={pod.href}
        className={s.cardLink}
        aria-label={`${pod.name} — open the podcast page`}
      />
      <ShowMark name={pod.name} image={pod.image} />
      <h3 className={s.podName}>{pod.name}</h3>
      <div className={s.podFact}>
        {formatCount(pod.nominations)} {plural("nomination", pod.nominations)}
      </div>
      {pod.votesPeriod > 0 && (
        <div className={s.podFact}>
          {formatCount(pod.votesPeriod)} {plural("vote", pod.votesPeriod)} this month
        </div>
      )}
    </article>
  );
}

export function SpeakerRailCard({ speaker }: { speaker: ExploreSpeakerCard }) {
  return (
    <article className={s.spkCard}>
      <Link
        href={speaker.href}
        className={s.cardLink}
        aria-label={`${speaker.name} — open the speaker profile`}
      />
      <PersonMark name={speaker.name} image={speaker.image} />
      <h3 className={s.podName}>{speaker.name}</h3>
      {speaker.votes > 0 && (
        <div className={s.podFact}>
          {formatCount(speaker.votes)} {plural("vote", speaker.votes)}
        </div>
      )}
      {typeof speaker.votesPeriod === "number" && speaker.votesPeriod > 0 && (
        <div className={s.podFact}>
          {formatCount(speaker.votesPeriod)} {plural("vote", speaker.votesPeriod)} this month
        </div>
      )}
    </article>
  );
}

export function QuestionRailCard({ question }: { question: ExploreQuestionCard }) {
  const q = question;
  return (
    <article className={s.qCard}>
      <Link
        href={q.href}
        className={s.cardLink}
        aria-label={`Question for ${q.guest} on ${q.podcast} — open the nomination`}
      />
      <p className={s.qText}>{q.text}</p>
      <span className={s.qVotes}>
        <ChevronUp size={13} strokeWidth={2.5} aria-hidden="true" />
        {formatCount(q.votes)} {plural("upvote", q.votes)}
      </span>
      <div className={s.qWho}>
        <PersonMark name={q.guest} image={q.guestImage} />
        <ShowMark name={q.podcast} image={q.podcastImage} />
        <span className={s.qWhoText}>
          for <strong>{q.guest}</strong> on {q.podcast}
        </span>
      </div>
    </article>
  );
}
