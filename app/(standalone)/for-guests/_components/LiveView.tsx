import type { Ref } from "react";
import Image from "next/image";
import { ArrowUpRight, ChevronUp } from "lucide-react";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { formatWhole, plural } from "../../_audience/format";
import type { LiveSpeaker } from "../_lib/types";
import s from "./guests.module.css";

type Vars = React.CSSProperties & Record<`--${string}`, string>;

/** The show the card opens on: the first with questions to show, the top show otherwise. */
export function firstShow(live: LiveSpeaker): number {
  return Math.max(0, live.shows.findIndex((show) => show.questions.length > 0));
}

/**
 * A real speaker page: the shows fans want this person on, ranked by votes, and for the picked
 * show the questions fans filed and the latest public voters. Every figure, name and face is read
 * from dLogos. One state of it, as markup: the server renders the first show (in the HTML, no
 * JavaScript) and `islands/LivePage.tsx` renders this same view as the reader picks or the card
 * walks on. `seen` lists the shows whose voters' faces have loaded.
 */
export function LiveView({
  live,
  selected,
  seen,
  onPick,
  cardRef,
}: {
  live: LiveSpeaker;
  selected: number;
  seen: number[];
  onPick?: (index: number) => void;
  cardRef?: Ref<HTMLDivElement>;
}) {
  const top = Math.max(1, live.shows[0]?.votes ?? 1);
  const first = live.name.split(/\s+/)[0] || live.name;
  const href = `/profiles/${live.slug}`;

  return (
    <div ref={cardRef} className={s.livePage}>
      <div className={s.liveBar}>
        <span className={s.liveDots} aria-hidden="true">
          <span />
          <span />
          <span />
        </span>
        <span className={s.liveUrl}>
          dlogos.xyz/profiles/<b>{live.slug}</b>
        </span>
        <span className={s.liveChip}>Live</span>
      </div>

      <div className={s.liveHead}>
        <span className={`${s.ring} ${s.liveFace}`} aria-hidden="true">
          <span className={s.markInner}>
            {live.initials}
            {live.image && (
              <Image
                className={s.markImg}
                src={live.image}
                alt=""
                width={64}
                height={64}
                sizes="64px"
                quality={75}
              />
            )}
          </span>
        </span>
        <span className={s.liveWho}>
          <span className={s.liveName}>{live.name}</span>
          <span className={s.liveStats}>
            {plural(live.totalVotes, "vote", "votes")} · {plural(live.showCount, "show", "shows")} ·{" "}
            {plural(live.fanCount, "fan", "fans")}
          </span>
        </span>
        <SiteLink
          href={href}
          className={`${s.btn} ${s.btnGhost} ${s.btnSmall}`}
          data-track-action="open_live_speaker_page"
          data-track-surface="for_guests_your_page"
        >
          Open the page
          <ArrowUpRight size={15} strokeWidth={2} aria-hidden="true" />
        </SiteLink>
      </div>

      <div className={s.liveBody}>
        <div className={s.liveBoard}>
          <p className={s.liveLabel} id="live-board-label">
            Where fans want {first} next
          </p>
          <ol className={s.liveShows} aria-labelledby="live-board-label">
            {live.shows.map((item, i) => (
              <li key={item.id}>
                <button
                  type="button"
                  className={s.liveShow}
                  aria-pressed={i === selected}
                  onClick={onPick && (() => onPick(i))}
                >
                  <span className={s.liveRank}>{i + 1}</span>
                  <span className={`${s.plate} ${s.liveArt}`} aria-hidden="true">
                    <span className={s.markInner}>
                      {item.initials}
                      {item.image && (
                        <Image
                          className={s.markImg}
                          src={item.image}
                          alt=""
                          width={44}
                          height={44}
                          sizes="44px"
                          quality={75}
                        />
                      )}
                    </span>
                  </span>
                  <span className={s.liveShowText}>
                    <span className={s.liveShowName}>{item.name}</span>
                    <span className={s.liveMeter} aria-hidden="true">
                      <span style={{ "--w": `${Math.max(4, (item.votes / top) * 100).toFixed(1)}%` } as Vars} />
                    </span>
                  </span>
                  <span className={s.liveVotes}>
                    {formatWhole(item.votes)}
                    <small>{item.votes === 1 ? "vote" : "votes"}</small>
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </div>

        {/* Every show's panel shares one cell, so the card is as tall as its tallest panel and
            picking a show (or the card stepping on by itself) never moves the page. */}
        <div className={s.liveDetail}>
          <div className={s.liveStack}>
            {live.shows.map((item, i) => {
              const active = i === selected;
              const more = item.questionTotal - item.questions.length;
              return (
                <div key={item.id} className={s.liveLayer} data-active={active ? "" : undefined} aria-hidden={!active}>
                  <p className={s.liveLabel}>What fans want asked on {item.name}</p>
                  {item.questions.length > 0 ? (
                    <ul className={s.liveQuestions}>
                      {item.questions.map((q) => (
                        <li key={q.id} className={s.liveQuestion}>
                          <span className={s.liveQuestionText}>{q.text}</span>
                          {q.votes > 0 && (
                            <span className={s.liveUp} aria-label={plural(q.votes, "upvote", "upvotes")}>
                              <ChevronUp size={14} strokeWidth={2.2} aria-hidden="true" />
                              {formatWhole(q.votes)}
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className={s.liveEmpty}>
                      {item.questionTotal > 0
                        ? `${plural(item.questionTotal, "question", "questions")} on the page, none upvoted yet.`
                        : "No questions filed for this one yet."}
                    </p>
                  )}
                  {item.questions.length > 0 && more > 0 && (
                    <p className={s.liveMore}>{plural(more, "more question", "more questions")} on the page</p>
                  )}

                  <div className={s.liveFans}>
                    {item.fans.length > 0 && (
                      <span className={s.hexStack} aria-hidden="true">
                        {item.fans.map((fan) => (
                          <span key={fan.image} className={s.hex}>
                            <span className={s.hexInner}>
                              {seen.includes(i) && (
                                <Image
                                  className={s.hexImg}
                                  src={fan.image}
                                  alt=""
                                  width={44}
                                  height={48}
                                  sizes="44px"
                                  quality={75}
                                />
                              )}
                            </span>
                          </span>
                        ))}
                      </span>
                    )}
                    <span>{plural(item.votes, "person asked", "people asked")} for this conversation</span>
                  </div>

                  <div className={s.liveLinks}>
                    <SiteLink
                      href={item.href}
                      className={`${s.btn} ${s.btnGhost} ${s.btnSmall}`}
                      data-track-action="open_live_nomination"
                      data-track-surface="for_guests_your_page"
                    >
                      See the nomination
                      <ArrowUpRight size={15} strokeWidth={2} aria-hidden="true" />
                    </SiteLink>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
