import React, { useEffect, useRef } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import e from "@/components/explore-delphi/explore.module.css";
import { ArcPattern } from "@/components/explore-delphi/ArcPattern";
import { SiteFooter } from "@/components/footer/SiteFooter";
import { captureEvent } from "@/utils/analytics";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { getCategoryLabel } from "@/constants/categories";
import type { Poll } from "@/services/polls";
import { PollCard } from "./PollCard";
import s from "@/app/_shared/styles/polls.module.css";

/**
 * The permalink page: one poll, given the room to be shared on its own.
 *
 * It carries the subject prominently, because the permalink is the poll's home
 * but the subject is why it exists — a reader arriving from a link needs to
 * know whose room this is before the question means anything.
 */
export function PollDetail({
  poll,
  votedOptionId,
  related,
}: {
  poll: Poll;
  votedOptionId: string | null;
  related: Poll[];
}) {
  const tracked = useRef(false);
  useEffect(() => {
    if (tracked.current) return;
    captureEvent(ANALYTICS_EVENTS.polls.pollView, {
      poll_id: poll.id,
      poll_slug: poll.slug,
      subject_type: poll.subject?.type ?? null,
      kind: poll.kind,
      archetype: poll.archetype,
    });
    tracked.current = true;
  }, [poll]);

  const subject = poll.subject;

  return (
    <div className={e.root}>
      <section className={e.hero}>
        <ArcPattern className={e.heroArcs} size={430} />
        <div className={`${e.container} ${s.detailHead}`}>
          <Link className={s.backLink} href="/polls">
            <ArrowLeft size={15} aria-hidden="true" /> All polls
          </Link>
          {subject && (
            <p className={s.detailSubject}>
              {subject.type === "podcast" ? "Asked on " : "About "}
              <Link href={subject.href}>{subject.name}</Link>
              {subject.podcastName && subject.type === "nomination" && (
                <>
                  {" on "}
                  <span>{subject.podcastName}</span>
                </>
              )}
            </p>
          )}
          {poll.categories.length > 0 && (
            <p className={s.detailCats}>
              {poll.categories.map((c) => (
                <span key={c} className={s.detailCat}>
                  {getCategoryLabel(c)}
                </span>
              ))}
            </p>
          )}
        </div>
      </section>

      <div className={e.container}>
        <section className={e.section}>
          <div className={s.detailCard}>
            {/* The permalink IS this poll's page, so its question must not link
                back to the page you are already on. */}
            <PollCard
              poll={poll}
              votedOptionId={votedOptionId}
              surface="polls_permalink"
              linkToPermalink={false}
            />
          </div>
        </section>

        {related.length > 0 && (
          <section className={e.section}>
            <div className={e.sectionHeadRow}>
              <h2 className={e.sectionTitle}>
                {subject?.type === "podcast" ? "More on this show" : "More about this guest"}
              </h2>
            </div>
            <div className={s.grid}>
              {related.map((p) => (
                <PollCard key={p.id} poll={p} surface="polls_permalink_related" />
              ))}
            </div>
          </section>
        )}
      </div>

      <SiteFooter />
    </div>
  );
}
