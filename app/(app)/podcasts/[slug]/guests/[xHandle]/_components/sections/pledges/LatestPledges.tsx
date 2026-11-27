import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { NOMINATION_PLEDGE_SECTION_COPY as COPY } from "@/lib/nomination/nominationPledgeCopy";
import { formatCents } from "@/lib/pledging/shared";
import { firstChar } from "@/utils/utils";
import type { NominationPledgeLeaderboardEntry } from "@/interfaces/nominationPledgeLeaderboard";
import type { NominationLiveModel } from "../../../_lib/liveModel";
import { HexagonVoterAvatar } from "@/app/_shared/primitives/avatars";
import { TimeAgoDisplay } from "../../islands/TimeAgo";
import s from "./pledges.module.css";

/**
 * "Latest pledges": a still list of the 3 newest backers. It replaced the scrolling
 * "Recent activity" crawl (spec L6): the ledger is the one thing in the section that moves.
 * Before the first pledge the same list shows the nomination's own public votes and comments,
 * with the crawl's data rules (public and named only; a comment's signature appears once, as
 * its comment), so the money column is never empty paper.
 */

const LIST_ROWS = 3;

interface Item {
  id: string;
  name: string;
  avatarUrl: string | null;
  verb: string | null;
  amountLabel: string | null;
  comment: string | null;
  at: string;
}

const byNewest = (a: Item, b: Item) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0);

function ActivityList({ label, items, seeAllHref }: { label: string; items: Item[]; seeAllHref?: string }) {
  if (items.length === 0) return null;
  return (
    <div className={s.latest}>
      <div className={s.latestHead}>
        <span className={s.latestLabel}>{label}</span>
        {seeAllHref ? (
          <SiteLink href={seeAllHref} className={s.seeAll}>
            {COPY.seeAllBackers}
          </SiteLink>
        ) : null}
      </div>
      <ul className={s.latestList}>
        {items.map((item) => (
          <li key={item.id} data-activity-row className={s.latestRow}>
            <HexagonVoterAvatar src={item.avatarUrl} initials={firstChar(item.name).toUpperCase() || "?"} size="xs" />
            <span className={s.latestText}>
              <span className={s.latestName}>{item.name}</span>
              {item.verb ? <> {item.verb}</> : null}
              {item.amountLabel ? (
                <>
                  {" "}
                  <span className={s.latestAmount}>{item.amountLabel}</span>
                </>
              ) : null}
              {item.comment ? <span className={s.latestComment}>{` “${item.comment}”`}</span> : null}
            </span>
            <TimeAgoDisplay timestamp={item.at} className={s.latestTime} />
          </li>
        ))}
      </ul>
    </div>
  );
}

export function LatestPledges({ entries, seeAllHref }: { entries: NominationPledgeLeaderboardEntry[]; seeAllHref: string }) {
  const items: Item[] = entries
    .map((entry) => ({
      id: `pledge-${entry.backer_id ?? entry.rank}`,
      name: entry.display_name,
      avatarUrl: entry.avatar_url,
      verb: COPY.recentPledgeVerb,
      amountLabel: formatCents(entry.total_amount_cents),
      comment: null,
      at: entry.first_pledged_at,
    }))
    .sort(byNewest)
    .slice(0, LIST_ROWS);
  return <ActivityList label={COPY.latestPledgesLabel} items={items} seeAllHref={seeAllHref} />;
}

function signerName(signature: any): string {
  return signature.display_name?.trim() || `${signature.first_name ?? ""} ${signature.last_name ?? ""}`.trim();
}

/** Before the first pledge: the nomination's own public votes and comments, newest first. */
export async function EmptyBoardActivity({ model }: { model: NominationLiveModel }) {
  const [comments, sections] = await Promise.all([model.data.comments(), model.data.sections()]);
  const items: Item[] = [];
  const quoted = new Set<string>();
  for (const signature of comments.signatures as any[]) {
    const comment = signature.comment?.trim();
    const name = signerName(signature);
    if (!comment) continue;
    quoted.add(signature.id);
    if (!signature.is_public || !name) continue;
    items.push({ id: `said-${signature.id}`, name, avatarUrl: signature.signer?.avatar_url ?? null, verb: null, amountLabel: null, comment, at: signature.created_at });
  }
  for (const signature of (sections?.signatures ?? []) as any[]) {
    const name = signerName(signature);
    if (!signature.is_public || quoted.has(signature.id) || !name) continue;
    items.push({ id: `voted-${signature.id}`, name, avatarUrl: signature.signer?.avatar_url ?? null, verb: COPY.recentVoteVerb, amountLabel: null, comment: null, at: signature.created_at });
  }
  return <ActivityList label={COPY.recentActivityLabel} items={items.sort(byNewest).slice(0, LIST_ROWS)} />;
}
