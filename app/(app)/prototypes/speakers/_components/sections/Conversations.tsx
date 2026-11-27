import { ArrowUpRight, Play } from "lucide-react";
import { resolveAvatarSrc } from "@/app/_shared/primitives/avatars";
import { cn } from "@/utils/utils";
import { loadSection } from "../../_lib/data";
import { rankClips, topMoments } from "../../_lib/derive";
import {
  formatClock,
  formatDate,
  formatDuration,
  formatInt,
  numberWord,
  youtubeThumbUrl,
  youtubeWatchUrl,
} from "../../_lib/format";
import type { PageModel } from "../../_lib/model";
import type { Appearance } from "../../_lib/schema";
import { Bone } from "../Bone";
import { ShowPlate } from "../ShowPlate";
import { ClipPlayer } from "../islands/ClipPlayer";
import s from "../endgame.module.css";

const EXTERNAL = { target: "_blank", rel: "noopener noreferrer" } as const;

/** The appearance on YouTube at a second when it has a video there, else its episode page. */
function watchUrl(a: Appearance, atSec = 0): string {
  return a.youtubeId ? youtubeWatchUrl(a.youtubeId, atSec) : a.url;
}

function Featured({ appearance: a }: { appearance: Appearance }) {
  return (
    <article className={cn(s.featured, s.card)} aria-labelledby="featured-title">
      <div className={s.featuredMedia}>
        {a.youtubeId ? (
          <ClipPlayer
            youtubeId={a.youtubeId}
            startSec={0}
            title={a.title}
            thumbSrc={resolveAvatarSrc(youtubeThumbUrl(a.youtubeId))}
            featured
          />
        ) : (
          <a className={s.featuredArt} href={a.url} {...EXTERNAL} aria-label={`Listen to ${a.title}`}>
            <ShowPlate show={a.show} size={160} sizes="160px" />
          </a>
        )}
      </div>
      <div className={s.featuredBody}>
        <div className={s.showLine}>
          <ShowPlate show={a.show} size={48} sizes="48px" />
          <div className={s.showText}>
            <p className={s.showName}>{a.show.name}</p>
            <p className={s.meta}>
              <time dateTime={a.date}>{formatDate(a.date)}</time> · {formatDuration(a.durationSec)}
            </p>
          </div>
        </div>
        <h3 id="featured-title" className={s.epTitle}>
          <a href={a.url} {...EXTERNAL}>
            {a.title}
          </a>
        </h3>
        <ol className={s.takeaways}>
          {a.takeaways.map((takeaway, i) => (
            <li key={takeaway} className={s.takeaway}>
              <span className={s.takeawayNum}>{String(i + 1).padStart(2, "0")}</span>
              <span>{takeaway}</span>
            </li>
          ))}
        </ol>
        {a.moments.length > 0 ? (
          <div className={s.momentChips}>
            {a.moments.map((m) => (
              <a key={m.atSec} className={s.momentChip} href={watchUrl(a, m.atSec)} {...EXTERNAL}>
                <span className={s.momentChipTime}>{formatClock(m.atSec)}</span>
                {m.label}
              </a>
            ))}
          </div>
        ) : null}
        <p className={s.source}>
          Source:{" "}
          <a href={a.source.url} {...EXTERNAL}>
            {a.source.publisher}
          </a>
        </p>
      </div>
    </article>
  );
}

function RailCard({ appearance: a }: { appearance: Appearance }) {
  return (
    <li className={s.railCard}>
      <div className={s.showLine}>
        <ShowPlate show={a.show} size={44} sizes="44px" />
        <div className={s.showText}>
          <p className={s.showName}>{a.show.name}</p>
          <p className={s.meta}>
            <time dateTime={a.date}>{formatDate(a.date)}</time> · {formatDuration(a.durationSec)}
          </p>
        </div>
      </div>
      <h4 className={s.railTitle}>{a.title}</h4>
      <details className={s.details}>
        <summary className={s.summary}>Three takeaways</summary>
        <ol className={s.takeawaysSmall}>
          {a.takeaways.map((takeaway) => (
            <li key={takeaway}>{takeaway}</li>
          ))}
        </ol>
      </details>
      <a className={s.watch} href={watchUrl(a)} {...EXTERNAL} aria-label={`${a.youtubeId ? "Watch" : "Listen to"} ${a.title}`}>
        {a.youtubeId ? "Watch" : "Listen"} <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
      </a>
    </li>
  );
}

/** Conversations (spec §3): the latest appearance in depth, the last ten on a timeline, the moments, the clips. */
export async function ConversationsBody({ model }: { model: PageModel }) {
  const { appearances, clips, clipShares } = await loadSection(model, "conversations");
  const moments = topMoments(appearances);
  const ranked = rankClips(clips, clipShares);
  return (
    <div className={s.reveal} data-section-body>
      <Featured appearance={appearances[0]} />

      <div className={s.subhead}>
        <h3 className={s.h3}>The last {numberWord(appearances.length)}</h3>
        <p className={s.note}>Newest first. Takeaways written by our research agent from each episode.</p>
      </div>
      <ol className={s.rail} aria-label="Recent appearances">
        {appearances.map((a) => (
          <RailCard key={a.id} appearance={a} />
        ))}
      </ol>

      {moments.length > 0 ? (
        <>
          <div className={s.subhead}>
            <h3 className={s.h3}>Top moments</h3>
            <p className={s.note}>Each one opens at the second it happens.</p>
          </div>
          <ul className={s.moments}>
            {moments.map(({ appearance, moment }) => (
              <li key={`${appearance.id}-${moment.atSec}`} className={cn(s.momentCard, s.card)}>
                <span className={s.momentTime}>{formatClock(moment.atSec)}</span>
                {moment.quote ? <blockquote className={s.momentQuote}>{moment.quote}</blockquote> : null}
                <p className={moment.quote ? s.momentContext : s.momentLabel}>{moment.label}</p>
                <div className={s.momentFoot}>
                  <span>
                    {appearance.show.name}, {formatDate(appearance.date)}
                  </span>
                  <a
                    className={s.playFrom}
                    href={watchUrl(appearance, moment.atSec)}
                    {...EXTERNAL}
                    aria-label={`Play ${appearance.show.name} from ${formatClock(moment.atSec)}`}
                  >
                    <Play className="h-3.5 w-3.5" aria-hidden /> Play from here
                  </a>
                </div>
              </li>
            ))}
          </ul>
        </>
      ) : null}

      <div className={s.subhead}>
        <h3 className={s.h3}>Most shared clips</h3>
        <p className={s.note}>Shares on dLogos this month.</p>
      </div>
      <ul className={s.clips}>
        {ranked.map(({ clip, shares }) => (
          <li key={clip.id} className={cn(s.clipCard, s.card)}>
            <ClipPlayer
              youtubeId={clip.youtubeId}
              startSec={clip.startSec}
              title={clip.title}
              thumbSrc={resolveAvatarSrc(youtubeThumbUrl(clip.youtubeId))}
            />
            <div className={s.clipBody}>
              <h4 className={s.clipTitle}>
                <a href={youtubeWatchUrl(clip.youtubeId, clip.startSec)} {...EXTERNAL}>
                  {clip.title}
                </a>
              </h4>
              <p className={s.clipMeta}>
                <span>
                  {clip.showName} · {formatClock(clip.durationSec)}
                </span>
                <span className={s.clipShares}>{formatInt(shares)} shares</span>
              </p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The streaming fallback, shaped like the featured card and the rail. */
export function ConversationsSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading conversations">
      <div className={cn(s.featured, s.card)}>
        <Bone className={s.bonePlayer} />
        <div className={s.featuredBody}>
          <div className={s.showLine}>
            <Bone className={s.bonePlate} />
            <div className={s.boneStack}>
              <Bone className={s.boneLineM} />
              <Bone className={s.boneLineS} />
            </div>
          </div>
          <Bone className={s.boneTitle} />
          <div className={s.boneStack}>
            <Bone className={s.boneLineL} />
            <Bone className={s.boneLineL} />
            <Bone className={s.boneLineM} />
          </div>
        </div>
      </div>
      <div className={s.railBones}>
        {[0, 1, 2, 3].map((i) => (
          <Bone key={i} className={s.boneRailCard} />
        ))}
      </div>
    </div>
  );
}
