import { ViewerSlot } from "@/app/_shared/lib/viewer/slots";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { ArrowLeft, HandHeart, Share2, Star, Zap } from "lucide-react";
import { NOMINATION_RAIL_COPY as RAIL_COPY } from "@/lib/nomination/nominationPledgeCopy";
import type { NominationSectionId } from "@/lib/nomination/sections";
import { HoverTip } from "@/app/_shared/primitives/HoverTip";
import { Bone, skeletonId, skeletonTarget } from "@/app/_shared/primitives/SectionSkeleton";
import { BackLink } from "@/app/_shared/sections/sectionNav/islands/BackLink";
import { AdminHub } from "@/app/_shared/islands/AdminHub";
import { nominationHubEntity } from "@/lib/adminHub/pageEntity";
import { action } from "../primitives/delegated";
import { sidebarFavorite } from "@/app/_shared/primitives/delegated";
import type { SidebarFavoritePatch } from "@/app/_shared/islands/viewer/keptViewer";
import { imageUrlOr, renderableImage } from "@/lib/images/renderable";
import type { LiveRequest, SectionProps } from "../../_lib/sectionTypes";
import type { NominationEntityModel, NominationPageModel } from "../../_lib/pageModel";
import type { NominationViewer } from "../../_lib/types";

/**
 * Server copy of `components/nomination/NominationSectionNav.tsx` as the Pages
 * route mounts it. Pills are anchors to the canonical section ids; which one is
 * active, the progress fill and centring the active pill are `PageEffects`'
 * job (`data-active` / `data-nav-progress`), so both style sets are written as
 * `data-[active=…]` variants and exactly one applies. The Admin Hub island sits
 * last, where the original has its pencil + hub; it decides client-side whether
 * this viewer is an admin or a manager of the podcast.
 *
 * Three tiers: the frame (sticky bar, back link, progress line) is static
 * (`SectionNavFrame`); the pills and buttons are cached, from the page model
 * (`SectionNavBody`); the favourite star and the boost bolt are viewer holes.
 */

/** Labels + order source: the Pages route's NAV_SECTION_MAP ("saying" omitted there too). */
const NAV_LABELS: Partial<Record<NominationSectionId, string>> = {
  context: "Context",
  voices: "Voices",
  sponsor: "Sponsors",
  catalysts: "Catalysts",
  updates: "Updates",
  shape: "Topics & Questions",
  pledges: "Pledges",
  supporters: "Supporters",
  featured_videos: "Videos",
};

const ICON_BUTTON =
  "shrink-0 p-1.5 rounded-lg text-gray-400 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-dld-violet/10 transition-colors";

const PILL =
  "rounded-lg px-3 py-1.5 text-xs font-medium transition-all whitespace-nowrap cursor-pointer " +
  "data-[active=true]:bg-dld-violet/10 data-[active=true]:text-dld-violet dark:data-[active=true]:bg-dld-violet/20 dark:data-[active=true]:text-white " +
  "data-[active=false]:text-gray-500 data-[active=false]:hover:text-gray-700 dark:data-[active=false]:hover:text-gray-300 data-[active=false]:hover:bg-gray-100 dark:data-[active=false]:hover:bg-dld-violet/10";

const DIVIDER = "shrink-0 w-px h-4 bg-gray-300 dark:bg-dld-violet/20 mx-1";

/** The static frame: sticky bar, back link, the body slot and the progress line. */
export function SectionNavFrame({ back, children }: { back: React.ReactNode; children: React.ReactNode }) {
  return (
    <div
      data-section-nav
      className="max-md:fixed max-md:bottom-0 max-md:inset-x-0 md:sticky md:top-[var(--shell-top,0px)] z-30 bg-white dark:bg-[#0d0718] max-md:border-t max-md:border-[#342249]/10 max-md:dark:border-dld-violet/10 md:border-b md:border-[#342249]/10 md:dark:border-dld-violet/10"
    >
      <div className="max-w-[1440px] mx-auto px-6 md:px-10 pb-[var(--tab-bar-h,env(safe-area-inset-bottom))] md:pb-0">
        <div className="flex items-center gap-1 py-2">
          {back}
          <div className={DIVIDER} />
          {children}
        </div>
        {/* 0% at the first pill's centre, 100% at the last — width set by PageEffects. */}
        <div className="hidden md:block h-0.5 bg-gray-200 dark:bg-dld-violet/10 rounded-full overflow-hidden">
          <div
            data-nav-progress
            className="h-full bg-gradient-to-r from-dld-violet via-purple-400 to-dld-violet/60 transition-all duration-300 ease-out rounded-full"
            style={{ width: "0%" }}
          />
        </div>
      </div>
    </div>
  );
}

/** "Back to Podcasts": the show's page once the params are known, `/podcasts` before. */
export function NavBackLink({ href }: { href: string }) {
  return (
    <HoverTip label="Back to Podcasts" side="bottom" className="shrink-0">
      <BackLink href={href} prefetch={false} className={ICON_BUTTON} aria-label="Back to Podcasts">
        <ArrowLeft className="w-4 h-4" />
      </BackLink>
    </HoverTip>
  );
}

const BODY = "flex-1 min-w-0 flex items-center gap-1";

/** The pills' and buttons' fallback: the row's height, the pills' and icons' shapes. */
export function SectionNavBodySkeleton() {
  return (
    <div {...skeletonId("nav")} aria-hidden="true" className={BODY}>
      <div className="flex-1 flex items-center gap-1 overflow-hidden min-w-0">
        {[64, 56, 70, 76, 128, 60].map((w, i) => (
          <Bone key={i} className="h-[28px] shrink-0 rounded-lg" style={{ width: w }} />
        ))}
      </div>
      <div className={DIVIDER} />
      {[0, 1, 2].map((i) => (
        <Bone key={i} className="h-7 w-7 shrink-0 rounded-lg" />
      ))}
    </div>
  );
}

export function SectionNavBody({ model, live }: SectionProps & { live: LiveRequest }) {
  const { core } = model;
  const sections = model.sections
    .filter((s) => {
      if (!model.visible(s.id) || !NAV_LABELS[s.id]) return false;
      if (s.id === "sponsor") return core.sponsors.length > 0;
      if (s.id === "pledges") return model.pledgeReady;
      return true;
    })
    .map((s) => ({ id: s.id, label: NAV_LABELS[s.id]! }));
  // The sponsor pitch (`?promo=1`, applied by PageEffects) adds the Sponsors pill where the page has none.
  const promoPill = !sections.some((s) => s.id === "sponsor");

  const starProps = { podcastId: core.podcast.id as string, identifier: model.nomineeIdentifier, nomineeProfileId: core.ids?.nomineeProfileId ?? null, row: sidebarRow(model) };

  return (
    <div {...skeletonTarget("nav")} className={BODY}>
      <div
        data-nav-scroller
        className="flex-1 flex items-center gap-1 overflow-x-auto [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none] min-w-0"
      >
        {/* `PageEffects` sets `data-active` and `hidden` on the pills, possibly before their region hydrates. */}
        {sections.map((section, i) => (
          <a
            key={section.id}
            href={`#${section.id}`}
            data-nav-section={section.id}
            data-active={i === 0 ? "true" : "false"}
            className={PILL}
            suppressHydrationWarning
          >
            {section.label}
          </a>
        ))}
        {promoPill && (
          <a href="#sponsor" data-url-flag="promo" hidden data-active="false" className={PILL} suppressHydrationWarning>
            {NAV_LABELS.sponsor}
          </a>
        )}
      </div>

      <div className={DIVIDER} />

      {model.pledgeReady && (
        <HoverTip label={RAIL_COPY.pledgeLabel} side="bottom" className="shrink-0">
          <SiteLink href={model.flowCtx.flowHrefs.pledge} className={ICON_BUTTON} aria-label={RAIL_COPY.pledgeLabel}>
            <HandHeart className="w-[18px] h-[18px]" />
          </SiteLink>
        </HoverTip>
      )}

      {model.boostReady && (
        <ViewerSlot id="boost">
          <BoostBolt href={model.flowCtx.flowHrefs.boost} boosted={false} />
        </ViewerSlot>
      )}

      <ViewerSlot id="star">
        <FavoriteStar {...starProps} favorited={false} />
      </ViewerSlot>

      <HoverTip label="Share" side="bottom" className="shrink-0">
        <SiteLink href={model.flowCtx.flowHrefs.rally} className={ICON_BUTTON} aria-label="Share">
          <Share2 className="w-4 h-4" />
        </SiteLink>
      </HoverTip>

      <span className="inline-flex empty:hidden">
        <AdminHub entity={hubEntity(model)} />
      </span>
    </div>
  );
}

/** The viewer's solid bolt once they have boosted (a viewer hole); null keeps the outline. */
export async function ViewerBoostBolt({ model, state }: { model: NominationPageModel; state: Promise<NominationViewer | null> }) {
  if (!model.boostReady) return null;
  // The viewer bundle (one statement, shared by every viewer hole of the request); never the live counts.
  const cents = (await state)?.boostCents ?? 0;
  return cents > 0 ? <BoostBolt href={model.flowCtx.flowHrefs.boost} boosted /> : null;
}

/** Outline until THIS viewer has boosted: a solid bolt read as "already boosted" to everyone,
 *  the same way a filled star means favorited. */
function BoostBolt({ href, boosted }: { href: string; boosted: boolean }) {
  return (
    <HoverTip label={boosted ? "You boosted this. Boost again" : "Boost"} side="bottom" className="shrink-0">
      <SiteLink
        href={href}
        className="shrink-0 p-1.5 rounded-lg text-[#215D86] hover:text-[#0369a1] hover:bg-[rgba(56,189,248,0.12)] dark:text-[#8FCDF0] dark:hover:text-[#bae6fd] transition-colors"
        aria-label="Boost this nomination"
      >
        <Zap className="w-4 h-4" fill={boosted ? "currentColor" : "none"} />
      </SiteLink>
    </HoverTip>
  );
}

/** The Pages route's `adminHubEntity`: none without a nominee row (every hub route needs its uuid). */
function hubEntity({ core, nomineeName }: SectionProps["model"]) {
  const { podcast, nominee, resolvedNominee } = core;
  if (!nominee) return null;
  return nominationHubEntity(
    { id: podcast.id, slug: podcast.slug, name: podcast.name, imageUrl: podcast.image_url },
    {
      id: nominee.id ?? resolvedNominee.id ?? null,
      slug: nominee.slug ?? resolvedNominee.slug ?? null,
      name: nomineeName,
      xHandle: nominee.x_handle ?? resolvedNominee.x_handle ?? null,
      imageUrl: nominee.image_url ?? null,
    },
  );
}

/** The viewer's filled star when they favorited the nomination (a viewer hole); null
 *  keeps the outline. */
export async function ViewerFavoriteStar({ model, state }: { model: NominationEntityModel; state: Promise<NominationViewer | null> }) {
  const favorited = (await state)?.favorited ?? false;
  return favorited ? (
    <FavoriteStar podcastId={model.core.podcast.id as string} identifier={model.nomineeIdentifier} nomineeProfileId={model.core.ids?.nomineeProfileId ?? null} row={sidebarRow(model)} favorited />
  ) : null;
}

/** The sidebar row a star toggles, as the sidebar's own read draws it (`toNominationFavoriteItems`). */
function sidebarRow({ core, nomineeName }: NominationEntityModel): Omit<SidebarFavoritePatch, "favorited"> {
  const { podcast, nominee, resolvedNominee } = core;
  const segment = nominee?.slug || resolvedNominee.slug || nominee?.x_handle?.replace(/^@/, "") || "";
  return {
    type: "nominations",
    href: `/podcasts/${podcast.slug}/guests/${segment}`,
    item: {
      id: (core.ids?.nomineeProfileId ?? segment) as string,
      name: nomineeName,
      logo: renderableImage(nominee?.image_url, "person") ?? "",
      badgeLogo: podcast.image_url ? imageUrlOr(podcast.image_url, "") : "",
      badgeName: podcast.name || undefined,
      creator: podcast.name ? `on ${podcast.name}` : "Nomination",
    },
  };
}

function FavoriteStar({
  podcastId,
  identifier,
  nomineeProfileId,
  row,
  favorited,
}: {
  podcastId: string;
  identifier: string;
  nomineeProfileId: string | null;
  row: Omit<SidebarFavoritePatch, "favorited">;
  favorited: boolean;
}) {
  return (
    <HoverTip label={favorited ? "Unfavorite nomination" : "Favorite nomination"} side="bottom" className="shrink-0">
      <button
        type="button"
        {...action("favorite", { podcastId, identifier, ...(nomineeProfileId ? { nomineeProfileId } : {}), favorited: String(favorited) })}
        {...sidebarFavorite({ ...row, favorited: !favorited })}
        className={`shrink-0 p-1.5 rounded-lg transition-colors disabled:opacity-50 data-[pending=true]:opacity-50 ${
          favorited
            ? "text-dld-goldInk"
            : "text-gray-400 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-dld-violet/10"
        }`}
        aria-label="Favorite"
      >
        <Star className="w-4 h-4" fill={favorited ? "currentColor" : "none"} />
      </button>
    </HoverTip>
  );
}
