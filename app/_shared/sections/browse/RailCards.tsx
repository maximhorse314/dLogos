import type { ReactNode } from "react";
import { ChevronUp } from "lucide-react";
import s from "@/app/_shared/styles/explore.module.css";
import type { ExplorePodcastCard, ExploreQuestionCard, ExploreSpeakerCard } from "@/lib/explore/types";
import { SiteLink } from "../../primitives/SiteLink";
import { TextBone } from "../../primitives/SectionSkeleton";
import { formatCount, plural } from "../../lib/browseLogic";
import { PersonMark, ShowMark } from "../nominationCard/Marks";

/**
 * Rail cards: one anatomy per object type (`components/explore-delphi/cards.tsx`, copied):
 * plate-led show, ring-led person, text-led question. The whole card is one link. On a page built
 * at deploy the numbers are a live hole (`facts` / `votes`, from `live.tsx`); the fact components
 * are what the hole and the default path both render. Hook-free: server or client.
 */

/** A show's rail fact lines: its nominations, and this month's votes when it has any. */
export const podcastRailFactLines = (p: { votes30d: number }) => 1 + (p.votes30d > 0 ? 1 : 0);

/** A person's rail fact lines: their votes and this month's, each when it is more than zero. */
export const speakerRailFactLines = (sp: { votes: number; votes30d: number }) => (sp.votes > 0 ? 1 : 0) + (sp.votes30d > 0 ? 1 : 0);

export function PodcastRailFacts({ nominations, votesMonth }: { nominations: number; votesMonth: number }) {
  return (
    <>
      <div className={s.podFact}>
        {formatCount(nominations)} {plural("nomination", nominations)}
      </div>
      {votesMonth > 0 && (
        <div className={s.podFact}>
          {formatCount(votesMonth)} {plural("vote", votesMonth)} this month
        </div>
      )}
    </>
  );
}

export function PodcastRailFactsSkeleton({ monthLine }: { monthLine: boolean }) {
  return (
    <>
      <div className={s.podFact}>
        <TextBone text="00 nominations" />
      </div>
      {monthLine && (
        <div className={s.podFact}>
          <TextBone text="00 votes this month" />
        </div>
      )}
    </>
  );
}

export function PodcastRailCard({ pod, facts }: { pod: ExplorePodcastCard; facts?: ReactNode }) {
  return (
    <article className={s.podCard}>
      <SiteLink href={pod.href} className={s.cardLink} aria-label={`${pod.name} — open the podcast page`} />
      <ShowMark name={pod.name} image={pod.image} />
      <h3 className={s.podName}>{pod.name}</h3>
      {facts ?? <PodcastRailFacts nominations={pod.nominations} votesMonth={pod.votesPeriod} />}
    </article>
  );
}

export function SpeakerRailFacts({ votes, votesMonth }: { votes: number; votesMonth: number | null }) {
  return (
    <>
      {votes > 0 && (
        <div className={s.podFact}>
          {formatCount(votes)} {plural("vote", votes)}
        </div>
      )}
      {typeof votesMonth === "number" && votesMonth > 0 && (
        <div className={s.podFact}>
          {formatCount(votesMonth)} {plural("vote", votesMonth)} this month
        </div>
      )}
    </>
  );
}

export function SpeakerRailFactsSkeleton({ lines }: { lines: number }) {
  return (
    <>
      {Array.from({ length: lines }).map((_, i) => (
        <div key={i} className={s.podFact}>
          <TextBone text={i === 0 ? "000 votes" : "00 votes this month"} />
        </div>
      ))}
    </>
  );
}

export function SpeakerRailCard({ speaker, facts }: { speaker: ExploreSpeakerCard; facts?: ReactNode }) {
  return (
    <article className={s.spkCard}>
      <SiteLink href={speaker.href} className={s.cardLink} aria-label={`${speaker.name} — open the speaker profile`} />
      <PersonMark name={speaker.name} image={speaker.image} />
      <h3 className={s.podName}>{speaker.name}</h3>
      {facts ?? <SpeakerRailFacts votes={speaker.votes} votesMonth={speaker.votesPeriod} />}
    </article>
  );
}

export function QuestionVotes({ votes }: { votes: number }) {
  return (
    <>
      {formatCount(votes)} {plural("upvote", votes)}
    </>
  );
}

export function QuestionRailCard({ question: q, votes }: { question: ExploreQuestionCard; votes?: ReactNode }) {
  return (
    <article className={s.qCard}>
      <SiteLink href={q.href} className={s.cardLink} aria-label={`Question for ${q.guest} on ${q.podcast} — open the nomination`} />
      <p className={s.qText}>{q.text}</p>
      <span className={s.qVotes}>
        <ChevronUp size={13} strokeWidth={2.5} aria-hidden="true" />
        {votes ?? <QuestionVotes votes={q.votes} />}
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
