import { ViewerSlot } from "@/app/_shared/lib/viewer/slots";
import { ShowArtwork } from "@/app/_shared/primitives/avatars";
import { Share } from "lucide-react";
import { buttonVariants } from "@/components/ui/atoms/button/Button";
import { cn, formatNumber } from "@/utils/utils";
import type { SpeakerNomination } from "../../_lib/speakerBoard";
import { nominateFlowHref } from "@/app/(standalone)/nominate/_lib/state";
import { BACKING_FILL_PLEDGE } from "@/lib/nomination/backingButtonFill";
import { SwapRegion } from "@/app/_shared/islands/SwapRegion";
import { SearchField, SearchFilterRoot } from "@/app/_shared/islands/SearchFilter";
import { SectionShell } from "@/app/_shared/primitives/SectionShell";
import { ShowMoreLess } from "@/app/_shared/primitives/ShowMoreLess";
import { SECTION_CONTAINER, SECTION_FRAME } from "@/app/_shared/primitives/SectionFrame";
import { FanStack } from "@/app/_shared/primitives/FanStack";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { MoneyBadges } from "@/app/_shared/sections/browse/MoneyBadges";
import { NominationStatusBadge } from "@/app/_shared/sections/browse/NominationStatusBadge";
import { paramPatch } from "@/app/_shared/lib/urlState";
import { BoardVoteGlow } from "@/app/_shared/sections/play/islands/BoardVoteGlow";
import { BOARD_MAX_PAGE, BOARD_PAGE_SIZE } from "../../_lib/loaders/speaker";
import { sectionTarget } from "../../_lib/requestModel";
import { liveData } from "../../_lib/liveModel";
import { loadBoardBody } from "../../_lib/sectionActions";
import type { ProfilePageModel } from "../../_lib/pageModel";
import type { SectionProps } from "../../_lib/sectionTypes";
import { dialog, swap, swapCurrent } from "../primitives/delegated";

/**
 * "Where Fans Want X Next" — the server copy of `KOLProfileView`'s
 * `SpeakerNominationsSection`: the Frontrunners podium, search and the Top /
 * Votes switch, the desktop table and mobile cards, "Load More", the count.
 *
 * - **Rows** are `services/nominations` `listSpeakerNominations` (`_lib/speakerBoard.ts`),
 *   cumulative like the original's appended pages (`?nominations_page=`),
 *   through `SwapRegion`. Content tier: the rows, counts and money chips are as
 *   old as the saved page; a URL naming another page or sort is applied on
 *   hydration. Search filters the rendered rows in place (the
 *   original filters its loaded rows by podcast name). Top and Votes both order
 *   by votes, as in the original.
 * - **Vote** is a link into the nominate flow's quick entry for the pair (the
 *   original's engage quick-vote modal), on the step the flow opens (the board's
 *   pledge offers, read in the board's statement: `model.data.boardOffers`). A voted row's next step is Shape (the
 *   original's `AtomicTopics`, a dialog) until the viewer has shaped topics
 *   there, then Rally (the flow's rally entry) — each row's button is its own
 *   viewer hole over the viewer's votes, the signed-out Vote as its fallback.
 *   Signed out, Vote opens the flow, which asks them to sign in.
 * - A row links to the nomination page (the speaker's slug, so the App Router twin).
 * - **A vote for this person on this page lands here at once** (`BoardVoteGlow`):
 *   the show's count steps up and its row glows, then the board is re-read.
 * - This person's Swipe, which deals the same shows one at a time, is its own
 *   layout section (`PlaySections`), right after this one by default.
 */

const SORTS = [
  { id: "rank", label: "Top" },
  { id: "votes", label: "Votes" },
] as const;
export type BoardSort = (typeof SORTS)[number]["id"];

export function parseBoardState(raw: { page?: unknown; sort?: unknown }): { page: number; sort: BoardSort } {
  const page = Math.floor(Number(raw.page));
  return {
    page: Number.isFinite(page) && page > 0 ? Math.min(page, BOARD_MAX_PAGE) : 1,
    sort: raw.sort === "votes" ? "votes" : "rank",
  };
}

const ROW_VOTE = "h-8 w-24 px-3 text-sm";
/** The nomination page's gold Pledge fill on the row button's shape (no Button variant: its fill would fight the gold). */
const ROW_PLEDGE = cn(
  "inline-flex items-center justify-center whitespace-nowrap rounded-lg font-author font-semibold active:scale-[0.96]",
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dld-gold3 focus-visible:ring-offset-2",
  ROW_VOTE,
  BACKING_FILL_PLEDGE,
);

const BOARD_URL_STATE = { section: "nominations", keys: ["page", "sort"] } as const;

export async function BoardSection({ model }: SectionProps) {
  const body = await BoardBody({ model, ...parseBoardState({}) });
  const who = model.profile.first_name || "This Speaker";

  return (
    <SectionShell
      title={model.titleFor("nominations") ?? `Where Fans Want ${who} Next`}
      subtitle={model.subtitleFor("nominations") ?? "A live leaderboard of shows where community demand is already forming"}
      stuckTitle="default"
      headerRight={
        <SiteLink href={model.voteHref} className={cn(buttonVariants({ variant: "primary", size: "sm" }), "!h-9 px-4 text-sm")}>
          Vote
        </SiteLink>
      }
      collapsible
      className={SECTION_FRAME}
      innerClassName={SECTION_CONTAINER}
    >
      <SearchFilterRoot rowSelector="[data-search-row]">
        <SwapRegion action={loadBoardBody.bind(null, sectionTarget(model))} urlState={BOARD_URL_STATE}>
          {body}
        </SwapRegion>
      </SearchFilterRoot>
      <BoardVoteGlow scope={{ kind: "speaker", nomineeSlug: model.profile.slug ?? null, nomineeXHandle: model.xHandle ?? null }} format="short" />
    </SectionShell>
  );
}

/** The board for one state — first paint and every swap. */
export async function BoardBody({ model, page, sort }: { model: ProfilePageModel; page: number; sort: BoardSort }) {
  const [{ nominations, pagination }, offers] = await Promise.all([model.data.board(page * BOARD_PAGE_SIZE), model.data.boardOffers(page * BOARD_PAGE_SIZE)]);
  // Both of the original's sorts are by votes; the service already returns them so.
  const rows = [...nominations].sort((a, b) => (b.votes_count || 0) - (a.votes_count || 0));
  const top3 = rows.slice(0, 3);
  // Each row's pledge offer, read in the board's own statement: its Vote links the step the flow opens.
  const offerOf = (n: SpeakerNomination) => offers[n.podcast_id] ?? false;
  const hasMore = rows.length < pagination.total && page < BOARD_MAX_PAGE;

  return (
    <div>
      <span hidden {...swapCurrent({ page, sort })} />

      {top3.length === 3 && (
        <div className="mb-6 overflow-hidden rounded-xl border border-gray-200 bg-gray-50 dark:border-dld-white/10 dark:bg-dld-white/[0.02] dark:backdrop-blur-sm">
          <div className="h-px animate-pulse bg-gradient-to-r from-transparent via-dld-gold2/70 to-transparent" />
          <div className="px-5 pb-3 pt-4">
            <p className="text-base font-semibold leading-tight text-gray-900 dark:text-white">The Frontrunners</p>
            <p className="mt-0.5 text-xs text-gray-500">Top podcasts competing for this guest signal</p>
          </div>
          <div className="grid grid-cols-3 items-end gap-2 px-4 pb-5">
            {[top3[1], top3[0], top3[2]].map((nomination) => {
              const rank = rows.indexOf(nomination) + 1;
              const barHeight = rank === 1 ? "h-24" : rank === 2 ? "h-16" : "h-12";
              return (
                <SiteLink key={`${nomination.podcast_id}-podium`} href={guestHref(model, nomination)} className="group flex flex-col items-center">
                  <ShowArtwork name={nomination.podcast?.name} src={nomination.podcast?.image_url} alt="" width={46} frameClassName="h-14 w-14 transition-transform group-hover:scale-105" />
                  <p className="mt-2 max-w-[92px] truncate text-center text-xs font-semibold text-gray-900 dark:text-white">
                    {nomination.podcast?.name || "Podcast"}
                  </p>
                  <p className="mb-2 text-[11px] text-dld-goldInk">{formatNumber(nomination.votes_count || 0)} votes</p>
                  <div className={`w-full max-w-28 rounded-t-md border-x border-t border-dld-gold2/30 bg-gradient-to-b from-dld-gold2/20 to-dld-gold2/5 ${barHeight}`} />
                </SiteLink>
              );
            })}
          </div>
        </div>
      )}

      <div className="mb-4 flex items-center gap-1.5">
        <SearchField
          placeholder="Search podcasts..."
          className="relative flex-1 sm:max-w-xs"
          inputClassName="h-9 w-full rounded-lg border border-gray-200 bg-gray-50 pl-8 pr-3 text-sm text-gray-900 outline-none transition-colors placeholder:text-gray-400 focus:border-dld-violet/50 dark:border-dld-white/10 dark:bg-dld-white/[0.06] dark:text-white"
        />
        <div className="flex rounded-lg border border-gray-200 bg-gray-50 p-0.5 dark:border-dld-white/10 dark:bg-dld-white/[0.03]">
          {SORTS.map((option) => (
            <button
              key={option.id}
              type="button"
              {...(sort === option.id ? {} : swap({ page, sort: option.id }, { href: paramPatch("nominations", { sort: option.id === "rank" ? null : option.id }) }))}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                sort === option.id
                  ? "bg-dld-violet/10 text-dld-violet dark:bg-dld-violet/20 dark:text-white"
                  : "text-gray-500 hover:text-gray-900 dark:hover:text-gray-300"
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      <div className="group-data-[loading=replace]/swap:opacity-60 group-data-[loading=more]/swap:opacity-60 group-data-[loading=more]/swap:pointer-events-none transition-opacity">
        <div className="hidden overflow-hidden rounded-xl border border-gray-200 dark:border-dld-white/10 dark:backdrop-blur-sm md:block">
          <table className="w-full">
            <thead>
              <tr className="border-b border-gray-100 bg-gray-50 dark:border-dld-white/5 dark:bg-dld-white/[0.02]">
                <th className="w-12 px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">#</th>
                <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-gray-500">Podcast</th>
                <th className="w-24 px-4 py-3 text-right text-xs font-medium uppercase tracking-wider text-gray-500">Votes</th>
                <th className="w-40 px-4 py-3 text-right text-xs font-medium uppercase tracking-wider text-gray-500">Recent Fans</th>
                <th className="w-36 px-4 py-3 text-right text-xs font-medium uppercase tracking-wider text-gray-500" />
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-dld-white/5">
              {rows.map((nomination, index) => (
                <DesktopRow key={nomination.podcast_id} model={model} nomination={nomination} rank={index + 1} offer={offerOf(nomination)} />
              ))}
            </tbody>
          </table>
        </div>

        <div className="space-y-2 md:hidden">
          {rows.map((nomination, index) => (
            <MobileCard key={nomination.podcast_id} model={model} nomination={nomination} rank={index + 1} offer={offerOf(nomination)} />
          ))}
        </div>

        <ShowMoreLess
          className="mt-4"
          less={page > 1 ? { attrs: swap({ page: 1, sort }, { kind: "more", href: paramPatch("nominations", { page: null }), scroll: true }) } : null}
          more={hasMore ? { attrs: swap({ page: page + 1, sort }, { kind: "more", href: paramPatch("nominations", { page: page + 1 }) }) } : null}
        />
      </div>

      <p className="mt-4 text-center text-sm text-gray-500 dark:text-gray-400">
        Showing {rows.length} of {pagination.total} nominations
      </p>
    </div>
  );
}

// ─── Pieces ──────────────────────────────────────────────────────────────────

/** The nomination page for this row: the speaker's slug (the App Router route is slug-keyed). */
function guestHref(model: ProfilePageModel, nomination: SpeakerNomination): string {
  return `/podcasts/${nomination.podcast?.slug}/guests/${model.identifier}`;
}

/** The row's link into the flow; a vote (`quick`) takes the pair's pledge offer, so it links the step the flow opens. */
function flowHref(model: ProfilePageModel, nomination: SpeakerNomination, entry: "quick" | "rally" | "voted", pledgeOffer?: boolean, pledge = false) {
  return nominateFlowHref({ entry, podcast: nomination.podcast?.slug ?? null, guest: model.identifier, returnTo: model.returnTo, pledgeOffer, pledge });
}

function RankBadge({ rank }: { rank: number }) {
  if (rank === 1) {
    return <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-dld-gold1 via-dld-gold2 to-dld-gold3 text-xs font-bold text-gray-950">{rank}</span>;
  }
  if (rank === 2) {
    return <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-gray-300 via-gray-100 to-gray-400 text-xs font-bold text-gray-950">{rank}</span>;
  }
  if (rank === 3) {
    return <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-amber-700 via-amber-600 to-amber-800 text-xs font-bold text-white">{rank}</span>;
  }
  return (
    <span className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-gray-200 bg-gray-100 text-xs font-bold text-gray-500 dark:border-dld-white/10 dark:bg-dld-white/[0.05] dark:text-gray-400">
      {rank}
    </span>
  );
}

function Badges({ model, nomination, className }: { model: ProfilePageModel; nomination: SpeakerNomination; className?: string }) {
  return (
    <MoneyBadges
      pledgeTotalCents={nomination.pledge_total_cents}
      boostTotalCents={nomination.boost_total_cents}
      pledgingUi={model.pledgingUi}
      className={className}
      hover={{ podcastId: nomination.podcast_id, nomineeProfileId: model.profile.id }}
    />
  );
}

function DesktopRow({ model, nomination, rank, offer }: { model: ProfilePageModel; nomination: SpeakerNomination; rank: number; offer: boolean }) {
  const podcast = nomination.podcast;
  const signatures = nomination.signatures ?? [];
  const voteCount = nomination.votes_count || signatures.length;
  return (
    <tr data-search-row data-search-text={podcast?.name ?? ""} data-board-key={nomination.podcast_id} className="transition-colors hover:bg-gray-50 dark:hover:bg-dld-white/[0.02]">
      <td className="px-4 py-3">
        <RankBadge rank={rank} />
      </td>
      <td className="px-4 py-3">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <SiteLink href={guestHref(model, nomination)} className="flex min-w-0 items-center gap-3">
            <ShowArtwork name={podcast?.name} src={podcast?.image_url} alt="" width={38} frameClassName="h-12 w-12" />
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-gray-900 dark:text-white">{podcast?.name || "Unnamed Podcast"}</p>
            </div>
          </SiteLink>
          <NominationStatusBadge badge={nomination.badge ?? null} />
        </div>
      </td>
      <td className="px-4 py-3 text-right">
        <span data-board-votes className="text-sm font-semibold text-gray-900 dark:text-white">{formatNumber(voteCount)}</span>
        {/* Under the vote count, not its own column: almost no row has money (P6a U4). */}
        <Badges model={model} nomination={nomination} className="mt-0.5 justify-end" />
      </td>
      <td className="px-4 py-3">
        <div className="flex justify-end">
          {signatures.length > 0 ? (
            <div className="flex items-center">
              <FanStack
                fans={signatures.slice(0, 4).map((sig, i) => ({
                  id: sig.id || String(i),
                  name: sig.display_name,
                  imageUrl: sig.signer?.image_url,
                }))}
                size={28}
                ariaLabel="Fans who voted"
              />
              {voteCount > 4 && <span className="ml-1.5 text-sm font-semibold text-gray-500">+{voteCount - 4}</span>}
            </div>
          ) : (
            <span className="text-xs text-gray-500">No fans yet</span>
          )}
        </div>
      </td>
      <td className="px-4 py-3">
        <div className="flex justify-end">
          <VoteCell model={model} nomination={nomination} offer={offer} />
        </div>
      </td>
    </tr>
  );
}

function MobileCard({ model, nomination, rank, offer }: { model: ProfilePageModel; nomination: SpeakerNomination; rank: number; offer: boolean }) {
  const podcast = nomination.podcast;
  const voteCount = nomination.votes_count || (nomination.signatures ?? []).length;
  return (
    <div
      data-search-row
      data-search-text={podcast?.name ?? ""}
      data-board-key={nomination.podcast_id}
      className="flex items-center gap-3 rounded-xl border border-gray-200 bg-white p-3 shadow-sm transition-colors hover:bg-gray-50 dark:border-dld-white/10 dark:bg-dld-white/[0.03] dark:shadow-none dark:hover:bg-dld-white/[0.05]"
    >
      <SiteLink href={guestHref(model, nomination)} className="flex min-w-0 flex-1 items-center gap-3">
        <RankBadge rank={rank} />
        <ShowArtwork name={podcast?.name} src={podcast?.image_url} alt="" width={34} frameClassName="h-11 w-11" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-gray-900 dark:text-white">{podcast?.name || "Unnamed Podcast"}</p>
          <NominationStatusBadge badge={nomination.badge ?? null} linked={false} className="mt-0.5" />
          <p className="text-xs text-gray-500">
            {formatNumber(voteCount)} {voteCount === 1 ? "vote" : "votes"}
          </p>
          <Badges model={model} nomination={nomination} />
        </div>
      </SiteLink>
      {/* The original's share opens the nomination rally (now the flow's rally entry). */}
      <SiteLink href={flowHref(model, nomination, "rally")} className="p-1 text-gray-400 transition-colors hover:text-dld-violet" aria-label="Share nomination">
        <Share className="h-3.5 w-3.5" />
      </SiteLink>
      <VoteCell model={model} nomination={nomination} offer={offer} />
    </div>
  );
}

// ─── Vote ────────────────────────────────────────────────────────────────────

function VoteCell({ model, nomination, offer }: { model: ProfilePageModel; nomination: SpeakerNomination; offer: boolean }) {
  const vote = (
    <SiteLink href={flowHref(model, nomination, "quick", offer)} className={cn(buttonVariants({ variant: "primary", size: "sm" }), ROW_VOTE)}>
      Vote
    </SiteLink>
  );
  return (
    <ViewerSlot id={`vote:${nomination.podcast_id}`} args={{ podcastSlug: nomination.podcast?.slug ?? null }}>
      {vote}
    </ViewerSlot>
  );
}

/** `NominationRowVoteButton`'s states on this board (a viewer hole): Vote (null keeps
 *  the link), else Shape (not yet shaped here), else Rally. Where pledging is shown, Shape
 *  becomes Pledge: the voted entry opens the pledge step, and a show that takes no pledges
 *  lands on Shape inside the flow instead. */
export async function ViewerVote({ model, podcastId, podcastSlug }: { model: ProfilePageModel; podcastId: string; podcastSlug: string | null }) {
  const nomination = { podcast_id: podcastId, podcast: podcastSlug ? { slug: podcastSlug } : null } as SpeakerNomination;
  const live = liveData(model);
  const voted = await live.voted();
  if (!voted.includes(nomination.podcast_id)) return null;
  const engaged = await live.engaged(voted.slice().sort().join(","));
  if (engaged.includes(nomination.podcast_id)) {
    return (
      <SiteLink href={flowHref(model, nomination, "rally")} className={cn(buttonVariants({ variant: "secondary", size: "sm" }), ROW_VOTE)}>
        Rally
      </SiteLink>
    );
  }
  if (model.pledgingUi) {
    return (
      <SiteLink href={flowHref(model, nomination, "voted", undefined, true)} className={ROW_PLEDGE}>
        Pledge
      </SiteLink>
    );
  }
  return (
    <button
      type="button"
      {...dialog("shape", {
        podcastId: nomination.podcast_id,
        podcastSlug: nomination.podcast?.slug ?? "",
        speakerXHandle: model.profile.x_handle ?? "",
        speakerProfileId: model.profile.id,
        guestName: model.displayName,
      })}
      className={cn(buttonVariants({ variant: "secondary", size: "sm" }), ROW_VOTE)}
    >
      Shape
    </button>
  );
}
