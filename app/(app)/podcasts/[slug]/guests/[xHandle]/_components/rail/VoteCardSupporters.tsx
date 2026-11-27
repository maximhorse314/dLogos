import { cache } from "react";
import { ArrowRight, ChevronDown } from "lucide-react";
import { getInitials } from "@/utils/utils";
import type { SupporterRow, SupporterSort } from "@/lib/nomination/supporterRows";
import { HexagonVoterAvatar } from "@/app/_shared/primitives/avatars";
import { SwapRegion } from "@/app/_shared/islands/SwapRegion";
import { RowsSkeleton } from "@/app/_shared/primitives/SectionSkeleton";
import { paramPatch, readParam } from "@/app/_shared/lib/urlState";
import type { NominationLiveModel } from "../../_lib/liveModel";
import {
  SUPPORTERS_VISIBLE,
  SUPPORTER_GAP_PX,
  buildRailSupporters,
  hasPublicPledges,
  parseRailSort,
  railSupporterSorts,
  supporterDetail,
} from "../../_lib/railSupporters";
import { swapTarget } from "../../_lib/swapView";
import { loadVoteCardSupportersBody } from "../../_lib/sectionActions";
import { swapCurrent } from "../primitives/delegated";
import { TimeAgoDisplay } from "../islands/TimeAgo";
import { SupportersRotator } from "../islands/SupportersRotator";

/**
 * THE SUPPORTERS LIST INSIDE THE VOTE CARD (both card states, both mounts) — the Pages route's
 * `RecentVotesList` after Brian's vote-card round (2026-09-28): the rail's only supporters list
 * (the standalone rail card is gone), with its order chosen in its own header.
 *
 * - The title names the order ("Recent votes", "Top boosters", "Top backers"); a native select
 *   beside it offers Recent / Top boosters / Top backers (backers only with pledging on,
 *   `railSupporterSorts`).
 * - Rows are the page's `buildSupporterRows` output for the order (`buildRailSupporters`: public
 *   signatures, the boosts and the pledge board, merged per person, max 6); the line under a
 *   name is the voter number on Recent, else the amount the order ranks by (`supporterDetail`).
 * - Three show; above three the list rotates (`islands/SupportersRotator`).
 *
 * The order is URL state (`?supporters_sort=`): the select is `data-swap-select`, so
 * `SwapRegion` asks `loadVoteCardSupportersBody` for the new body, and a new body starts the
 * rotation from the top. "See all" is an in-page anchor to Supporters (`PageEffects` scrolls it).
 */

/** The list's title for each order. */
const SUPPORTER_LIST_TITLE: Record<SupporterSort, string> = {
  recent: "Recent votes",
  boosters: "Top boosters",
  pledgers: "Top backers",
};

const SORT_OPTION_LABEL: Record<SupporterSort, string> = {
  recent: "Recent",
  boosters: "Top boosters",
  pledgers: "Top backers",
};

const EMPTY_LINE: Record<Exclude<SupporterSort, "recent">, string> = {
  boosters: "No boosters yet.",
  pledgers: "No backers yet.",
};

/** The page names a supporter with no public name "Anonymous"; the avatar says so too. */
const ANONYMOUS = "Anonymous";

function SupporterListRow({
  row,
  sort,
  pledgingOn,
  clone,
}: {
  row: SupporterRow;
  sort: SupporterSort;
  pledgingOn: boolean;
  clone?: boolean;
}) {
  const anonymous = row.displayName === ANONYMOUS;
  const detail = supporterDetail(row, sort, pledgingOn);
  return (
    <li aria-hidden={clone || undefined} data-supporter-row={clone ? "clone" : "row"} className="flex h-10 flex-none items-center gap-3">
      <HexagonVoterAvatar src={anonymous ? null : row.avatarUrl} initials={anonymous ? "?" : getInitials(row.displayName)} size="sm" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[14px] font-medium leading-5 text-dld-ink dark:text-white">{row.displayName}</span>
        {detail && (
          <span className="block truncate text-[13px] leading-[18px] tabular-nums text-dld-ink/55 dark:text-white/55">{detail}</span>
        )}
      </span>
      {row.time && <TimeAgoDisplay timestamp={row.time} className="flex-none text-[13px] text-dld-ink/50 dark:text-white/50" />}
    </li>
  );
}

/** One order's header, rows and "See all" — rendered with the page and by `loadVoteCardSupportersBody`. */
export async function VoteCardSupportersBody({ model, sort }: { model: NominationLiveModel; sort: SupporterSort }) {
  // All three are the page's own reads (`startPageReads`), so on first paint this adds none. A
  // failed money read leaves the voters; it never takes the vote card down with it.
  const [sections, boosting, pledging, tally] = await Promise.all([
    model.data.sections().catch(() => null),
    model.data.boosting().catch(() => null),
    model.pledgeReady ? model.data.pledging().catch(() => null) : null,
    model.data.tally(),
  ]);
  return VoteCardSupportersList({
    sort,
    pledgingOn: model.pledgeReady,
    total: tally.signatureCount || sections?.totalSignatures || 0,
    sources: { signatures: sections?.signatures ?? [], boosts: boosting?.boosts ?? [], board: pledging?.board ?? [] },
  });
}

/**
 * The list for one order from its sources (the page's live reads, or the sort action's one
 * statement, `readVoteCardSwap`): `total` is the pair's vote count for "See all".
 */
export function VoteCardSupportersList({
  sort,
  pledgingOn,
  total,
  sources,
}: {
  sort: SupporterSort;
  pledgingOn: boolean;
  total: number;
  sources: { signatures: any[]; boosts: any[]; board: any[] };
}) {
  const rows = buildRailSupporters(sources, sort);
  const count = rows.length;
  // Nobody public has supported yet. A money order with nobody in it keeps its header, so the
  // control that chose it is still there to choose again.
  if (count === 0 && sort === "recent") return null;

  const header = (
    <>
      <div className="flex items-center justify-between gap-3">
        <p className="text-[14px] font-semibold text-dld-ink dark:text-white">{SUPPORTER_LIST_TITLE[sort]}</p>
        {/*
          A native select, not a custom menu (as the original). Three options in a card; the
          platform's own control is keyboard- and screen-reader-correct for free, and on mobile it
          opens the OS picker. `data-swap-select`: the region swaps to the chosen order.
        */}
        <span className="relative flex-none">
          <select
            aria-label="Order supporters by"
            data-testid="supporters-sort"
            data-swap-select
            defaultValue={JSON.stringify({ sort })}
            className="h-7 cursor-pointer appearance-none rounded-lg border border-[#342249]/[0.12] bg-transparent pl-2.5 pr-7 text-[13px] font-medium text-dld-ink/70 transition-colors hover:border-[#342249]/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dld-violet/40 dark:border-white/[0.12] dark:text-white/70 dark:[color-scheme:dark] dark:hover:border-white/25"
          >
            {railSupporterSorts(pledgingOn).map((s) => (
              <option key={s} value={JSON.stringify({ sort: s })} data-swap-href={paramPatch("supporters", { sort: s === "recent" ? null : s })}>
                {SORT_OPTION_LABEL[s]}
              </option>
            ))}
          </select>
          <ChevronDown
            aria-hidden="true"
            className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-dld-ink/50 dark:text-white/50"
          />
        </span>
      </div>
      {/* The one skeleton while a new order loads (hidden otherwise). */}
      <RowsSkeleton rows={SUPPORTERS_VISIBLE} className="mt-3.5 hidden space-y-3.5 group-data-[loading=replace]/swap:block" />
    </>
  );

  const footer = (
    <a
      href="#supporters"
      className="group mt-5 inline-flex items-center gap-1.5 text-[14px] font-semibold text-dld-ink hover:text-dld-violet group-data-[loading=replace]/swap:hidden dark:text-white"
    >
      See all {total.toLocaleString("en-US")} {total === 1 ? "vote" : "votes"}
      <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
    </a>
  );

  return (
    <>
      <span hidden {...swapCurrent({ sort })} />
      <SupportersRotator count={count} resetKey={`${sort}:${rows.map((r) => r.key).join("|")}`} header={header} footer={footer}>
        {count === 0 ? (
          <p className="flex h-10 items-center text-[13px] text-dld-ink/55 dark:text-white/55">
            {EMPTY_LINE[sort as Exclude<SupporterSort, "recent">]}
          </p>
        ) : (
          <ul aria-label={SUPPORTER_LIST_TITLE[sort]} className="flex flex-col" style={{ gap: SUPPORTER_GAP_PX }}>
            {rows.map((row) => (
              <SupporterListRow key={row.key} row={row} sort={sort} pledgingOn={pledgingOn} />
            ))}
            {count > SUPPORTERS_VISIBLE &&
              rows
                .slice(0, SUPPORTERS_VISIBLE)
                .map((row) => <SupporterListRow key={`${row.key}:again`} row={row} sort={sort} pledgingOn={pledgingOn} clone />)}
          </ul>
        )}
      </SupportersRotator>
    </>
  );
}

/**
 * The page's list, once per request (`cache()` on the request's live model): the rail card and the
 * mobile card render the same element, so the RSC payload sends the second as a reference.
 */
const pageSupportersBody = cache(async (model: NominationLiveModel) =>
  VoteCardSupportersBody({
    model,
    sort: parseRailSort(
      readParam(model, "supporters", "sort"),
      model.pledgeReady,
      hasPublicPledges((await model.data.tally()).pledgeStats as Record<string, unknown> | null),
    ),
  }),
);

/** Rendered inside the vote card's live hole: the card is drawn once its list is read too. */
export async function VoteCardSupporters({ model }: { model: NominationLiveModel }) {
  const target = swapTarget(model);
  const body = await pageSupportersBody(model);
  if (!body || !target) return null;
  return (
    <div className="mt-7 border-t border-[#342249]/[0.08] pt-5 dark:border-white/[0.08]">
      <SwapRegion action={loadVoteCardSupportersBody.bind(null, target)}>{body}</SwapRegion>
    </div>
  );
}

