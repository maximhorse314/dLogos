import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { ChevronUp } from "lucide-react";
import { HexagonVoterAvatar, twoInitials } from "@/app/_shared/primitives/avatars";
import { RankBadge } from "@/app/_shared/primitives/RankBadge";
import { cn } from "@/utils/utils";
import { loadSection } from "../../_lib/data";
import { rankShows } from "../../_lib/derive";
import { formatInt } from "../../_lib/format";
import type { PageModel } from "../../_lib/model";
import type { Fan, RequestedShow } from "../../_lib/schema";
import { Bone } from "../Bone";
import { ShowPlate } from "../ShowPlate";
import { Sparkline } from "../Sparkline";
import s from "../endgame.module.css";

function lastWeek(show: RequestedShow): number {
  return show.weekly[show.weekly.length - 1];
}

function trendLabel(show: RequestedShow): string {
  return `Votes per week over the last 8 weeks, from ${formatInt(show.weekly[0])} to ${formatInt(lastWeek(show))}`;
}

/** The top three as a podium: rank 1 in the middle and tallest (CSS order), the votes on each step. */
function Podium({ top }: { top: RequestedShow[] }) {
  return (
    <ol className={s.podium} aria-label="Top three">
      {top.map((show, i) => (
        <li key={show.id} className={s.podiumSlot} data-rank={i + 1}>
          <div className={s.podiumMark}>
            <ShowPlate show={show.show} sizes="96px" className={s.podiumPlate} />
            <RankBadge rank={i + 1} size="lg" className={s.podiumBadge} />
          </div>
          <p className={s.podiumName}>{show.show.name}</p>
          <p className={s.podiumWeek}>+{formatInt(lastWeek(show))} this week</p>
          <div className={s.podiumStep}>
            <p className={s.podiumVotes}>{formatInt(show.votes)}</p>
            <p className={s.podiumUnit}>votes</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

function Backers({ show, fans }: { show: RequestedShow; fans: Map<string, Fan> }) {
  const backers = show.backerIds.flatMap((id) => {
    const fan = fans.get(id);
    return fan ? [fan] : [];
  });
  return (
    <ul className={s.backers} aria-label="Recent backers">
      {backers.map((fan) => (
        <li key={fan.id} title={fan.name}>
          <HexagonVoterAvatar initials={twoInitials(fan.name)} size="xs" />
          <span className={s.srOnly}>{fan.name}</span>
        </li>
      ))}
    </ul>
  );
}

function Row({ show, rank, fans, first, href }: { show: RequestedShow; rank: number; fans: Map<string, Fan>; first: string; href: string }) {
  return (
    <li className={s.reqRow}>
      <span className={s.reqRank}>{rank}</span>
      <ShowPlate show={show.show} sizes="44px" className={s.reqPlate} />
      <div className={s.reqName}>
        <p className={s.showName}>{show.show.name}</p>
        <p className={s.meta}>+{formatInt(lastWeek(show))} this week</p>
      </div>
      <Backers show={show} fans={fans} />
      <Sparkline series={show.weekly} label={trendLabel(show)} />
      <p className={s.reqVotes}>
        {formatInt(show.votes)} <span className={s.reqVotesUnit}>votes</span>
      </p>
      <SiteLink href={href} className={s.voteLink} aria-label={`Vote for ${first} on ${show.show.name}`}>
        <ChevronUp className="h-4 w-4" aria-hidden />
        Vote
      </SiteLink>
    </li>
  );
}

/** Requested (spec §3): where fans want the speaker next, as a podium and a ranked list with a Vote per show. */
export async function RequestedBody({ model }: { model: PageModel }) {
  const { shows, fans } = await loadSection(model, "requested");
  const ranked = rankShows(shows);
  const byId = new Map(fans.map((fan) => [fan.id, fan]));
  const first = model.research.identity.firstName;
  return (
    <div className={s.reveal} data-section-body>
      <div className={cn(s.podiumCard, s.card)}>
        <Podium top={ranked.slice(0, 3)} />
      </div>
      <ol className={cn(s.reqRows, s.card)} aria-label="Every requested show">
        {ranked.map((show, i) => (
          <Row key={show.id} show={show} rank={i + 1} fans={byId} first={first} href={model.showVoteHref[show.id] ?? model.voteHref} />
        ))}
      </ol>
      <p className={cn(s.note, s.reqNote)}>Each Vote opens the nominate flow with {first} and the show already chosen.</p>
    </div>
  );
}

/** The streaming fallback: the podium's three steps and five rows. */
export function RequestedSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading where fans want this speaker next">
      <div className={cn(s.podiumCard, s.card)}>
        <div className={s.podium}>
          {[1, 2, 3].map((rank) => (
            <div key={rank} className={s.podiumSlot} data-rank={rank}>
              <Bone className={s.bonePodiumPlate} />
              <Bone className={s.boneLineM} />
              <Bone className={s.bonePodiumStep} />
            </div>
          ))}
        </div>
      </div>
      <div className={cn(s.reqRows, s.card)}>
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className={s.boneReqRow}>
            <Bone className={s.bonePlateSm} />
            <div className={s.boneStack}>
              <Bone className={s.boneLineM} />
              <Bone className={s.boneLineS} />
            </div>
            <Bone className={s.boneSpark} />
          </div>
        ))}
      </div>
    </div>
  );
}
