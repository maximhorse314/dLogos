import Image from "next/image";
import { Mic, Play, Users, Video } from "lucide-react";
import { toPledgeLeaderboard, type PledgeLeaderboardRow } from "@/lib/pledging/leaderboard";
import { cn, getAvatarImageUrl } from "@/utils/utils";
import { profileUrl as canonicalProfileUrl } from "@/lib/seo/profileUrl";
import { withProfileView } from "@/lib/profile/viewOverride";
import type { LiveSectionProps, SectionProps } from "../../_lib/sectionTypes";
import type { NominationBoosting, NominationCore, NominationPledging, NominationSections, SignaturesPage, SignatureFilter } from "../../_lib/types";
import type { NominationPageModel } from "../../_lib/pageModel";
import { loadSignaturesPage } from "../../_lib/gapLoaders";
import { hrefWith, paramPatch, readIntParam, readParam } from "@/app/_shared/lib/urlState";
import { swapTarget } from "../../_lib/swapView";
import { loadSupportersBody } from "../../_lib/sectionActions";
import type { NominationLiveModel } from "../../_lib/liveModel";
import { SwapRegion } from "@/app/_shared/islands/SwapRegion";
import { SwapTabs } from "@/app/_shared/islands/SwapTabs";
import { SearchFilterRoot, SearchInputRow, SearchToggleButton } from "@/app/_shared/islands/SearchFilter";
import { RowsSkeleton } from "@/app/_shared/primitives/SectionSkeleton";
import { SectionShell } from "@/app/_shared/primitives/SectionShell";
import { ShowMoreLess } from "@/app/_shared/primitives/ShowMoreLess";
import { HexagonVoterAvatar, twoInitials } from "@/app/_shared/primitives/avatars";
import { PILL_BAR_CLASS, PILL_LABEL_CLASS, PILL_TAB_CLASS, PILL_TABS_LIST_CLASS } from "@/app/_shared/primitives/pillTabs";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { dialog, swap, swapCurrent } from "../primitives/delegated";
import { imageUrlOr } from "@/lib/images/renderable";

/**
 * "Supporters" — server copy of `components/podcast/v2/NominationSupportersSection.tsx`
 * as the Pages route mounts it.
 *
 * The tabs are different datasets, so only the active tab's rows are read and
 * sent. `SupportersBody` (tab bar + panel) renders with the page for the
 * initial state; a tab tap or Show more / Show less (page N shows 6·N rows) goes
 * through `SwapRegion`: skeleton, then `loadSupportersBody` renders the same
 * body for the new state on the server. `?supporters_tab=` / `?supporters_page=`
 * pick the initial state (deep links, reloads).
 *
 * Search (`SearchFilterRoot`) filters whatever rows are currently rendered —
 * the same substring match the canonical runs over its loaded list — via a
 * `MutationObserver` so it keeps working across a tab swap.
 *
 * Not reproduced: admin feature / delete controls, and the owner's
 * edit-comment pencil.
 */

const DEFAULT_TITLE = "Supporters";
const PAGE_SIZE = 6;

type FilterTab = "featured" | "boosting" | "pledging" | "all" | "comments" | "media";

interface Signature {
  id: string;
  signer_id?: string | null;
  first_name: string | null;
  last_name: string | null;
  display_name?: string | null;
  is_public: boolean;
  comment?: string | null;
  is_featured: boolean;
  created_at: string;
  source?: "app" | "x" | null;
  content_url?: string | null;
  signer?: { id: string; slug?: string | null; avatar_url?: string | null; x_handle?: string | null } | null;
  boosted?: boolean;
  boost_amount_cents?: number | null;
}

interface Video {
  id: string;
  media_type?: "video" | "audio";
  mux_playback_id?: string | null;
  duration_seconds?: number | null;
  is_featured?: boolean;
  created_at: string;
  signature?:
    | (Partial<Pick<Signature, "id" | "source" | "content_url" | "comment" | "boosted" | "boost_amount_cents">> & {
        first_name?: string | null;
        last_name?: string | null;
        display_name?: string | null;
        is_featured?: boolean;
        signer?: { id: string; slug?: string | null; avatar_url?: string | null; x_handle?: string | null } | null;
      })
    | null;
}

interface VoiceItem {
  id: string;
  type: "video" | "audio" | "comment" | "signature";
  displayName: string;
  initials: string;
  content: string;
  createdAt: string;
  avatarUrl?: string | null;
  source?: "app" | "x" | null;
  contentUrl?: string | null;
  voterHandle?: string | null;
  /** The voter's profile slug — what their profile is linked by. */
  voterSlug?: string | null;
  isPublic?: boolean;
  boosted?: boolean;
  boostAmountCents?: number;
  pledged?: boolean;
  pledgeAmountCents?: number;
  video?: Video;
  comment?: string | null;
}

// ── helpers copied from the canonical ("use client") module ─────────────────

/** Some votes carry only a display name ("Bonnie W.", empty first and last name), so
 *  fall back to it rather than render an empty hexagon. */
function getInitials(firstName: string | null | undefined, lastName: string | null | undefined, displayName?: string | null): string {
  const fromNames = `${firstName?.trim()[0] || ""}${lastName?.trim()[0] || ""}`.toUpperCase();
  return fromNames || (displayName?.trim() ? twoInitials(displayName) : "");
}

function getDisplayName(signature: Signature): string {
  if (signature.display_name) return signature.display_name;
  if (!signature.is_public) return "Anonymous";
  return `${signature.first_name ?? ""} ${signature.last_name ?? ""}`.trim();
}

/** Server clock, fixed locale — the canonical's `toLocaleDateString()` runs in
 *  the viewer's browser. */
function formatTimeAgo(timestamp: string): string {
  const date = new Date(timestamp);
  const diffInHours = Math.floor((Date.now() - date.getTime()) / (1000 * 60 * 60));
  const diffInDays = Math.floor(diffInHours / 24);
  if (diffInHours < 1) return "Just now";
  if (diffInHours < 24) return `${diffInHours}h ago`;
  if (diffInDays < 7) return `${diffInDays}d ago`;
  return date.toLocaleDateString("en-US");
}

const byNewest = (a: VoiceItem, b: VoiceItem) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();

function voiceFromSignature(sig: Signature): VoiceItem {
  const hasComment = !!sig.comment && !!sig.comment.trim();
  return {
    id: sig.id,
    type: hasComment ? "comment" : "signature",
    displayName: getDisplayName(sig),
    initials: sig.is_public ? getInitials(sig.first_name, sig.last_name, sig.display_name) : "??",
    content: hasComment ? sig.comment! : "Voted",
    createdAt: sig.created_at,
    avatarUrl: getAvatarImageUrl(sig.signer?.avatar_url),
    source: sig.source,
    contentUrl: sig.content_url ?? null,
    voterHandle: sig.signer?.x_handle ?? null,
    voterSlug: sig.signer?.slug ?? null,
    isPublic: sig.is_public,
    boosted: !!sig.boosted,
    boostAmountCents: sig.boosted ? sig.boost_amount_cents ?? undefined : undefined,
    comment: sig.comment,
  };
}

function voiceFromVideo(video: Video): VoiceItem {
  const sig = video.signature;
  const displayName = sig?.display_name || (sig ? `${sig.first_name ?? ""} ${sig.last_name ?? ""}`.trim() : "Anonymous");
  const mediaType = video.media_type || "video";
  return {
    id: video.id,
    type: mediaType,
    displayName,
    initials: sig ? getInitials(sig.first_name, sig.last_name, displayName) : "??",
    content: `${mediaType === "audio" ? "Audio" : "Video"} testimonial`,
    createdAt: video.created_at,
    avatarUrl: getAvatarImageUrl(sig?.signer?.avatar_url),
    source: sig?.source,
    contentUrl: sig?.content_url ?? null,
    voterHandle: sig?.signer?.x_handle ?? null,
    voterSlug: sig?.signer?.slug ?? null,
    isPublic: true,
    boosted: !!sig?.boosted,
    boostAmountCents: sig?.boosted ? sig?.boost_amount_cents ?? undefined : undefined,
    video,
    comment: sig?.comment,
  };
}

/** Signatures + approved videos as one recency-ordered list. The canonical
 *  dedupes on `video.signature.id`, which neither video read returns, so it
 *  never drops a row — reproduced as-is. */
function mergeWithVideos(videos: Video[], signatures: Signature[]): VoiceItem[] {
  const withVideos = new Set(videos.filter((v) => v.signature?.id).map((v) => v.signature!.id));
  return [
    ...videos.map(voiceFromVideo),
    ...signatures.filter((s) => !withVideos.has(s.id)).map(voiceFromSignature),
  ].sort(byNewest);
}

function playbackDialog(voice: VoiceItem) {
  return dialog("video", {
    playbackId: voice.video?.mux_playback_id,
    mediaType: voice.type === "audio" ? "audio" : "video",
    voterName: voice.displayName,
    voterAvatarUrl: voice.avatarUrl,
    comment: voice.comment,
  });
}

const EMPTY_PAGE: SignaturesPage = { signatures: [], pagination: { page: 1, limit: 0, total: 0, totalPages: 1, hasMore: false } };

export type SupportersTab = FilterTab;

/** Where the panel's rows come from. On the page these are the wave's
 *  in-flight promises; in the tab-switch Server Action they are the same
 *  `cache()`d loaders called fresh — one data path either way. */
export interface SupportersSources {
  sections: () => Promise<NominationSections>;
  boosting: () => Promise<NominationBoosting>;
  pledging: () => Promise<NominationPledging | null>;
  /** Page one of the comment stream. */
  comments: () => Promise<SignaturesPage>;
  /** A bigger slice of a signature stream (only needed past page one). */
  slice: (filter: SignatureFilter, limit: number) => Promise<SignaturesPage> | null;
  /** The pledge totals (the Pledging tab's private-backer line), as they are now. */
  pledgeStats: () => Promise<any>;
}

/** The page's sources: the live holes' reads (`model.data`), and a bigger slice past page one. */
export function supportersSources(model: NominationLiveModel): SupportersSources {
  const { core } = model;
  const ids = core.ids;
  const sectionsP = model.data.sections();
  return {
    sections: () => sectionsP,
    boosting: model.data.boosting,
    pledging: model.data.pledging,
    comments: model.data.comments,
    slice: (filter, limit) => (ids ? loadSignaturesPage(ids.podcastId, ids.nomineeProfileId, core.moneyFlagGates.boosted, core.moneyFlagGates.pledged, filter, limit) : null),
    pledgeStats: () => model.data.tally().then((t) => t.pledgeStats),
  };
}

/** The section's title and subtitle (the skeleton fit sizes the header with the same words). */
export function supportersHeading(model: Pick<NominationPageModel, "titleFor" | "subtitleFor" | "core">): { title: string; subtitle: string };
/** A live hole passes the live vote count (`data.tally()`). */
export function supportersHeading(model: Pick<NominationPageModel, "titleFor" | "subtitleFor">, signatureCount: number): { title: string; subtitle: string };
export function supportersHeading(
  model: Pick<NominationPageModel, "titleFor" | "subtitleFor"> & { core?: Pick<NominationCore, "signatureCount"> },
  signatureCount?: number,
) {
  const totalCount = (signatureCount ?? model.core?.signatureCount) || 0;
  return {
    title: model.titleFor("supporters") ?? DEFAULT_TITLE,
    subtitle: model.subtitleFor("supporters") ?? `${totalCount.toLocaleString("en-US")} people catalyzing dialogue`,
  };
}

export async function SupportersSection({ model }: LiveSectionProps) {
  const requestedTab = readParam(model, "supporters", "tab") as FilterTab | null;
  const page = readIntParam(model, "supporters", "page", 1);
  const target = swapTarget(model);
  const [body, tally] = await Promise.all([
    SupportersBody({ ready: model, sources: supportersSources(model), tab: requestedTab, page }),
    model.data.tally(),
  ]);
  if (!body || !target) return null;

  const { title, subtitle } = supportersHeading(model, tally.signatureCount);

  return (
    <SectionShell
      title={title}
      subtitle={subtitle}
      className="pt-10 sm:pt-16 border-t border-[#342249]/10 dark:border-white/10 scroll-mt-24"
    >
      <SearchFilterRoot rowSelector="[data-search-row]">
        <SwapRegion action={loadSupportersBody.bind(null, target)}>{body}</SwapRegion>
      </SearchFilterRoot>
    </SectionShell>
  );
}

/** The search toggle and field, in the section pills' shape (`primitives/pillTabs`). */
const SEARCH_TOGGLE_CLASS =
  "shrink-0 rounded-full p-2 text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900 dark:hover:bg-white/5 dark:hover:text-white";
const SEARCH_INPUT_CLASS =
  "h-10 w-full max-w-md rounded-full border border-[#342249]/15 bg-transparent px-4 text-sm text-dld-ink placeholder:text-dld-ink/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-dld-violet/40 dark:border-white/15 dark:text-white dark:placeholder:text-white/40";

/** An empty tab: the icon and line, in the page's ink. */
function EmptyPanel({ icon: Icon, message }: { icon: typeof Users; message: string }) {
  return (
    <div className="py-16 text-center">
      <Icon className="w-12 h-12 mx-auto text-dld-ink/20 dark:text-white/20 mb-4" />
      <p className="text-dld-ink/60 dark:text-white/60">{message}</p>
    </div>
  );
}

/**
 * The tab bar + the active tab's panel, for one state. Rendered with the page
 * (first tab, first page) and again by `loadSupportersBody` for every tab tap or
 * page — the same markup either way. Only the chosen tab's rows are read.
 * Returns null when the canonical would render no section at all.
 */
export async function SupportersBody({
  ready,
  sources,
  tab,
  page,
}: {
  ready: { boostReady: boolean; pledgeReady: boolean };
  sources: SupportersSources;
  tab: FilterTab | null;
  page: number;
}) {
  const sectionsP = sources.sections();

  // Which tabs exist comes from the sections bundle (already read by the page).
  const sections = await sectionsP;
  const featuredSignatures = sections.featuredSignatures as Signature[];
  const videos = ((sections.videos ?? []) as Video[]).filter((v) => !!v);

  // The canonical renders nothing only when every source is empty — backers and
  // boosters who never voted still count. (By the lists' totals: a swap reads only its own tab's rows.)
  if (sections.totalSignatures === 0 && sections.totalFeaturedSignatures === 0) {
    const [boosting, pledging] = await Promise.all([sources.boosting(), sources.pledging()]);
    if ((boosting.boosts?.length ?? 0) === 0 && (pledging?.board?.length ?? 0) === 0) return null;
  }

  const featuredVideos = videos.filter((v) => v.is_featured || v.signature?.is_featured);
  const hasFeaturedItems = sections.totalFeaturedSignatures > 0 || featuredSignatures.length > 0 || featuredVideos.length > 0;

  const tabs: { key: FilterTab; label: string }[] = [{ key: "all", label: "All Voters" }];
  if (hasFeaturedItems) tabs.push({ key: "featured", label: "Featured" });
  if (ready.boostReady) tabs.push({ key: "boosting", label: "Boosting" });
  if (ready.pledgeReady) tabs.push({ key: "pledging", label: "Pledging" });
  tabs.push({ key: "comments", label: "Comments" });
  if (videos.length > 0) tabs.push({ key: "media", label: "Media" });

  const defaultTab: FilterTab = hasFeaturedItems ? "featured" : "all";
  const activeTab: FilterTab = tab && tabs.some((t) => t.key === tab) ? tab : defaultTab;

  // Awaited here, not rendered as an async element: a Server Action's result
  // must arrive complete. An unresolved async child would suspend on the client
  // after the swap and pull in the section's Suspense fallback — a second
  // skeleton after the rows skeleton.
  const panel = await SupportersPanel({ sources, tab: activeTab, page });

  return (
    <>
      <span hidden {...swapCurrent({ tab: activeTab, page })} />
      <SwapTabs
        value={activeTab}
        items={tabs.map((t) => ({
          value: t.key,
          label: <span className={PILL_LABEL_CLASS}>{t.label}</span>,
          state: { tab: t.key, page: 1 },
          href: paramPatch("supporters", { tab: t.key, page: null }),
        }))}
        className={PILL_BAR_CLASS}
        listClassName={PILL_TABS_LIST_CLASS}
        triggerClassName={PILL_TAB_CLASS}
        trailing={<SearchToggleButton label="Search supporters" className={SEARCH_TOGGLE_CLASS} />}
      />

      <SearchInputRow placeholder="Search supporters..." className="mb-6" inputClassName={SEARCH_INPUT_CLASS} />

      {/* The tab swap's one skeleton (hidden otherwise; the section's streaming
          fallback covers first load). Row pitch ≈ a supporter row's. */}
      <RowsSkeleton className="hidden group-data-[loading=replace]/swap:block pt-5 space-y-12" />
      <div className="group-data-[loading=replace]/swap:hidden group-data-[loading=more]/swap:opacity-60 group-data-[loading=more]/swap:pointer-events-none transition-opacity">
        {panel}
      </div>
    </>
  );
}

/**
 * One tab's rows + its footers and Show more / Show less. Rendered with the
 * page for the first tab; afterwards by `loadSupportersPanel` (a Server Action)
 * when the fan switches tab or pages — only this panel's data is read.
 */
export async function SupportersPanel({
  sources,
  tab,
  page,
}: {
  sources: SupportersSources;
  tab: FilterTab;
  page: number;
}) {
  const visibleCount = PAGE_SIZE * page;
  // A bigger slice is only needed past page 1; start it before any await.
  const slice = page > 1 && (tab === "all" || tab === "featured" || tab === "comments") ? sources.slice(tab, visibleCount) : null;

  // Only the tabs built on the sections bundle read it.
  const sections = tab === "all" || tab === "featured" || tab === "media" ? await sources.sections() : null;
  const signatures = (sections?.signatures ?? []) as Signature[];
  const featuredSignatures = (sections?.featuredSignatures ?? []) as Signature[];
  const videos = ((sections?.videos ?? []) as Video[]).filter((v) => !!v);

  let rows: VoiceItem[] = [];
  let streamHasMore = false;
  let pledgeFooter: { truncatedOf: number | null; privateCount: number } | null = null;

  if (tab === "all") {
    const sliced = await slice;
    const sigs = (sliced?.signatures ?? signatures) as Signature[];
    rows = mergeWithVideos(videos, sigs);
    streamHasMore = sliced ? sliced.pagination.hasMore : (sections?.totalSignatures ?? 0) > signatures.length;
  } else if (tab === "featured") {
    const sliced = await slice;
    const featuredVideos = videos.filter((v) => v.is_featured || v.signature?.is_featured);
    const sigs = (sliced?.signatures ?? featuredSignatures) as Signature[];
    rows = mergeWithVideos(featuredVideos, sigs);
    streamHasMore = sliced ? sliced.pagination.hasMore : (sections?.totalFeaturedSignatures ?? 0) > featuredSignatures.length;
  } else if (tab === "comments") {
    const sliced = (await (slice ?? sources.comments())) ?? EMPTY_PAGE;
    rows = (sliced.signatures as Signature[])
      .filter((sig) => sig.comment && sig.comment.trim().length > 0)
      .map(voiceFromSignature)
      .sort(byNewest);
    streamHasMore = sliced.pagination.hasMore;
  } else if (tab === "boosting") {
    const boosting = await sources.boosting();
    rows = (boosting.boosts ?? [])
      .map((b: any): VoiceItem => {
        const name = b.display_name?.trim() || "Supporter";
        return {
          id: `boost-${b.id}`,
          type: "signature",
          displayName: name,
          initials: name.charAt(0).toUpperCase() || "?",
          content: "Boosted",
          createdAt: b.paid_at ?? new Date().toISOString(),
          avatarUrl: getAvatarImageUrl(b.avatar_url),
          boosted: true,
          boostAmountCents: b.amount_cents,
        };
      })
      .sort(byNewest);
  } else if (tab === "pledging") {
    const pledging = await sources.pledging();
    const board = toPledgeLeaderboard((pledging?.board ?? []) as PledgeLeaderboardRow[]);
    // Ordered by amount: the board's rank IS the order.
    rows = board.entries
      .map((p): VoiceItem => {
        const name = p.display_name?.trim() || "A backer";
        return {
          id: `pledge-${p.backer_id ?? p.rank}`,
          type: "signature",
          displayName: name,
          initials: name.charAt(0).toUpperCase() || "?",
          content: "Pledged",
          createdAt: p.first_pledged_at,
          avatarUrl: getAvatarImageUrl(p.avatar_url),
          pledged: true,
          pledgeAmountCents: p.total_amount_cents,
        };
      })
      .sort((a, b) => (b.pledgeAmountCents ?? 0) - (a.pledgeAmountCents ?? 0));
    pledgeFooter = {
      truncatedOf: board.named_backer_count > rows.length ? board.named_backer_count : null,
      privateCount: Math.max(0, Number((await sources.pledgeStats())?.private_backer_count ?? 0)),
    };
  } else {
    rows = videos.map(voiceFromVideo).sort(byNewest);
  }

  const effectiveVisibleCount = Math.min(visibleCount, rows.length);
  const visibleVoices = rows.slice(0, effectiveVisibleCount);
  const hasMoreToShow = rows.length > effectiveVisibleCount || streamHasMore;
  const canShowLess = effectiveVisibleCount > PAGE_SIZE;

  return (
    <>
      {tab === "media" ? (
        <div>
          {rows.length === 0 ? (
            <EmptyPanel icon={Video} message="No media testimonials yet" />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {visibleVoices.map((voice) => (
                <TestimonialCard key={voice.id} voice={voice} />
              ))}
            </div>
          )}
        </div>
      ) : (
        <div>
          {rows.length === 0 ? (
            <EmptyPanel
              icon={Users}
              message={
                tab === "featured"
                  ? "No featured supporters yet"
                  : tab === "comments"
                    ? "No comments yet"
                    : tab === "pledging"
                      ? "No backers to show"
                      : "No supporters found"
              }
            />
          ) : (
            <div>
              {visibleVoices.map((voice) => (
                <SupporterRow key={voice.id} voice={voice} />
              ))}
            </div>
          )}

          {pledgeFooter?.truncatedOf != null && (
            <p className="mt-4 text-[13px] text-dld-ink/55 dark:text-white/55">
              {`Showing the top ${rows.length.toLocaleString("en-US")} of ${pledgeFooter.truncatedOf.toLocaleString("en-US")} backers.`}
            </p>
          )}

          {pledgeFooter && pledgeFooter.privateCount > 0 && (
            <p className="mt-4 text-[13px] text-dld-ink/55 dark:text-white/55">
              {pledgeFooter.privateCount === 1
                ? "1 more backer is not shown by choice."
                : `${pledgeFooter.privateCount.toLocaleString("en-US")} more backers are not shown by choice.`}
            </p>
          )}
        </div>
      )}

      {rows.length > 0 && (
        <ShowMoreLess
          className="mt-8 mb-8"
          less={canShowLess ? { attrs: swap({ tab, page: 1 }, { kind: "more", href: paramPatch("supporters", { tab, page: null }), scroll: true }) } : null}
          more={
            hasMoreToShow
              ? {
                  attrs: swap(
                    { tab, page: Math.ceil(effectiveVisibleCount / PAGE_SIZE) + 1 },
                    { kind: "more", href: paramPatch("supporters", { tab, page: Math.ceil(effectiveVisibleCount / PAGE_SIZE) + 1 }) },
                  ),
                }
              : null
          }
        />
      )}
    </>
  );
}

function SupporterRow({ voice }: { voice: VoiceItem }) {
  // Supporter context means "show me their fan activity", even for a KOL: the
  // profile opens as a fan (`?v=fan`), on the App Router profile page, by slug.
  const profileUrl =
    voice.isPublic !== false && voice.voterSlug ? withProfileView(canonicalProfileUrl(voice.voterSlug), "fan") : null;
  const variant = voice.pledged ? "gold" : voice.boosted ? "blue" : "teal";
  const avatar = <HexagonVoterAvatar src={voice.avatarUrl} initials={voice.initials} size="md" variant={variant} />;

  return (
    <div data-search-row className="group flex items-start gap-4 border-t border-[#342249]/[0.08] py-5 first:border-t-0 first:pt-2 dark:border-white/[0.08]">
      {profileUrl ? (
        <SiteLink
          href={profileUrl}
          className="flex-shrink-0 transition-transform duration-150 hover:scale-105 rounded-full"
          aria-label={`View ${voice.displayName}'s profile`}
        >
          {avatar}
        </SiteLink>
      ) : (
        <div className="flex-shrink-0">{avatar}</div>
      )}

      <div className="flex-1 min-w-0">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mb-1">
          <span className="font-author font-semibold text-dld-ink dark:text-white">{voice.displayName}</span>
          {voice.source && <SourceBadge source={voice.source} contentUrl={voice.contentUrl} handle={voice.voterHandle} />}
          {voice.pledged && (
            <span className="inline-flex shrink-0 items-center rounded-full bg-dld-gold2/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-dld-goldInk">
              Pledged
            </span>
          )}
          {voice.boosted && !voice.pledged && (
            <span className="inline-flex shrink-0 items-center rounded-full bg-[#E3EEF7] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#215D86] dark:bg-[rgba(56,189,248,0.14)] dark:text-[#8FCDF0]">
              Boosted
            </span>
          )}
          <span className="font-dm-sans text-[13px] tabular-nums text-dld-ink/45 dark:text-white/45">{formatTimeAgo(voice.createdAt)}</span>
        </div>

        {voice.type === "comment" ? (
          <div className="flex items-start gap-2">
            <p className="font-dm-sans text-[15px] text-dld-ink/75 dark:text-white/75 leading-relaxed flex-1">&ldquo;{voice.content}&rdquo;</p>
          </div>
        ) : (voice.type === "video" || voice.type === "audio") && voice.video?.mux_playback_id ? (
          <button type="button" {...playbackDialog(voice)} className="mt-2 rounded-lg overflow-hidden max-w-md relative group/video">
            {voice.type === "video" ? (
              <>
                <Image
                  src={imageUrlOr(`https://image.mux.com/${voice.video.mux_playback_id}/thumbnail.jpg?width=400&height=225`, "")}
                  alt={`Video by ${voice.displayName}`}
                  width={400}
                  height={225}
                  sizes="(max-width: 480px) 100vw, 448px"
                  className="w-full aspect-video object-cover rounded-lg"
                />
                <div className="absolute inset-0 flex items-center justify-center bg-black/20 group-hover/video:bg-black/30 transition-colors rounded-lg">
                  <div className="w-12 h-12 rounded-full bg-black/60 flex items-center justify-center">
                    <Play className="w-5 h-5 text-white ml-0.5" fill="currentColor" />
                  </div>
                </div>
              </>
            ) : (
              <div className="flex items-center gap-3 px-4 py-3 bg-teal-50 dark:bg-teal-900/20 rounded-lg border border-teal-200 dark:border-teal-800">
                <Mic className="w-5 h-5 text-teal-600 dark:text-teal-400" />
                <span className="text-sm font-medium text-teal-700 dark:text-teal-300">Audio testimonial</span>
                <Play className="w-4 h-4 text-teal-500 ml-auto" />
              </div>
            )}
          </button>
        ) : voice.pledgeAmountCents != null ? (
          <p className="font-dm-sans text-sm font-semibold tabular-nums text-dld-goldInk">
            Pledged ${(voice.pledgeAmountCents / 100).toLocaleString("en-US")}
          </p>
        ) : voice.boostAmountCents != null ? (
          <p className="font-dm-sans text-sm font-semibold tabular-nums text-[#215D86] dark:text-[#8FCDF0]">
            Boosted ${(voice.boostAmountCents / 100).toLocaleString("en-US")}
          </p>
        ) : (
          <p className="font-dm-sans text-sm text-dld-ink/55 dark:text-white/55">Voted</p>
        )}
      </div>
    </div>
  );
}

// ── SourceBadge (size "sm"), copied from components/ui/atoms/badges/SourceBadge.tsx ──

const X_PATH =
  "M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z";

function SourceBadge({ source, contentUrl, handle }: { source: "app" | "x"; contentUrl?: string | null; handle?: string | null }) {
  if (source === "x") {
    const cleanHandle = handle?.trim().replace(/^@/, "") || null;
    const href = contentUrl && contentUrl.trim().length > 0 ? contentUrl : cleanHandle ? `https://x.com/${cleanHandle}` : null;
    const label = contentUrl ? "View original post on X" : cleanHandle ? `View @${cleanHandle} on X` : "Voted on X";
    const boxClass = "inline-flex items-center justify-center w-5 h-5 rounded-[4px] bg-black text-white hover:bg-black/80 transition-colors";
    const icon = (
      <svg viewBox="0 0 24 24" className="w-4 h-4" fill="currentColor" aria-hidden="true">
        <path d={X_PATH} />
      </svg>
    );
    if (!href) {
      return (
        <span className={boxClass} aria-label={label}>
          {icon}
        </span>
      );
    }
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" className={boxClass} aria-label={label} title={label}>
        {icon}
      </a>
    );
  }

  return (
    <span
      className="inline-flex items-center justify-center w-5 h-5 rounded-[4px] bg-white dark:bg-dld-white/95 p-[2px]"
      aria-label="Voted on dLogos"
      title="Voted on dLogos"
    >
      <Image src="/dLogos_logo.svg" alt="" aria-hidden="true" width={16} height={16} className="w-4 h-4 object-contain" />
    </span>
  );
}

// ── TestimonialCard (full mode), copied from components/podcast/v2/TestimonialCard.tsx ──

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

function TestimonialCard({ voice }: { voice: VoiceItem }) {
  const mediaType = voice.type === "audio" ? "audio" : "video";
  const playbackId = voice.video?.mux_playback_id;
  const duration = voice.video?.duration_seconds;
  const voterName = voice.displayName;
  const comment = voice.comment;
  const thumbnailUrl =
    mediaType === "video" && playbackId
      ? imageUrlOr(`https://image.mux.com/${playbackId}/thumbnail.jpg?width=400&height=225&time=1`, "")
      : null;

  return (
    <button
      type="button"
      data-search-row
      {...playbackDialog(voice)}
      className={cn(
        "group relative rounded-xl overflow-hidden transition-all",
        "border border-gray-200 dark:border-dld-white/10",
        "hover:border-violet-400 dark:hover:border-violet-500/60",
        "hover:shadow-md",
        "text-left w-full",
      )}
    >
      {mediaType === "video" && thumbnailUrl ? (
        <div className="relative aspect-video bg-black">
          <Image src={thumbnailUrl} alt={`${voterName}'s testimonial`} fill sizes="(min-width: 768px) 400px, 100vw" className="object-cover" />
          <div className="absolute inset-0 flex items-center justify-center bg-black/20 opacity-0 group-hover:opacity-100 transition-opacity">
            <div className="w-12 h-12 rounded-full bg-white/90 flex items-center justify-center">
              <Play className="w-5 h-5 text-gray-900 ml-0.5" />
            </div>
          </div>
          {duration != null && duration > 0 && (
            <div className="absolute bottom-2 right-2 bg-black/70 text-white text-xs px-1.5 py-0.5 rounded">
              {formatDuration(duration)}
            </div>
          )}
        </div>
      ) : (
        <div className="relative aspect-video bg-gradient-to-br from-teal-50 to-teal-100 dark:from-teal-900/20 dark:to-teal-800/20 flex items-center justify-center">
          <div className="flex flex-col items-center gap-2">
            <div className="w-14 h-14 rounded-full bg-teal-100 dark:bg-teal-800/40 flex items-center justify-center group-hover:scale-110 transition-transform">
              <Mic className="w-6 h-6 text-teal-600 dark:text-teal-400" />
            </div>
            {duration != null && duration > 0 && (
              <span className="text-sm font-medium text-teal-700 dark:text-teal-300">{formatDuration(duration)}</span>
            )}
          </div>
          <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
            <div className="w-12 h-12 rounded-full bg-teal-500/90 flex items-center justify-center">
              <Play className="w-5 h-5 text-white ml-0.5" />
            </div>
          </div>
        </div>
      )}

      <div className="px-3 py-2.5 bg-white dark:bg-dld-white/[0.03]">
        <div className="flex items-center gap-2">
          <HexagonVoterAvatar src={voice.avatarUrl || ""} initials={voterName.slice(0, 2).toUpperCase()} size="xs" />
          <span className="text-sm font-medium text-dld-ink dark:text-white truncate">{voterName}</span>
          <span
            className={cn(
              "ml-auto text-[10px] font-medium uppercase tracking-wider px-1.5 py-0.5 rounded-full",
              mediaType === "video"
                ? "bg-violet-100 dark:bg-violet-900/30 text-violet-600 dark:text-violet-400"
                : "bg-teal-100 dark:bg-teal-900/30 text-teal-600 dark:text-teal-400",
            )}
          >
            {mediaType}
          </span>
        </div>
        {comment && <p className="mt-1.5 text-xs text-dld-ink/55 dark:text-white/55 line-clamp-2">&ldquo;{comment}&rdquo;</p>}
      </div>
    </button>
  );
}
