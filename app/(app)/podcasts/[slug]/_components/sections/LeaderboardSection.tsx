import { ViewerSlot } from "@/app/_shared/lib/viewer/slots";
import { AvatarPhoto } from "@/app/_shared/primitives/AvatarPhoto";
import { ArrowDownWideNarrow, Check, Clock, Eye, Flame, ListFilter, Share2, Trophy } from "lucide-react";
import { mapNominationsToV3Nominees } from "@/lib/podcast/v3Mappers";
import type { V3Nominee } from "@/lib/podcast/v3Types";
import { TaxonomyChips } from "@/components/ui/atoms/taxonomy/TaxonomyChips";
import { buttonVariants } from "@/components/ui/atoms/button/Button";
import { getCategoryLabel } from "@/constants/categories";
import { resolveDisplayTaxonomy } from "@/constants/taxonomyDisplay";
import s from "./LeaderboardSection.module.css";
import { nominateFlowHref } from "@/app/(standalone)/nominate/_lib/state";
import { SwapRegion } from "@/app/_shared/islands/SwapRegion";
import { SwapSortMenu } from "@/app/_shared/islands/SwapSortMenu";
import { SearchFilterRoot, SearchInline } from "@/app/_shared/islands/SearchFilter";
import { MoneyBadges as SharedMoneyBadges } from "@/app/_shared/sections/browse/MoneyBadges";
import { SectionShell } from "@/app/_shared/primitives/SectionShell";
import { ShowMoreLess } from "@/app/_shared/primitives/ShowMoreLess";
import { FanStack } from "@/app/_shared/primitives/FanStack";
import { NominationStatusBadge } from "@/app/_shared/sections/browse/NominationStatusBadge";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { resolveAvatarSrc } from "@/app/_shared/primitives/avatars";
import { wellFormed } from "@/app/_shared/lib/text";
import { paramPatch } from "@/app/_shared/lib/urlState";
import { cn, initialsFromName } from "@/utils/utils";
import { NOMINATIONS_MAX_PAGE, NOMINATIONS_PAGE_SIZE } from "../../_lib/loaders/bundles";
import { sectionTarget } from "../../_lib/requestModel";
import { liveData } from "../../_lib/liveModel";
import { loadLeaderboardBody } from "../../_lib/sectionActions";
import type { PodcastPageModel } from "../../_lib/pageModel";
import type { SectionProps } from "../../_lib/sectionTypes";
import { nominationsSubtitle } from "../../_lib/headings";
import { dialog, swap, swapCurrent } from "../primitives/delegated";
import { SECTION_CONTAINER, SECTION_FRAME } from "@/app/_shared/primitives/SectionFrame";
import { BoardVoteGlow } from "@/app/_shared/sections/play/islands/BoardVoteGlow";

/**
 * "Guest Leaderboard" — the server copy of `V3NominationLeaderboard` as
 * `V3PodcastPage` mounts it: the Frontrunners podium, search / category / sort
 * controls, the desktop table and mobile cards, "Load More", the Nominate CTAs.
 *
 * - **Rows** are the nominations route's (`_lib/loaders/nominations.ts`), mapped
 *   by the same `mapNominationsToV3Nominees`. Sort and category re-order /
 *   filter the LOADED rows exactly as the original's client-side `filtered`
 *   does — through `SwapRegion`, with the state in the URL
 *   (`?nominations_sort=`, `_category=`, `_page=`, applied on hydration). Search filters the rendered
 *   rows in place (`SearchFilter`, matched on name + handle).
 * - **Vote** is a link into the nominate flow's quick entry for the pair (the
 *   original's engage quick-vote modal), on the step the flow opens (the board's
 *   pledge offers, read in the board's statement: `model.data.nominationOffers`); whether the viewer already voted is
 *   per viewer, so each button streams on its own (the original's per-row
 *   `useQuickVote`, one read here). A row's share opens the flow's rally step
 *   (the original's `useEngageShare`).
 * - **The whole row is a link** (`data-row` → its View link, `PageEffects`).
 * - Money badges state the figures; the top-contributor hover and the admin
 *   status editor are not ported (podcast-app-router.md deviations; Admin Hub).
 * - **A vote on this page lands here at once** (`BoardVoteGlow`): the row's
 *   count steps up and glows, then the board is re-read. Rows carry
 *   `data-board-key` (`nomineeKey`), counts `data-board-votes`. The show's
 *   Swipe, which deals the same guests one at a time, is its own layout section
 *   (`PlaySections`), right after this one by default.
 */

const SORTS = [
  { id: "votes", label: "Top", icon: Trophy },
  { id: "trending", label: "Trending", icon: Flame },
  { id: "recent", label: "New", icon: Clock },
] as const;

const LEADERBOARD_URL_STATE = { section: "nominations", keys: ["page", "sort", "category"] } as const;

export type LeaderboardSort = (typeof SORTS)[number]["id"];

export interface LeaderboardState {
  page: number;
  sort: LeaderboardSort;
  /** A category slug, or "All". */
  category: string;
}

/** Clamp a state from the URL or from the client (a swap). */
export function parseLeaderboardState(raw: { page?: unknown; sort?: unknown; category?: unknown }): LeaderboardState {
  const page = Math.floor(Number(raw.page));
  const sort = SORTS.some((s) => s.id === raw.sort) ? (raw.sort as LeaderboardSort) : "votes";
  const category = typeof raw.category === "string" && raw.category && raw.category.length <= 50 ? raw.category : "All";
  return { page: Number.isFinite(page) && page > 0 ? Math.min(page, NOMINATIONS_MAX_PAGE) : 1, sort, category };
}

const CONTROL =
  "flex items-center p-2 rounded-lg border transition-colors";
const CONTROL_ON = "bg-dld-violet/10 text-dld-violet border-dld-violet/30";
const CONTROL_OFF =
  "bg-gray-50 dark:bg-dld-white/[0.03] text-gray-500 border-gray-200 dark:border-dld-white/10 hover:text-gray-700 dark:hover:text-gray-300";
const NOMINATE_BUTTON =
  "inline-block px-4 py-2 rounded-lg bg-dld-violet text-white text-sm font-medium font-author relative overflow-hidden gradient-btn transition-all duration-200 active:scale-95";
const HEAD_CELL = "py-3 text-xs font-medium text-gray-500 uppercase tracking-wider";

export async function LeaderboardSection({ model }: SectionProps) {
  // The default state (content tier); a URL naming another is applied on hydration (`urlState`).
  const state = parseLeaderboardState({});
  const body = await LeaderboardBody({ model, ...state });

  return (
    <SectionShell
      title={model.titleFor("nominations") ?? "Guest Leaderboard"}
      subtitle={nominationsSubtitle(model)}
      stuckTitle="default"
      headerRight={
        <SiteLink href={model.nominateHref} className={NOMINATE_BUTTON}>
          Nominate a Guest
        </SiteLink>
      }
      collapsible
      className={SECTION_FRAME}
      innerClassName={SECTION_CONTAINER}
    >
      <SearchFilterRoot rowSelector="[data-search-row]">
        <SwapRegion action={loadLeaderboardBody.bind(null, sectionTarget(model))} urlState={LEADERBOARD_URL_STATE}>
          {body}
        </SwapRegion>
      </SearchFilterRoot>
      <BoardVoteGlow scope={{ kind: "podcast", podcastId: model.podcast.id }} />
    </SectionShell>
  );
}

/** The board for one state — first paint and every swap. */
export async function LeaderboardBody({ model, page, sort, category }: { model: PodcastPageModel } & LeaderboardState) {
  const [{ rows, total }, offers] = await Promise.all([model.data.nominations(page * NOMINATIONS_PAGE_SIZE), model.data.nominationOffers(page * NOMINATIONS_PAGE_SIZE)]);
  // The mapper is typed with the prototype's `V3Nominee`; it fills the app type's fields too.
  // The board's chips are the NOMINATION's tags (podcast_nomination_metadata.tags), not
  // the mapper's categories-first row; the derived categories still drive the filter.
  const nominees: V3Nominee[] = mapNominationsToV3Nominees(rows, model.podcast.categories ?? []).map((n, i) => ({
    ...n,
    taxonomy: resolveDisplayTaxonomy([], rows[i].nomination_tags),
  }));
  const categories = Array.from(new Set(nominees.flatMap((n) => n.categories ?? []))).filter(Boolean);
  // A category no loaded row carries (a stale link) shows everything, not nothing.
  const active = categories.includes(category) ? category : "All";
  const shown = sortNominees(
    nominees.filter((n) => active === "All" || (n.categories ?? []).includes(active)),
    sort,
  );
  const top3 = nominees.filter((n) => n.rank >= 1 && n.rank <= 3);
  // Each row's pledge offer, read in the board's own statement: its Vote links the step the flow opens.
  const offerOf = (n: V3Nominee) => (n.slug ? (offers[n.slug] ?? false) : false);
  const hasMore = nominees.length < total && page < NOMINATIONS_MAX_PAGE;
  const podcastName = model.podcast.name;

  return (
    <div>
      <span hidden {...swapCurrent({ page, sort, category: active })} />

      {top3.length >= 3 && (
        <div className="mb-6 rounded-xl border border-gray-200 dark:border-dld-white/10 dark:backdrop-blur-sm bg-gray-50 dark:bg-dld-white/[0.02] overflow-hidden">
          <div className="h-px bg-gradient-to-r from-transparent via-dld-gold2/70 to-transparent animate-pulse" />
          <div className="px-5 pt-4 pb-0">
            <p className="text-base font-semibold text-gray-900 dark:text-white leading-tight">The Frontrunners</p>
            <p className="text-xs text-gray-500 mt-0.5">
              {podcastName ? `Competing to be ${podcastName}'s next guest` : "Competing to be the next guest"}
            </p>
          </div>
          <OlympicPodium top3={top3} podcastSlug={model.podcast.slug} />
        </div>
      )}

      <div className="flex items-center gap-1.5 mb-4">
        <SearchInline placeholder="Search nominees…" />
        {categories.length > 0 && (
          <SwapSortMenu
            value={active}
            menuLabel="Filter by category"
            title="Filter by category"
            align="start"
            contentClassName="w-48 max-h-64 overflow-y-auto"
            className={cn(CONTROL, active !== "All" ? CONTROL_ON : CONTROL_OFF)}
            triggerLabel={<ListFilter className="w-4 h-4" />}
            items={["All", ...categories].map((c) => ({
              value: c,
              label: <span>{c === "All" ? "All" : getCategoryLabel(c)}</span>,
              state: { category: c },
              href: paramPatch("nominations", { category: c === "All" ? null : c }),
            }))}
          />
        )}
        <SwapSortMenu
          value={sort}
          menuLabel="Sort by"
          title="Sort"
          align="start"
          contentClassName="w-44"
          className={cn(CONTROL, sort !== "votes" ? CONTROL_ON : CONTROL_OFF)}
          triggerLabel={<ArrowDownWideNarrow className="w-4 h-4" />}
          items={SORTS.map((s) => ({
            value: s.id,
            label: (
              <div className="flex items-center gap-2">
                <s.icon className="w-3.5 h-3.5" />
                <span>{s.label}</span>
              </div>
            ),
            state: { sort: s.id },
            href: paramPatch("nominations", { sort: s.id === "votes" ? null : s.id }),
          }))}
        />
      </div>

      {/* A sort / category swap's skeleton (hidden otherwise). */}
      <div aria-hidden className="hidden group-data-[loading=replace]/swap:block space-y-3">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="h-16 rounded-xl bg-gray-100 dark:bg-white/[0.04] animate-pulse" />
        ))}
      </div>

      <div className="group-data-[loading=replace]/swap:hidden group-data-[loading=more]/swap:opacity-60 group-data-[loading=more]/swap:pointer-events-none transition-opacity">
        <div className="hidden md:block rounded-xl border border-gray-200 dark:border-dld-white/10 overflow-hidden dark:backdrop-blur-sm">
          <table className="w-full">
            <thead>
              <tr className="bg-gray-50 dark:bg-dld-white/[0.02] border-b border-gray-100 dark:border-dld-white/5">
                <th className={`pl-4 pr-2 text-left w-10 ${HEAD_CELL}`}>#</th>
                <th className={`pl-2 pr-4 text-left ${HEAD_CELL}`}>Nominee</th>
                <th className={`px-4 text-left w-36 ${HEAD_CELL}`}>Tags</th>
                <th className={`px-4 text-right w-24 ${HEAD_CELL}`}>Votes</th>
                <th className={`px-4 text-right w-40 ${HEAD_CELL}`}>Recent Voters</th>
                <th className={`px-4 text-right w-64 ${HEAD_CELL}`}></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-dld-white/5">
              {shown.map((nominee) => (
                <DesktopRow key={nomineeKey(nominee)} model={model} nominee={nominee} offer={offerOf(nominee)} />
              ))}
            </tbody>
          </table>
        </div>

        <div className="md:hidden space-y-2">
          {shown.map((nominee) => (
            <MobileCard key={nomineeKey(nominee)} model={model} nominee={nominee} offer={offerOf(nominee)} />
          ))}
        </div>

        <ShowMoreLess
          className="mt-4"
          less={page > 1 ? { attrs: swap({ page: 1, sort, category: active }, { kind: "more", href: paramPatch("nominations", { page: null }), scroll: true }) } : null}
          more={hasMore ? { attrs: swap({ page: page + 1, sort, category: active }, { kind: "more", href: paramPatch("nominations", { page: page + 1 }) }) } : null}
        />
      </div>

      <div className="mt-4 text-center">
        <SiteLink href={model.nominateHref} className="text-sm text-dld-violet hover:text-dld-violet/80 transition-colors">
          + Nominate a Guest
        </SiteLink>
      </div>
    </div>
  );
}

/** The original's `filtered.sort(...)`: `trendDelta` is 0 on this board (no `days` window), so Trending keeps rank order. */
function sortNominees(list: V3Nominee[], sort: LeaderboardSort): V3Nominee[] {
  return [...list].sort((a, b) => {
    if (sort === "trending") return b.trendDelta - a.trendDelta;
    if (sort === "recent") return b.rank - a.rank;
    return a.rank - b.rank;
  });
}

// Guest URLs are canonical on the profile slug; an X-less nominee has no handle.
function guestHref(podcastSlug: string, nominee: V3Nominee) {
  return `/podcasts/${podcastSlug}/guests/${nominee.slug ?? nominee.xHandle.replace("@", "")}`;
}

function nomineeKey(nominee: V3Nominee) {
  return nominee.slug ?? (nominee.xHandle || nominee.name);
}

/** The row's link into the flow; a vote (`quick`) takes the pair's pledge offer, so it links the step the flow opens. */
function flowHref(model: PodcastPageModel, nominee: V3Nominee, entry: "quick" | "rally", pledgeOffer?: boolean) {
  return nominateFlowHref({ entry, podcast: model.podcast.slug, guest: nominee.slug ?? null, returnTo: model.pagePath, pledgeOffer });
}

// ─── Rows ────────────────────────────────────────────────────────────────────

function DesktopRow({ model, nominee, offer }: { model: PodcastPageModel; nominee: V3Nominee; offer: boolean }) {
  const href = guestHref(model.podcast.slug, nominee);
  const chips = nominee.taxonomy ?? [];
  return (
    <tr
      data-row
      data-search-row
      data-search-text={`${nominee.name} ${nominee.xHandle}`}
      data-board-key={nomineeKey(nominee)}
      className={s.row}
    >
      <td className="pl-4 pr-2 py-3">
        <RankBadge rank={nominee.rank} />
      </td>
      <td className="pl-2 pr-4 py-3">
        <div className="flex items-center gap-3">
          <BoardAvatar name={nominee.name} image={nominee.image} speaker={nominee.rank <= 3} />
          <div>
            <p className="text-sm font-medium text-gray-900 dark:text-white">{wellFormed(nominee.name)}</p>
            <p className="text-xs text-gray-500">{nominee.xHandle}</p>
          </div>
          <NominationStatusBadge badge={nominee.badge ?? null} />
        </div>
      </td>
      <td className="px-4 py-3">
        {chips.length === 0 ? <span className="text-xs text-gray-400 dark:text-gray-600">—</span> : <TaxonomyChips chips={chips} max={1} />}
      </td>
      <td className="px-4 py-3 text-right">
        <span data-board-votes className="text-sm font-semibold text-gray-900 dark:text-white">{nominee.voteCount}</span>
        <MoneyBadges nominee={nominee} podcastId={model.podcast.id} pledgingUi={model.pledgingUi} className="mt-0.5 justify-end" />
      </td>
      <td className="px-4 py-3">
        <div className="flex justify-end">
          <VoterAvatars nominee={nominee} />
        </div>
      </td>
      <td className="px-4 py-3 text-right">
        <div className="flex items-center justify-end gap-2">
          <VoteCell model={model} nominee={nominee} offer={offer} />
          <SiteLink
            href={href}
            prefetch={false}
            data-row-link
            className={s.view}
          >
            <Eye className="w-3.5 h-3.5" />
            View
          </SiteLink>
          <SiteLink
            href={flowHref(model, nominee, "rally")}
            className={s.share}
            title="Share"
            aria-label={`Share ${nominee.name}`}
          >
            <Share2 className="w-3.5 h-3.5" />
          </SiteLink>
        </div>
      </td>
    </tr>
  );
}

/** The vote button is a sibling of the card's content, as in the original. The
 *  name is the card's link; a tap anywhere else on the card follows it. No money
 *  badges: the original gives them `hidden xs:inline-flex`, and there is no `xs`
 *  screen, so they are meant hidden here (its module CSS wins the cascade and
 *  shows them, overflowing the card, once its client refetch brings the figures). */
function MobileCard({ model, nominee, offer }: { model: PodcastPageModel; nominee: V3Nominee; offer: boolean }) {
  return (
    <div
      data-row
      data-search-row
      data-search-text={`${nominee.name} ${nominee.xHandle}`}
      data-board-key={nomineeKey(nominee)}
      className={s.card}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <RankBadge rank={nominee.rank} />
        <BoardAvatar name={nominee.name} image={nominee.image} speaker={nominee.rank <= 3} />
        {/* Every card is one height (two name lines and the tag line), so the board's skeleton fits
            any show: a shorter name centres in the same box. */}
        <div className="flex min-h-14 min-w-0 flex-1 flex-col justify-center">
          <SiteLink
            href={guestHref(model.podcast.slug, nominee)}
            prefetch={false}
            data-row-link
            className="text-sm font-medium text-gray-900 dark:text-white leading-snug line-clamp-2"
          >
            {wellFormed(nominee.name)}
          </SiteLink>
          <div className="flex items-center gap-1.5 mt-0.5 min-w-0">
            <TaxonomyChips chips={nominee.taxonomy ?? []} max={1} variant="text" />
            <span className="flex items-center flex-shrink-0">
              <NominationStatusBadge badge={nominee.badge ?? null} linked={false} />
            </span>
          </div>
        </div>
        <div className="flex items-center gap-1.5 flex-shrink-0">
          <VoterStack nominee={nominee} />
          <SiteLink
            href={flowHref(model, nominee, "rally")}
            className={s.share}
            aria-label={`Share ${nominee.name}`}
          >
            <Share2 className="w-3.5 h-3.5" />
          </SiteLink>
        </div>
      </div>
      <VoteCell model={model} nominee={nominee} offer={offer} mobile />
    </div>
  );
}

// ─── Vote ────────────────────────────────────────────────────────────────────

/** The pending and Voted states (rare: signed in only) keep the atom's variants. */
const voteBox = (mobile: boolean) => cn("h-8 px-3 text-sm", mobile ? "w-20 flex-shrink-0" : "w-24");

/** A viewer slot: the Vote link (the signed-out answer), or the viewer's Voted from its hole. */
function VoteCell({ model, nominee, offer, mobile = false }: { model: PodcastPageModel; nominee: V3Nominee; offer: boolean; mobile?: boolean }) {
  const vote = (
    <SiteLink href={flowHref(model, nominee, "quick", offer)} className={`${mobile ? s.voteMobile : s.vote} gradient-btn`}>
      Vote
    </SiteLink>
  );
  if (!nominee.profileId) return vote;
  return <ViewerSlot id={`vote:${nominee.profileId}:${mobile ? "m" : "d"}`}>{vote}</ViewerSlot>;
}

/** The viewer's Voted button for a row they voted on; null keeps the Vote link (a viewer hole). */
export async function ViewerVoted({ model, profileId, mobile }: { model: PodcastPageModel; profileId: string; mobile: boolean }) {
  const voted = await liveData(model).voted();
  if (!voted.includes(profileId)) return null;
  return (
    <button type="button" disabled className={cn(buttonVariants({ variant: "ghost", size: "sm" }), voteBox(mobile), "disabled:opacity-100")}>
      <Check className="h-3.5 w-3.5 text-dld-goldInk" />
      Voted
    </button>
  );
}

// ─── Pieces ──────────────────────────────────────────────────────────────────

function RankBadge({ rank }: { rank: number }) {
  const tone = rank === 1 ? s.rank1 : rank === 2 ? s.rank2 : rank === 3 ? s.rank3 : s.rankN;
  return <span className={`${s.rank} ${tone}`}>{rank}</span>;
}


/**
 * The `Avatar` atom as the board uses it (`md`, or `lg` on the podium): a gold
 * ring for the top three, else a plain circle with teal initials. The initials
 * sit under the photo, an `AvatarPhoto` that is hidden if it fails (`ImageFallbacks`).
 */
function BoardAvatar({
  name,
  image,
  speaker,
  size = "md",
  className,
}: {
  name: string;
  image?: string | null;
  speaker: boolean;
  size?: "md" | "lg";
  className?: string;
}) {
  const src = resolveAvatarSrc(image);
  const box = size === "lg" ? "size-12" : "size-10";
  // A fixed box: a 1x/2x pair, not the 17-width `fill` srcset the atom emits per avatar.
  const px = size === "lg" ? 48 : 40;
  const initials = wellFormed(initialsFromName(name));
  const text = size === "lg" ? "text-base" : "text-sm";
  if (speaker) {
    return (
      <div className={cn("relative inline-block rounded-full flex-shrink-0", box, className)}>
        <div className="absolute inset-0 rounded-full bg-gradient-to-r from-dld-gold1 via-dld-gold2 to-dld-gold3 p-[2px]">
          <div className="w-full h-full rounded-full bg-white dark:bg-[#0e0b16] p-[2px]">
            <div className="relative w-full h-full rounded-full overflow-hidden">
              <div className={cn("person-initials w-full h-full flex items-center justify-center rounded-full font-bold", text)}>
                {initials}
              </div>
              {src && <AvatarPhoto src={src} alt="" width={px} height={px} className="absolute inset-0 h-full w-full object-cover rounded-full" />}
            </div>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className={cn(s.plain, className)}>
      <div className="relative w-full h-full">
        <div className={s.initials}>
          {initials}
        </div>
        {src && <AvatarPhoto src={src} alt="" width={px} height={px} className="absolute inset-0 h-full w-full object-cover rounded-full" />}
      </div>
    </div>
  );
}

function votersDialog(nominee: V3Nominee) {
  return dialog("voters", { name: nominee.name, xHandle: nominee.xHandle, voteCount: String(nominee.voteCount) });
}

function voterFans(nominee: V3Nominee, count: number) {
  return (nominee.voters ?? []).slice(0, count).map((voter, i) => ({
    id: `${voter.handle || voter.name}-${i}`,
    name: voter.name,
    imageUrl: voter.avatar,
  }));
}

/** Desktop: up to four voters, then "+N" — the button that opens every fan. */
function VoterAvatars({ nominee }: { nominee: V3Nominee }) {
  const fans = voterFans(nominee, 4);
  if (fans.length === 0) return null;
  const overflow = nominee.voteCount - fans.length;
  return (
    <div className="flex items-center">
      <FanStack fans={fans} size={28} ariaLabel={`Fans who voted for ${nominee.name}`} />
      {overflow > 0 && (
        <button
          type="button"
          {...votersDialog(nominee)}
          aria-label={`View all ${nominee.voteCount} fans who voted for ${nominee.name}`}
          className={s.moreFans}
        >
          +{overflow}
        </button>
      )}
    </div>
  );
}

/** Mobile: three voters as one tappable stack, then the total. */
function VoterStack({ nominee }: { nominee: V3Nominee }) {
  const fans = voterFans(nominee, 3);
  return (
    <div className="flex items-center gap-2">
      {fans.length > 0 && (
        <button
          type="button"
          {...votersDialog(nominee)}
          aria-label={`View all ${nominee.voteCount} fans who voted for ${nominee.name}`}
          className="flex items-center dark:[--fan-stack-gap:#16131d]"
        >
          <FanStack fans={fans} size={26} />
        </button>
      )}
      <span className="text-sm font-semibold text-gray-900 dark:text-white tabular-nums">{nominee.voteCount}</span>
    </div>
  );
}

/** `NominationMoneyBadges` (the shared server copy): the figures, hidden at zero (pledges only where
 *  pledging shows), each with its lazy top-contributors hover. */
function MoneyBadges({
  nominee,
  podcastId,
  pledgingUi,
  className,
}: {
  nominee: V3Nominee;
  podcastId: string;
  pledgingUi: boolean;
  className?: string;
}) {
  return (
    <SharedMoneyBadges
      pledgeTotalCents={nominee.pledgeTotalCents}
      boostTotalCents={nominee.boostTotalCents}
      pledgingUi={pledgingUi}
      className={className}
      hover={nominee.profileId ? { podcastId, nomineeProfileId: nominee.profileId } : undefined}
    />
  );
}

// ─── Podium ──────────────────────────────────────────────────────────────────

const PODIUM = {
  1: { barH: 96, barGradient: "from-dld-gold1/25 to-dld-gold3/10", barBorder: "border-dld-gold2/40", glow: "shadow-[0_0_22px_rgba(251,191,36,0.35)]", nameColor: "text-dld-goldInk", voteColor: "text-dld-gold1/70" },
  2: { barH: 68, barGradient: "from-gray-300/18 to-gray-400/8", barBorder: "border-gray-400/30", glow: "shadow-[0_0_14px_rgba(209,213,219,0.2)]", nameColor: "text-gray-700 dark:text-gray-200", voteColor: "text-gray-500" },
  3: { barH: 48, barGradient: "from-amber-700/22 to-amber-800/10", barBorder: "border-amber-700/35", glow: "shadow-[0_0_12px_rgba(180,83,9,0.22)]", nameColor: "text-amber-400", voteColor: "text-amber-600/80" },
} as const;

const MOBILE_BAR_SCALE = 0.6;

/** Olympic order: 2nd left, 1st centre, 3rd right. */
function OlympicPodium({ top3, podcastSlug }: { top3: V3Nominee[]; podcastSlug: string }) {
  const [first, second, third] = [...top3].sort((a, b) => a.rank - b.rank);
  return (
    <div className="flex items-end justify-center gap-2 sm:gap-3 px-4 pt-2 pb-0 mb-6 sm:mb-8">
      {[second, first, third].map((nominee) => {
        const cfg = PODIUM[nominee.rank as 1 | 2 | 3];
        return (
          <SiteLink key={nomineeKey(nominee)} href={guestHref(podcastSlug, nominee)} prefetch={false} className="flex flex-col items-center group">
            <div className="flex flex-col items-center mb-1.5 sm:mb-2">
              <BoardAvatar
                name={nominee.name}
                image={nominee.image}
                speaker
                size="lg"
                className={`transition-transform duration-200 group-hover:scale-105 ${cfg.glow}`}
              />
              <p className={`text-[11px] sm:text-xs font-semibold ${cfg.nameColor} mt-1.5 sm:mt-2 text-center max-w-[72px] sm:max-w-[84px] truncate leading-tight`}>
                {wellFormed(nominee.name.split(" ")[0])}
              </p>
              <p className={`text-[10px] sm:text-[11px] font-medium ${cfg.voteColor} mt-0.5`}>
                {nominee.voteCount} {nominee.voteCount === 1 ? "vote" : "votes"}
              </p>
            </div>
            <div
              className={`w-20 sm:w-28 rounded-t-md bg-gradient-to-b ${cfg.barGradient} border-t border-x ${cfg.barBorder} dark:backdrop-blur-sm transition-all duration-200 group-hover:brightness-125 h-[var(--bar-h-mobile)] sm:h-[var(--bar-h)]`}
              style={{ "--bar-h": `${cfg.barH}px`, "--bar-h-mobile": `${Math.round(cfg.barH * MOBILE_BAR_SCALE)}px` } as React.CSSProperties}
            />
          </SiteLink>
        );
      })}
    </div>
  );
}
