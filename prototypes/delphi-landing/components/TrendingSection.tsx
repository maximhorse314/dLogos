/**
 * Trending rails, above the blog: two ranked lists side by side — the speakers
 * fans keep asking for, and the shows carrying the most demand. Both derive
 * from the same records the hero wall renders (trendingLogic.ts), so this
 * section cannot disagree with it.
 *
 * Each rail ends in the OTHER side of its pairing: a speaker's row carries the
 * shows they are asked on, a show's row carries the faces its audience is
 * asking for. That is the product in one glance, and it replaces a demand bar
 * that only restated the vote count already printed beside it.
 */
import { useState } from "react";
import Link from "next/link";
import s from "@/app/(app)/(home)/_components/landing/landing.module.css";
import type { RelatedItem } from "./data";
import { artThumb, img, useReveal } from "./hooks";
import { formatVotes, initialsOf, plural } from "./logic";
import { categoriesFor, showsAskedOn, speakersAskedFor } from "./trendingLogic";
import { useLandingData } from "./landingData";

const SPEAKER_COUNT = 6;
const SHOW_COUNT = 5;

/**
 * One mark. Person = the page's gold-ring circle, show = the violet plate —
 * the same grammar as the hero wall and the featured cards, so a circle always
 * means a human and a rounded square always means a room. Initials on a dead
 * image, which these prod avatars do become without warning.
 *
 * `className` lets the stacked variants reuse the whole fallback chain at a
 * smaller size instead of forking it.
 */
function Mark({
  kind,
  name,
  imageUrl,
  className,
}: {
  kind: "person" | "show";
  name: string;
  imageUrl: string;
  className?: string;
}) {
  const [broken, setBroken] = useState(false);
  const base = kind === "person" ? s.trPerson : s.trShow;
  const src = kind === "person" ? img(imageUrl) : artThumb(imageUrl);
  return (
    <span className={className ? `${base} ${className}` : base} aria-hidden="true">
      <span className={s.trFaceInner}>
        {broken || !imageUrl ? (
          <span className={s.trInitials}>{initialsOf(name)}</span>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt="" loading="lazy" onError={() => setBroken(true)} />
        )}
      </span>
    </span>
  );
}

/**
 * The overlapping marks at the end of a row. Strongest first and on top: the
 * stack is ordered, so the one in front should be the one the counts are about.
 *
 * The whole stack carries ONE label rather than one per mark, because a screen
 * reader reading "Richard Heart, Lily Tang Williams, Michael Saylor" inside a
 * link already titled "The Joe Rogan Experience" needs the relationship, not
 * the roster.
 */
function MarkStack({ kind, items, label }: { kind: "person" | "show"; items: RelatedItem[]; label: string }) {
  if (items.length === 0) return null;
  return (
    <span className={s.trStack} title={label} aria-label={label} role="img">
      {items.map((item, i) => (
        <span
          key={item.href}
          className={s.trStackSlot}
          // First in front. Without this the LAST mark paints over its
          // predecessors and the rank order reads backwards.
          style={{ zIndex: items.length - i }}
        >
          <Mark kind={kind} name={item.name} imageUrl={item.imageUrl} className={s.trStackMark} />
        </span>
      ))}
    </span>
  );
}

export function TrendingSection() {
  const [ref, inView] = useReveal<HTMLDivElement>();
  // Real 7-day-trending data — the same definition of "trending" /explore
  // and /podcasts use, already ranked and capped by the loader. Not derived
  // from `nominees`/`wallShows` (those are all-time, used by the hero wall
  // and featured cards) — this section cannot disagree with them because it
  // isn't re-deriving the same fact, it's reading the real one.
  const { trendingShows, trendingSpeakerList, showTopSpeakers, speakerTopShows, speakerNominations } =
    useLandingData();
  const speakers = trendingSpeakerList.slice(0, SPEAKER_COUNT);
  const shows = trendingShows.slice(0, SHOW_COUNT);

  return (
    <section className={s.section} id="trending">
      <div className={s.container}>
        <div ref={ref} className={`${s.trGrid} ${inView ? s.trGridIn : ""}`}>
          <div className={s.trCol}>
            <div className={s.trColHead}>
              <h3 className={s.trTitle}>Trending speakers</h3>
              <Link href="/speakers" className={s.trAll}>
                View all speakers
              </Link>
            </div>
            <p className={s.trSub}>The speakers fans keep asking for</p>
            {/* Ranked, like the shows opposite. Both columns carry a numeral so
                the two lists sit on one grid instead of the speaker rows
                floating half a mark to the left of the show rows. */}
            <ol className={s.trList}>
              {speakers.map((sp, i) => {
                const asked = showsAskedOn(sp.handle, undefined, speakerTopShows);
                // Real count off the wide pool, NOT asked.length — the marks are
                // capped at STACK_LIMIT, so a speaker wanted on six shows would
                // otherwise report three.
                const nominations = speakerNominations[sp.handle];
                return (
                  <li key={sp.handle}>
                    <Link href={sp.href} className={s.trRow}>
                      <span className={s.trRank}>{i + 1}</span>
                      <Mark kind="person" name={sp.name} imageUrl={sp.imageUrl} />
                      <span className={s.trRowBody}>
                        <span className={s.trName}>{sp.name}</span>
                        {/* Counted or categorised, never both — the row has one
                            line for context. The count leads when we have it,
                            because it is the same fact the shows column states
                            and it is what makes the two columns comparable.
                            When we also have a vote total, append it after the
                            nominations count, same shape as the shows column
                            opposite. */}
                        {nominations ? (
                          <span className={s.trMeta}>
                            {formatVotes(nominations)} {plural("nomination", nominations)}
                            {sp.totalVotes > 0 && (
                              <>
                                {" · "}
                                {formatVotes(sp.totalVotes)} {plural("vote", sp.totalVotes)}
                              </>
                            )}
                          </span>
                        ) : (
                          <span className={s.trPills}>
                            {categoriesFor(sp.handle).map((c) => (
                              <span className={s.trPill} key={c}>
                                {c}
                              </span>
                            ))}
                          </span>
                        )}
                      </span>
                      <MarkStack
                        kind="show"
                        items={asked}
                        label={`Asked on ${asked.map((a) => a.name).join(", ")}`}
                      />
                    </Link>
                  </li>
                );
              })}
            </ol>
          </div>

          <div className={s.trCol}>
            <div className={s.trColHead}>
              <h3 className={s.trTitle}>Trending podcasts</h3>
              <Link href="/podcasts" className={s.trAll}>
                View all podcasts
              </Link>
            </div>
            <p className={s.trSub}>Ranked by fan demand</p>
            <ol className={s.trList}>
              {shows.map((show, i) => {
                const wanted = speakersAskedFor(show.slug, undefined, showTopSpeakers);
                return (
                  <li key={show.slug}>
                    <Link href={`/podcasts/${show.slug}`} className={s.trRow}>
                      <span className={s.trRank}>{i + 1}</span>
                      <Mark kind="show" name={show.name} imageUrl={show.imageUrl} />
                      <span className={s.trRowBody}>
                        <span className={s.trName}>{show.name}</span>
                        <span className={s.trMeta}>
                          {formatVotes(show.nominations)} {plural("nomination", show.nominations)}
                          {" · "}
                          {formatVotes(show.votes)} {plural("vote", show.votes)}
                        </span>
                      </span>
                      <MarkStack
                        kind="person"
                        items={wanted}
                        label={`Most asked for: ${wanted.map((w) => w.name).join(", ")}`}
                      />
                    </Link>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      </div>
    </section>
  );
}
