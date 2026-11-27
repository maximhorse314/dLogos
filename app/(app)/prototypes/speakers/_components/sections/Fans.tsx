import { HexagonVoterAvatar, twoInitials } from "@/app/_shared/primitives/avatars";
import { RankBadge } from "@/app/_shared/primitives/RankBadge";
import { cn } from "@/utils/utils";
import { loadSection } from "../../_lib/data";
import { fanStatuses, rankFans, type FanStatus } from "../../_lib/derive";
import { formatInt, formatUsd, plural } from "../../_lib/format";
import type { PageModel } from "../../_lib/model";
import type { Fan } from "../../_lib/schema";
import { Bone } from "../Bone";
import s from "../endgame.module.css";

/** "Backs 7 shows · 3 questions · $400 pledged": what the fan has done, and nothing they have not. */
function fanLine(fan: Fan): string {
  const parts = [`Backs ${plural(fan.votes, "show", "shows")}`];
  if (fan.questions > 0) parts.push(plural(fan.questions, "question", "questions"));
  if (fan.pledgedUsd > 0) parts.push(`${formatUsd(fan.pledgedUsd)} pledged`);
  return parts.join(" · ");
}

function Statuses({ statuses }: { statuses: FanStatus[] }) {
  if (statuses.length === 0) return null;
  return (
    <ul className={s.statuses} aria-label="Status">
      {statuses.map((status) => (
        <li key={status} className={s.status}>
          {status}
        </li>
      ))}
    </ul>
  );
}

function PodiumFan({ fan, rank, statuses }: { fan: Fan; rank: number; statuses: FanStatus[] }) {
  return (
    <li className={s.fanSlot} data-rank={rank}>
      <div className={s.fanMark}>
        <HexagonVoterAvatar initials={twoInitials(fan.name)} size={rank === 1 ? "xl" : "lg"} />
        <RankBadge rank={rank} size={rank === 1 ? "lg" : "md"} className={s.fanBadge} />
      </div>
      <p className={s.fanName}>{fan.name}</p>
      <p className={s.fanBrought}>
        <span className={s.fanBroughtValue}>{formatInt(fan.recruited)}</span> voters brought
      </p>
      <p className={s.fanLine}>{fanLine(fan)}</p>
      <Statuses statuses={statuses} />
    </li>
  );
}

function FanRow({ fan, rank, statuses }: { fan: Fan; rank: number; statuses: FanStatus[] }) {
  return (
    <li className={s.fanRow}>
      <span className={s.reqRank}>{rank}</span>
      <HexagonVoterAvatar initials={twoInitials(fan.name)} size="md" className={s.fanRowHex} />
      <div className={s.fanRowBody}>
        <p className={s.fanRowName}>{fan.name}</p>
        <p className={s.meta}>{fanLine(fan)}</p>
      </div>
      <Statuses statuses={statuses} />
      <p className={s.fanRowBrought}>
        {formatInt(fan.recruited)} <span className={s.reqVotesUnit}>voters brought</span>
      </p>
    </li>
  );
}

/** Biggest fans (spec §3): a podium and a leaderboard, every status computed from the numbers. */
export async function FansBody({ model }: { model: PageModel }) {
  const { fans, fanCount } = await loadSection(model, "fans");
  const ranked = rankFans(fans);
  const statuses = fanStatuses(fans);
  return (
    <div className={s.reveal} data-section-body>
      <ol className={cn(s.fanPodium, s.card)} aria-label="Top three fans">
        {ranked.slice(0, 3).map((fan, i) => (
          <PodiumFan key={fan.id} fan={fan} rank={i + 1} statuses={statuses.get(fan.id) ?? []} />
        ))}
      </ol>
      <ol className={cn(s.fanRows, s.card)} aria-label="The leaderboard" start={4}>
        {ranked.slice(3).map((fan, i) => (
          <FanRow key={fan.id} fan={fan} rank={i + 4} statuses={statuses.get(fan.id) ?? []} />
        ))}
      </ol>
      <p className={cn(s.note, s.reqNote)}>
        {formatInt(fanCount - fans.length)} more fans back {model.research.identity.firstName}.
      </p>
    </div>
  );
}

/** The streaming fallback: three hexagon cards and four rows. */
export function FansSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading the biggest fans">
      <div className={cn(s.fanPodium, s.card)}>
        {[1, 2, 3].map((rank) => (
          <div key={rank} className={s.fanSlot} data-rank={rank}>
            <Bone className={s.boneHex} />
            <Bone className={s.boneLineM} />
            <Bone className={s.boneLineS} />
          </div>
        ))}
      </div>
      <div className={cn(s.fanRows, s.card)}>
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className={s.boneReqRow}>
            <Bone className={s.boneIcon} />
            <div className={s.boneStack}>
              <Bone className={s.boneLineM} />
              <Bone className={s.boneLineS} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
