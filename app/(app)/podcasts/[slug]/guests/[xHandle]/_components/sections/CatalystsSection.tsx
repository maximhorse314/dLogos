import { AvatarPhoto } from "@/app/_shared/primitives/AvatarPhoto";
import { Check, ExternalLink, Globe, Info, Megaphone } from "lucide-react";
import type { CatalystsPage, NominationCatalyst, SocialPlatform } from "@/services/catalysts";
import { cn, getInitials } from "@/utils/utils";
import { profileUrl as buildProfileUrl } from "@/lib/seo/profileUrl";
import { SectionShell } from "@/app/_shared/primitives/SectionShell";
import { ShowMoreLess } from "@/app/_shared/primitives/ShowMoreLess";
import { HoverTip } from "@/app/_shared/primitives/HoverTip";
import { action, swap, swapCurrent } from "../primitives/delegated";
import { SwapRegion } from "@/app/_shared/islands/SwapRegion";
import { ExpandableText } from "./catalysts/ExpandableText";
import { pickRallyTarget, profileHandleOf, rallyHref, truncateWords } from "./catalysts/rally";
import styles from "./catalysts/catalysts.module.css";
import { loadCatalysts } from "../../_lib/loaders/sectionPages";
import { loadCatalystsBody } from "../../_lib/sectionActions";
import { pageSwapView, swapTarget, type SwapView } from "../../_lib/swapView";
import { paramPatch } from "@/app/_shared/lib/urlState";
import type { NominationEntityModel } from "../../_lib/pageModel";
import type { SectionProps } from "../../_lib/sectionTypes";
import { imageUrlOr } from "@/lib/images/renderable";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";

/**
 * Server copy of `components/nomination/NominationCatalystsSection.tsx`.
 *
 * - Paging: one page size for every device (the larger, 12, so the saved page is
 *   the same for all): a phone shows it as one swipe rail, md+ as a grid. Page N
 *   renders N·12 cards — only those rows are read (`loaders/sectionPages.ts`: a
 *   range read + the total) and sent. Show more / Show less go through
 *   `SwapRegion` (the grid dims) and `loadCatalystsBody` renders the same
 *   `CatalystsBody` for the new page. The page renders page 1 (content tier);
 *   `SwapRegion` applies `?catalysts_page=` on hydration.
 * - Subtitle: the original server-renders phrase 0, then swaps to a random
 *   per-session phrase after mount. This keeps phrase 0.
 * - Rally: an `<a>` to the X compose intent (or the catalyst's profile for
 *   non-X targets) that also fires the `catalyst-rally` Server Action through
 *   ActionHost; the refreshed count comes back with the re-render.
 * - The card's repeated classes live in `catalysts/catalysts.module.css`.
 */

const SUBTEXT_ROTATION_FIRST = "Rally support from known voices who can help accelerate this nomination";

export { CATALYSTS_PAGE_SIZE } from "../../_lib/loaders/sectionPages";
export const CATALYSTS_MAX_PAGE = 50;
const CATALYSTS_URL_STATE = { section: "catalysts", keys: ["page"] } as const;

const SUBTITLE_CLASS = "font-dm-sans text-sm text-gray-500 dark:text-gray-400 leading-relaxed";

function platformIcon(platform: SocialPlatform): React.ReactNode {
  if (platform === "x")
    return (
      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
        <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
      </svg>
    );
  if (platform === "linkedin")
    return (
      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
        <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
      </svg>
    );
  // Glyphs below are the original's own markup, copied as-is.
  if (platform === "instagram") return <span className="text-base">📸</span>;
  if (platform === "youtube") return <span className="text-base">▶️</span>;
  if (platform === "threads") return <span className="text-base">@</span>;
  if (platform === "facebook") return <span className="text-base">f</span>;
  if (platform === "tiktok") return <span className="text-base">🎵</span>;
  if (platform === "github") return <span className="text-base">⌥</span>;
  if (platform === "discord")
    return (
      <svg className="w-4 h-4" viewBox="0 0 256 199" fill="currentColor" preserveAspectRatio="xMidYMid">
        <path d="M216.856 16.597A208.502 208.502 0 0 0 164.042 0c-2.275 4.113-4.933 9.645-6.766 14.046-19.692-2.961-39.203-2.961-58.533 0-1.832-4.4-4.55-9.933-6.846-14.046a207.809 207.809 0 0 0-52.855 16.638C5.618 67.147-3.443 116.4 1.087 164.956c22.169 16.555 43.653 26.612 64.775 33.193A161.094 161.094 0 0 0 79.735 175.3a136.413 136.413 0 0 1-21.846-10.632 108.636 108.636 0 0 0 5.356-4.237c42.122 19.702 87.89 19.702 129.51 0a131.66 131.66 0 0 0 5.355 4.237 136.07 136.07 0 0 1-21.886 10.653c4.006 8.02 8.638 15.67 13.873 22.848 21.142-6.58 42.646-16.637 64.815-33.213 5.316-56.288-9.08-105.09-38.056-148.36ZM85.474 135.095c-12.645 0-23.015-11.805-23.015-26.18s10.149-26.2 23.015-26.2c12.867 0 23.236 11.804 23.015 26.2.02 14.375-10.148 26.18-23.015 26.18Zm85.051 0c-12.645 0-23.014-11.805-23.014-26.18s10.148-26.2 23.014-26.2c12.867 0 23.236 11.804 23.015 26.2 0 14.375-10.148 26.18-23.015 26.18Z" />
      </svg>
    );
  return <Globe className="w-4 h-4" />;
}

function CatalystCard({
  catalyst,
  podcastId,
  guestXHandle,
  nominationUrl,
}: {
  catalyst: NominationCatalyst;
  podcastId: string;
  guestXHandle: string | null;
  nominationUrl: string;
}) {
  const initials = getInitials(catalyst.name);
  const imageSrc = catalyst.image_url ? imageUrlOr(catalyst.image_url, "") : "";
  const trimmedComment = (catalyst.comment ?? "").trim();
  const target = pickRallyTarget(catalyst.social_links);
  const profileHandle = profileHandleOf(catalyst.social_links);
  const profileUrl = profileHandle ? buildProfileUrl(profileHandle) : null;
  const rallyCount = catalyst.rally_count ?? 0;

  const avatarBlock = (
    <div className={styles.avatar}>
      <div className={profileUrl ? cn(styles.ring, styles.ringLinked) : styles.ring}>
        <div className={styles.ringGap}>
          <div className={styles.photo}>
            {/* Initials sit under the photo; a photo that fails is hidden (ImageFallbacks). */}
            <span className={styles.initials}>{initials}</span>
            {imageSrc && <AvatarPhoto src={imageSrc} alt="" width={80} height={80} className={styles.img} />}
          </div>
        </div>
      </div>
      {catalyst.supported && (
        <span className={styles.badge} title="Supported this nomination" aria-label="Supported this nomination">
          <Check className={styles.badgeIcon} strokeWidth={3} />
        </span>
      )}
    </div>
  );

  return (
    // `group` stays literal: ExpandableText's fade reads the card's hover.
    <div data-catalyst-card className={cn("group", styles.card)}>
      {profileUrl ? (
        <SiteLink href={profileUrl} aria-label={`View ${catalyst.name}'s dLogos profile`}>
          {avatarBlock}
        </SiteLink>
      ) : (
        avatarBlock
      )}

      {profileUrl ? (
        <SiteLink href={profileUrl} className={cn(styles.name, styles.nameLink)}>
          {catalyst.name}
        </SiteLink>
      ) : (
        <h3 className={styles.name}>{catalyst.name}</h3>
      )}

      {catalyst.descriptor && <p className={styles.descriptor}>{truncateWords(catalyst.descriptor, 5)}</p>}

      {trimmedComment && (
        <div className={styles.comment}>
          <p className={styles.commentLabel}>Why Their Voice Would Be Valuable</p>
          <ExpandableText id={`catalyst-xt-${catalyst.id}`} text={trimmedComment} textClassName={styles.commentText} />
        </div>
      )}

      {catalyst.supported && catalyst.support_proof_url && (
        <a
          href={catalyst.support_proof_url}
          target="_blank"
          rel="noopener noreferrer"
          className={styles.proof}
          title="View the post where this catalyst supported the nomination"
        >
          View support
          <ExternalLink className="w-3 h-3 flex-shrink-0" />
        </a>
      )}

      {catalyst.social_links.length > 0 && (
        <div className="mt-3 flex items-center gap-2">
          {catalyst.social_links.map((link, idx) => (
            <a key={idx} href={link.url} target="_blank" rel="noopener noreferrer" className={styles.social} title={`${link.platform}`}>
              {platformIcon(link.platform)}
            </a>
          ))}
        </div>
      )}

      {target && (
        <div className={styles.rallyWrap}>
          <a
            href={rallyHref(target, catalyst.name, guestXHandle, nominationUrl)}
            target="_blank"
            rel="noopener noreferrer"
            {...action("catalyst-rally", { podcastId, catalystId: catalyst.id })}
            className={styles.rally}
            title={`Rally ${catalyst.name}`}
          >
            <Megaphone className="w-3.5 h-3.5 flex-shrink-0" />
            <span className="truncate">{`Rally ${catalyst.name}`}</span>
          </a>
          {rallyCount >= 3 && <p className={styles.rallyCount}>{rallyCount} fans rallied</p>}
        </div>
      )}
    </div>
  );
}

/** Page 1's read — shared with the hero's "Championed by" row and the registry's empty check. */
export function catalystsFirstPage(model: Pick<NominationEntityModel, "routeParams">) {
  return loadCatalysts(model.routeParams.slug, model.routeParams.xHandle);
}

export async function CatalystsSection({ model }: SectionProps) {
  // The Pages route renders this section only with a nomination + identifier.
  if (!model.core.nomination || !model.nomineeIdentifier) return null;
  const view = pageSwapView(model);
  const target = swapTarget(model);
  if (!view || !target) return null;
  const body = CatalystsBody({ view, page: 1, data: await catalystsFirstPage(model) });
  if (!body) return null;

  const customSubtitle = model.subtitleFor("catalysts");

  return (
    <SectionShell
      title={model.titleFor("catalysts") ?? "Key Catalysts"}
      titleNode={
        <HoverTip
          label={
            <div className="max-w-xs space-y-2">
              <p className="font-semibold">What&apos;s a Key Catalyst?</p>
              <p className="text-sm">
                A Key Catalyst is someone whose voice carries trust. By sharing or supporting this nomination, they help
                ensure the right conversations actually happen.
              </p>
            </div>
          }
          bubbleClassName="max-w-xs bg-white dark:bg-dld-white/[0.03] border border-gray-200 dark:border-dld-white/10 shadow-lg p-3 left-full top-1/2 bottom-auto translate-x-0 -translate-y-1/2 mb-0 ml-1"
        >
          <button type="button" className="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors">
            <Info className="w-4 h-4" />
          </button>
        </HoverTip>
      }
      subtitle={
        customSubtitle ? (
          <div className={SUBTITLE_CLASS}>{customSubtitle}</div>
        ) : (
          <p className="text-base transition-opacity duration-500 animate-in fade-in">{SUBTEXT_ROTATION_FIRST}</p>
        )
      }
    >
      <SwapRegion action={loadCatalystsBody.bind(null, target)} urlState={CATALYSTS_URL_STATE}>
        {body}
      </SwapRegion>
    </SectionShell>
  );
}

/**
 * The grid + Show more / Show less for page `page` (N·12 cards on a phone, N·6
 * otherwise). Rendered with the page and again by `loadCatalystsBody` on every
 * Show more / Show less, from the page's rows (page 1: `catalystsFirstPage`; page N: the action's
 * `readCatalystsSwap`). Returns null when the canonical renders no section.
 */
export function CatalystsBody({ view, page, data }: { view: SwapView; page: number; data: CatalystsPage }) {
  const { catalysts, total } = data;

  // Nothing to show is nothing rendered, for everyone: adding the first one is the hub's job.
  if (total === 0) return null;

  const hasMore = total > catalysts.length && page < CATALYSTS_MAX_PAGE;
  const canShowLess = page > 1;

  return (
    <div {...swapCurrent({ page })} className="space-y-6 group-data-[loading=more]/swap:opacity-60 group-data-[loading=more]/swap:pointer-events-none transition-opacity">
      {catalysts.length > 0 && (
        <div className={styles.railWrap}>
          <div data-catalyst-rail className={styles.rail}>
            {catalysts.map((catalyst) => (
              <CatalystCard
                key={catalyst.id}
                catalyst={catalyst}
                podcastId={view.ids.podcastId}
                guestXHandle={view.resolvedNominee.x_handle}
                nominationUrl={view.shareUrl}
              />
            ))}
          </div>
          <div className={styles.railBar} aria-hidden>
            <span className={styles.railThumb} />
          </div>
        </div>
      )}

      {catalysts.length > 0 && (
        <ShowMoreLess
          className="mt-4"
          less={canShowLess ? { attrs: swap({ page: 1 }, { kind: "more", href: paramPatch("catalysts", { page: null }), scroll: true }) } : null}
          more={hasMore ? { attrs: swap({ page: page + 1 }, { kind: "more", href: paramPatch("catalysts", { page: page + 1 }) }) } : null}
        />
      )}
    </div>
  );
}
