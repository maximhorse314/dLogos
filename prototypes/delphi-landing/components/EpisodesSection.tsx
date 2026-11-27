import Link from "next/link";
import s from "@/app/(app)/(home)/_components/landing/landing.module.css";
import { EPISODES, NOMINEES, type Episode } from "./data";
import { artThumb, useReveal } from "./hooks";
import { featuredEpisodes, formatDuration } from "./logic";

/**
 * Latest-episodes proof strip: two JRE episodes and the two Dwarkesh
 * interview episodes (Adam Brown, Grant Sanderson). Selected by title prefix
 * rather than raw index so a data refresh cannot silently swap in the wrong
 * rows.
 */
const FEATURED_TITLE_PREFIXES = ["#2533", "#2532", "Adam Brown", "Grant Sanderson"];

const FEATURED_EPISODES: Episode[] = featuredEpisodes(EPISODES, FEATURED_TITLE_PREFIXES);

/** Each show's real slug is already in the nominations data. */
function showHref(showName: string): string {
  const slug = NOMINEES.find((n) => n.showName === showName)?.showSlug;
  return slug ? `/podcasts/${slug}` : "/podcasts";
}

export function EpisodesSection() {
  const [introRef, introIn] = useReveal<HTMLDivElement>();
  const [rowRef, rowIn] = useReveal<HTMLDivElement>();

  return (
    <section className={s.section}>
      <div className={s.container}>
        <div ref={introRef} className={`${s.sectionIntro} ${introIn ? s.sectionIntroIn : ""}`}>
          <span className={s.eyebrow}>The shows</span>
          <h2 className={s.sectionHead}>
            The shows are real.
            <br />
            <span className={s.mutedLine}>So are the votes.</span>
          </h2>
          <p className={s.bodyText} style={{ maxWidth: 520 }}>
            Latest episodes from The Joe Rogan Experience and Dwarkesh Podcast, 2 of the 13 shows
            with open nominations on the front page.
          </p>
        </div>

        <div ref={rowRef} className={`${s.episodeRow} ${s.reveal} ${rowIn ? s.revealIn : ""}`}>
          {FEATURED_EPISODES.map((e) => (
            <Link key={e.title} className={s.episodeCard} href={showHref(e.show)}>
              <img
                className={s.episodeArt}
                src={artThumb(e.imageUrl, 640)}
                alt=""
                loading="lazy"
              />
              <div className={s.episodeMeta}>
                <div className={s.episodeShow}>{e.show}</div>
                <div className={s.episodeTitle}>{e.title}</div>
                <div className={s.episodeStamp}>
                  {e.dateLabel} · {formatDuration(e.durationSec)}
                </div>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
