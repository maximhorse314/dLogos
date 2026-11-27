"use client";

import React, { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Image from "next/image";
import { imageUrlOr } from "@/lib/images/renderable";
import { EditableSectionHeading, type EditableSectionHeadingHandle } from "@/components/nomination/EditableSectionHeading";
import { EditableSectionSubheading, type EditableSectionSubheadingHandle } from "@/components/nomination/EditableSectionSubheading";
import Link from "next/link";
import {
  Plus,
  Pencil,
  Info,
  Users,
  Sparkles,
  Check,
  ExternalLink,
  Megaphone,
  Globe,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useNominationCatalysts, NominationCatalyst } from "@/hooks/useNominationCatalysts";
import type { SocialLink, SocialPlatform } from "@/hooks/useNominationCatalysts";
import { useCatalystRally } from "@/hooks/useCatalystRally";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { NominationCatalystInterestModal } from "@/components/nomination/NominationCatalystInterestModal";
import { NominationCatalystManager } from "@/components/nomination/NominationCatalystManager";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { AdminSectionControls } from "@/components/admin/AdminSectionControls";
import { AdminHiddenSectionNotice } from "@/components/admin/AdminHiddenSectionNotice";
import { V3SectionHeader } from "@/components/podcast/v3/V3SectionHeader";
import { SectionSeedDialog } from "@/components/admin/SectionSeedDialog";
import { ExpandableText } from "@/components/ui/molecules/ExpandableText";
import { profileUrl as buildProfileUrl } from "@/lib/seo/profileUrl";
import {
  CatalystsReview,
  type CatalystRow,
} from "@/components/admin/seedNomination/reviews/CatalystsReview";
import { useAccessToken } from "@/hooks/useAccessToken";
import { toast as adminToast } from "@/components/ui/use-toast";
import { stripDeletedRows } from "@/utils/admin/stripDeletedRows";
import { getInitials } from "@/utils/utils";

/** Which phrase this browser session drew. Session-scoped, so a reload keeps the
 *  same line and the section stops changing its mind under the reader. */
const SUBTEXT_STORAGE_KEY = "dlogos_catalysts_subtext";

const SUBTEXT_ROTATION = [
  "Rally support from known voices who can help accelerate this nomination",
  "Tag the individuals and orgs whose voices would make this conversation impossible to ignore",
  "Nudge the people and orgs who should amplify this call for dialogue",
  "Help activate the champions: the people and organizations whose backing would get this noticed",
  "Call on the people and organizations whose endorsement would move the needle",
];

// Picked once per browser session and remembered in sessionStorage, so it survives a reload and
// varies between sessions. Cached in the module so the snapshot is stable even when storage throws
// (private mode, blocked site data): then the phrase is the first one.
let cachedSubtextIndex: number | null = null;
function sessionSubtextIndex(): number {
  if (cachedSubtextIndex !== null) return cachedSubtextIndex;
  let next = 0;
  try {
    const stored = window.sessionStorage.getItem(SUBTEXT_STORAGE_KEY);
    const parsed = stored === null ? NaN : Number(stored);
    if (Number.isInteger(parsed) && parsed >= 0 && parsed < SUBTEXT_ROTATION.length) {
      next = parsed;
    } else {
      next = Math.floor(Math.random() * SUBTEXT_ROTATION.length);
      window.sessionStorage.setItem(SUBTEXT_STORAGE_KEY, String(next));
    }
  } catch {
    next = 0;
  }
  cachedSubtextIndex = next;
  return next;
}
const subscribeNever = () => () => {};

// Desktop renders 3 columns × 2 rows; mobile is single-column. Match those rows.
const DESKTOP_PAGE_SIZE = 6;
const MOBILE_PAGE_SIZE = 3;
const DESKTOP_MEDIA_QUERY = "(min-width: 768px)";

interface NominationCatalystsSectionProps {
  /** SSR first page from the nomination page's sections bundle, seeded into SWR
   *  so the section renders in the server HTML rather than after hydration. */
  ssrFallback?: NominationCatalyst[];
  podcastId: string;
  /** Nominee IDENTIFIER used to build API paths — a profile slug (canonical) or a
   *  legacy x_handle. Both the catalysts and rally endpoints resolve either. NOT
   *  safe to render as an @-mention: for an X-less nominee this is a slug. */
  xHandle: string;
  /** The nominee's REAL x_handle, or null when they have none. Used only for the
   *  rally tweet's @-mention — passing the identifier here would @-mention a
   *  nonexistent account like "@jane-doe-a1b2c3". */
  guestXHandle?: string | null;
  speakerName?: string;
  podcastName?: string;
  className?: string;
  customTitle?: string;
  onSaveHeading?: (next: string | null) => void;
  onResetHeading?: () => void;
  customSubtitle?: string;
  onSaveSubtitle?: (next: string | null) => void;
  onResetSubtitle?: () => void;
}

// Icon for each supported social platform.
function platformIcon(platform: SocialPlatform): React.ReactNode {
  if (platform === "x") return (
    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
  if (platform === "linkedin") return (
    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
      <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
    </svg>
  );
  if (platform === "instagram") return <span className="text-base">📸</span>;
  if (platform === "youtube") return <span className="text-base">▶️</span>;
  if (platform === "threads") return <span className="text-base">@</span>;
  if (platform === "facebook") return <span className="text-base">f</span>;
  if (platform === "tiktok") return <span className="text-base">🎵</span>;
  if (platform === "github") return <span className="text-base">⌥</span>;
  if (platform === "discord") return (
    <svg className="w-4 h-4" viewBox="0 0 256 199" fill="currentColor" preserveAspectRatio="xMidYMid">
      <path d="M216.856 16.597A208.502 208.502 0 0 0 164.042 0c-2.275 4.113-4.933 9.645-6.766 14.046-19.692-2.961-39.203-2.961-58.533 0-1.832-4.4-4.55-9.933-6.846-14.046a207.809 207.809 0 0 0-52.855 16.638C5.618 67.147-3.443 116.4 1.087 164.956c22.169 16.555 43.653 26.612 64.775 33.193A161.094 161.094 0 0 0 79.735 175.3a136.413 136.413 0 0 1-21.846-10.632 108.636 108.636 0 0 0 5.356-4.237c42.122 19.702 87.89 19.702 129.51 0a131.66 131.66 0 0 0 5.355 4.237 136.07 136.07 0 0 1-21.886 10.653c4.006 8.02 8.638 15.67 13.873 22.848 21.142-6.58 42.646-16.637 64.815-33.213 5.316-56.288-9.08-105.09-38.056-148.36ZM85.474 135.095c-12.645 0-23.015-11.805-23.015-26.18s10.149-26.2 23.015-26.2c12.867 0 23.236 11.804 23.015 26.2.02 14.375-10.148 26.18-23.015 26.18Zm85.051 0c-12.645 0-23.014-11.805-23.014-26.18s10.148-26.2 23.014-26.2c12.867 0 23.236 11.804 23.015 26.2 0 14.375-10.148 26.18-23.015 26.18Z" />
    </svg>
  );
  return <Globe className="w-4 h-4" />;
}

function buildRallyMessage(args: {
  catalystName: string;
  catalystXHandle: string | null;
  guestXHandle?: string | null;
  nominationUrl: string;
  /** When true, omit the URL from the body — caller passes it via &url= instead.
      X's intent endpoint behaves more predictably when the URL is a separate param. */
  urlSeparate?: boolean;
}): string {
  const guest = args.guestXHandle ? `@${args.guestXHandle.replace(/^@/, "")}` : "this guest";
  const at = args.catalystXHandle ? `Hey @${args.catalystXHandle.replace(/^@/, "")},` : `Hey ${args.catalystName},`;
  const body = `${at} would love to hear ${guest} on the dLogos podcast. Help amplify?`;
  return args.urlSeparate ? body : `${body} ${args.nominationUrl}`;
}

/**
 * Build an X compose-intent URL that opens the tweet composer with the rally
 * message pre-filled. We point straight at `/intent/tweet` so signed-in users
 * land in the composer in one hop — wrapping it in `/i/flow/login` was adding
 * an unnecessary "sign in to X" interstitial even for already-signed-in users.
 * Signed-out users still get X's native login prompt and are forwarded to the
 * composer afterwards, so the degraded path is no worse than before.
 */
function buildXRallyUrl(message: string, nominationUrl: string): string {
  return `https://x.com/intent/tweet?text=${encodeURIComponent(message)}&url=${encodeURIComponent(nominationUrl)}`;
}

function pickRallyTarget(socialLinks: SocialLink[]): { platform: SocialPlatform; url: string; xHandle: string | null } | null {
  if (socialLinks.length === 0) return null;
  const x = socialLinks.find((l) => l.platform === "x");
  if (x) {
    const handle = x.url.replace(/\/+$/, "").split("/").pop() || null;
    return { platform: "x", url: x.url, xHandle: handle };
  }
  const li = socialLinks.find((l) => l.platform === "linkedin");
  if (li) return { platform: "linkedin", url: li.url, xHandle: null };
  return { platform: socialLinks[0].platform, url: socialLinks[0].url, xHandle: null };
}

function truncateWords(text: string, maxWords: number): string {
  const words = text.trim().split(/\s+/);
  if (words.length <= maxWords) return text.trim();
  return words.slice(0, maxWords).join(" ") + "…";
}

// Catalyst Card component with teal gradient border
interface CatalystCardProps {
  catalyst: NominationCatalyst;
  isAdmin?: boolean;
  onEdit?: () => void;
  podcastId: string;
  xHandle: string;
  guestXHandle?: string | null;
}

function CatalystCard({ catalyst, isAdmin, onEdit, podcastId, xHandle, guestXHandle }: CatalystCardProps) {
  const initials = getInitials(catalyst.name);
  // Same broken-image handling as the speaker/fan avatars (GoldRingAvatar,
  // HexagonVoterAvatar): a missing OR unreachable image_url falls through to
  // initials instead of the browser's broken-image icon. Keyed by url.
  const [failedImageSrc, setFailedImageSrc] = useState<string | null>(null);
  const imageBroken = !!catalyst.image_url && failedImageSrc === catalyst.image_url;
  const showImage = !!catalyst.image_url && !imageBroken;
  const trimmedComment = (catalyst.comment ?? "").trim();
  const { rallyCount, rally, isRallying } = useCatalystRally({
    podcastId,
    xHandle,
    catalystId: catalyst.id,
    initialCount: catalyst.rally_count ?? 0,
  });

  const target = pickRallyTarget(catalyst.social_links);
  const nominationUrl = typeof window !== "undefined" ? window.location.href.split("?")[0] : "";

  // Resolve a dLogos profile URL from the first X social link (handle).
  // Falls back to no link when there's no X social — avatar/name render
  // as plain (non-clickable) elements.
  const xSocial = catalyst.social_links.find((l) => l.platform === "x");
  let profileHandle: string | null = null;
  if (xSocial) {
    try {
      const u = new URL(xSocial.url);
      const seg = u.pathname.replace(/\/+$/, "").split("/").filter(Boolean);
      const h = seg[0]?.replace(/^@/, "");
      if (h && !["i", "intent", "search", "home"].includes(h.toLowerCase())) {
        profileHandle = h;
      }
    } catch {
      // ignore malformed URLs
    }
  }
  const profileUrl = profileHandle ? buildProfileUrl(profileHandle) : null;

  const handleRally = async () => {
    if (target) {
      if (target.platform === "x") {
        // X path: URL passed via &url= (separate from body) + login-redirect wrapper so
        // signed-out users don't hit X's "Page not found" for /intent/tweet.
        const message = buildRallyMessage({
          catalystName: catalyst.name,
          catalystXHandle: target.xHandle,
          guestXHandle,
          nominationUrl,
          urlSeparate: true,
        });
        window.open(buildXRallyUrl(message, nominationUrl), "_blank", "noopener,noreferrer");
      } else {
        // Other platforms: no intent API — copy the full message (URL inline) to clipboard
        // and open the catalyst's profile so the user can paste.
        const message = buildRallyMessage({
          catalystName: catalyst.name,
          catalystXHandle: target.xHandle,
          guestXHandle,
          nominationUrl,
        });
        try {
          await navigator.clipboard.writeText(message);
        } catch {
          // ignore clipboard errors
        }
        window.open(target.url, "_blank", "noopener,noreferrer");
      }
    }
    void rally();
  };

  return (
    <div className="flex flex-col items-center text-center p-4 group relative rounded-xl hover:bg-gray-50 dark:hover:bg-dld-white/[0.05] transition-colors">
      {isAdmin && onEdit && (
        <button
          onClick={onEdit}
          className="absolute top-2 right-2 p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 opacity-0 group-hover:opacity-100 transition-opacity"
          title="Edit catalyst"
        >
          <Pencil className="w-3.5 h-3.5" />
        </button>
      )}

      {/* Avatar with teal gradient ring + verified-style Supported badge.
          Wrapped in a Link to the catalyst's dLogos profile when an X
          handle resolves; renders as a plain div otherwise. */}
      {(() => {
        const avatarBlock = (
          <div className="relative mb-3 group/avatar">
            <div
              className={`rounded-full p-[3px] transition-shadow ${profileUrl ? "group-hover/avatar:shadow-lg group-hover/avatar:shadow-teal-500/20" : ""}`}
              style={{ background: "linear-gradient(135deg, #2DD4BF, #22D3EE, #34D399)" }}
            >
              <div className="rounded-full p-[4px] bg-white dark:bg-[#0e0b16]">
                <div className="relative w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-gray-100 dark:bg-dld-white/10 flex items-center justify-center overflow-hidden">
                  {showImage ? (
                    <Image
                      src={imageUrlOr(catalyst.image_url)}
                      alt={catalyst.name}
                      fill
                      sizes="80px"
                      className="object-cover"
                      onError={() => setFailedImageSrc(catalyst.image_url ?? null)}
                    />
                  ) : (
                    <span className="text-xl sm:text-2xl font-bold text-teal-600 dark:text-teal-400">
                      {initials}
                    </span>
                  )}
                </div>
              </div>
            </div>
            {catalyst.supported && (
              <span
                className="absolute bottom-0 right-0 flex items-center justify-center w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-gradient-to-br from-teal-500 to-cyan-500 text-white ring-2 ring-white dark:ring-[#0e0b16] shadow-sm"
                title="Supported this nomination"
                aria-label="Supported this nomination"
              >
                <Check className="w-3 h-3 sm:w-3.5 sm:h-3.5" strokeWidth={3} />
              </span>
            )}
          </div>
        );
        return profileUrl ? (
          <Link href={profileUrl} aria-label={`View ${catalyst.name}'s dLogos profile`}>
            {avatarBlock}
          </Link>
        ) : avatarBlock;
      })()}

      {profileUrl ? (
        <Link
          href={profileUrl}
          className="font-author font-semibold text-gray-900 dark:text-white text-sm sm:text-base hover:text-teal-600 dark:hover:text-teal-400 transition-colors"
        >
          {catalyst.name}
        </Link>
      ) : (
        <h3 className="font-author font-semibold text-gray-900 dark:text-white text-sm sm:text-base">
          {catalyst.name}
        </h3>
      )}

      {catalyst.descriptor && (
        <p className="font-dm-sans text-[11px] sm:text-xs text-gray-400 dark:text-gray-500 mt-1 text-center max-w-full truncate">
          {truncateWords(catalyst.descriptor, 5)}
        </p>
      )}

      {trimmedComment && (
        <div className="w-full mt-3 text-left">
          <p className="text-[10px] uppercase tracking-wider font-medium text-gray-500 dark:text-gray-400 mb-1.5">
            Why Their Voice Would Be Valuable
          </p>
          <ExpandableText
            text={trimmedComment}
            maxLines={3}
            textClassName="text-xs sm:text-sm text-gray-700 dark:text-gray-200"
          />
        </div>
      )}

      {catalyst.supported && catalyst.support_proof_url && (
        <a
          href={catalyst.support_proof_url}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-1.5 inline-flex items-center gap-1 whitespace-nowrap text-[11px] text-teal-600/80 dark:text-teal-400/80 hover:text-teal-600 dark:hover:text-teal-400 hover:underline"
          title="View the post where this catalyst supported the nomination"
        >
          View support
          <ExternalLink className="w-3 h-3 flex-shrink-0" />
        </a>
      )}

      {catalyst.social_links.length > 0 && (
        <div className="mt-3 flex items-center gap-2">
          {catalyst.social_links.map((link, idx) => (
            <a
              key={idx}
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              className="p-1.5 text-gray-400 hover:text-teal-600 dark:hover:text-teal-400 transition-colors"
              title={`${link.platform}`}
            >
              {platformIcon(link.platform)}
            </a>
          ))}
        </div>
      )}

      {target && (
        <div className="mt-3 w-full">
          <Button
            size="sm"
            onClick={handleRally}
            disabled={isRallying}
            className="w-full gap-1 bg-gradient-to-r from-teal-500 to-cyan-500 hover:from-teal-600 hover:to-cyan-600 text-white border-0 min-w-0"
            title={`Rally ${catalyst.name}`}
          >
            <Megaphone className="w-3.5 h-3.5 flex-shrink-0" />
            <span className="truncate">
              {`Rally ${catalyst.name}`}
            </span>
          </Button>
          {rallyCount >= 3 && (
            <p className="mt-1 text-[11px] text-gray-500 dark:text-gray-400">
              {rallyCount} fans rallied
            </p>
          )}
        </div>
      )}

    </div>
  );
}

export function NominationCatalystsSection({
  ssrFallback,
  podcastId,
  xHandle,
  guestXHandle,
  speakerName,
  podcastName,
  className = "",
  customTitle,
  onSaveHeading,
  onResetHeading,
  customSubtitle,
  onSaveSubtitle,
  onResetSubtitle,
}: NominationCatalystsSectionProps) {
  const { isAdmin, isLoaded: isAuthLoaded } = useIsAdmin();
  const { accessToken } = useAccessToken();
  const { catalysts, isLoading, createCatalyst, updateCatalyst, deleteCatalyst, reorderCatalysts, mutate: mutateCatalysts } =
    useNominationCatalysts(podcastId, xHandle, ssrFallback);

  const [isManagerOpen, setIsManagerOpen] = useState(false);
  const [isInterestModalOpen, setIsInterestModalOpen] = useState(false);
  const [editingCatalyst, setEditingCatalyst] = useState<NominationCatalyst | null>(null);
  const [seedOpen, setSeedOpen] = useState(false);
  const headingRef = useRef<EditableSectionHeadingHandle>(null);
  const subheadingRef = useRef<EditableSectionSubheadingHandle>(null);
  // Pagination — mobile reveals 3 at a time, desktop 6. Reset on breakpoint
  // change so a desktop "Show more" doesn't leave 12 cards stranded on mobile.
  const [pageSize, setPageSize] = useState(DESKTOP_PAGE_SIZE);
  const [visibleCount, setVisibleCount] = useState(DESKTOP_PAGE_SIZE);
  // One subtext per browser session, not a carousel: the server and hydration render index 0, the
  // client then reads the session's own index (sessionSubtextIndex).
  const subtextIndex = useSyncExternalStore(subscribeNever, sessionSubtextIndex, () => 0);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mql = window.matchMedia(DESKTOP_MEDIA_QUERY);
    const apply = (matches: boolean) => {
      const next = matches ? DESKTOP_PAGE_SIZE : MOBILE_PAGE_SIZE;
      setPageSize(next);
      setVisibleCount(next);
    };
    apply(mql.matches);
    const handler = (e: MediaQueryListEvent) => apply(e.matches);
    mql.addEventListener("change", handler);
    return () => mql.removeEventListener("change", handler);
  }, []);

  const handleAddCatalyst = () => {
    setEditingCatalyst(null);
    setIsManagerOpen(true);
  };

  const handleEditCatalyst = (catalyst: NominationCatalyst) => {
    setEditingCatalyst(catalyst);
    setIsManagerOpen(true);
  };

  const canUseSeedDialog = Boolean(isAdmin && podcastId && xHandle && podcastName);

  const tooltipContent = (
    <div className="max-w-xs space-y-2">
      <p className="font-semibold">What&apos;s a Key Catalyst?</p>
      <p className="text-sm">
        A Key Catalyst is someone whose voice carries trust. By sharing or supporting this nomination,
        they help ensure the right conversations actually happen.
      </p>
    </div>
  );

  // Nothing to show and no admin controls to add it — hide entirely (header,
  // border, tooltip included) rather than showing an empty section to every
  // visitor. Loading/auth still resolving keeps the section mounted so a
  // podcast that DOES have catalysts doesn't flash empty first.
  if (!isLoading && isAuthLoaded && catalysts.length === 0 && !isAdmin) return null;

  return (
    <section className={`pt-10 sm:pt-16 border-t border-[#342249]/10 dark:border-white/10 ${className}`}>
      <V3SectionHeader
        title="Key Catalysts"
        collapsible={false}
        subtitle={
          <>
            <EditableSectionSubheading
              ref={subheadingRef}
              defaultSubtitle={null}
              customSubtitle={customSubtitle}
              onSave={onSaveSubtitle}
            />
            {!(customSubtitle && customSubtitle.trim().length > 0) && (
              <p
                key={subtextIndex}
                className="text-base transition-opacity duration-500 animate-in fade-in"
              >
                {SUBTEXT_ROTATION[subtextIndex]}
              </p>
            )}
          </>
        }
        titleNode={(isStuck) => (
          <div className="flex items-center gap-2">
            <EditableSectionHeading
              ref={headingRef}
              defaultTitle="Key Catalysts"
              customTitle={customTitle}
              onSave={onSaveHeading}
              className={isStuck ? "text-xl sm:text-2xl" : undefined}
            />
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    className="p-1 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition-colors"
                  >
                    <Info className="w-4 h-4" />
                  </button>
                </TooltipTrigger>
                <TooltipContent
                  side="right"
                  className="max-w-xs bg-white dark:bg-dld-white/[0.03] border border-gray-200 dark:border-dld-white/10 shadow-lg p-3"
                >
                  {tooltipContent}
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          </div>
        )}
        rightContent={
          isAdmin ? (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleAddCatalyst}
                className="px-4 py-2 rounded-lg bg-dld-violet text-white text-sm font-medium font-author relative overflow-hidden gradient-btn transition-all duration-200 active:scale-95 inline-flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                Add Catalyst
              </button>
              <AdminSectionControls
                isAdmin={isAdmin}
                onEditHeading={
                  onSaveHeading ? () => headingRef.current?.enterEdit() : undefined
                }
                onResetHeading={onResetHeading}
                onEditSubheading={
                  onSaveSubtitle ? () => subheadingRef.current?.enterEdit() : undefined
                }
                onResetSubheading={onResetSubtitle}
                onEditManually={canUseSeedDialog ? handleAddCatalyst : undefined}
                onSeedWithAI={canUseSeedDialog ? () => setSeedOpen(true) : undefined}
              />
            </div>
          ) : undefined
        }
      >
        <div className="space-y-6">

      {/* Loading state */}
      {(isLoading || !isAuthLoaded) && (
        <div className="py-8 flex items-center justify-center">
          <div className="flex items-center space-x-2">
            <div className="h-2 w-2 bg-gray-300 dark:bg-gray-600 rounded-full animate-pulse" />
            <div className="h-2 w-2 bg-gray-300 dark:bg-gray-600 rounded-full animate-pulse delay-150" />
            <div className="h-2 w-2 bg-gray-300 dark:bg-gray-600 rounded-full animate-pulse delay-300" />
          </div>
        </div>
      )}

      {/* Empty state — only reachable when isAdmin (non-admins hit the early
          `return null` above and never see this section at all). */}
      {!isLoading && isAuthLoaded && catalysts.length === 0 && (
        <div className="space-y-3">
          <AdminHiddenSectionNotice label="key catalysts" />
          <div className="relative py-12 text-center rounded-xl overflow-hidden bg-gradient-to-br from-teal-50 via-cyan-50 to-emerald-50 dark:from-teal-950/30 dark:via-cyan-950/30 dark:to-emerald-950/30 border border-teal-200/50 dark:border-teal-800/50">
            {/* Decorative gradient orbs */}
            <div className="absolute top-0 right-0 w-32 h-32 bg-gradient-to-br from-teal-400/20 to-cyan-400/20 rounded-full blur-3xl" />
            <div className="absolute bottom-0 left-0 w-24 h-24 bg-gradient-to-br from-emerald-400/20 to-teal-400/20 rounded-full blur-2xl" />

            <div className="relative z-10">
              {/* Icon */}
              <div className="mx-auto w-14 h-14 rounded-full bg-gradient-to-br from-teal-500 to-cyan-500 flex items-center justify-center mb-4 shadow-lg shadow-teal-500/25">
                <Users className="w-7 h-7 text-white" />
              </div>

              <h3 className="font-author text-lg font-semibold text-gray-900 dark:text-white mb-2">
                No key catalysts yet
              </h3>
              <p className="text-gray-600 dark:text-gray-400 mb-5 max-w-sm mx-auto px-4">
                Add individuals or organizations lending their voice to amplify this nomination.
              </p>
              <Button
                onClick={handleAddCatalyst}
                className="bg-gradient-to-r from-teal-500 to-cyan-500 hover:from-teal-600 hover:to-cyan-600 text-white border-0 px-6"
              >
                <Plus className="w-4 h-4 mr-2" />
                Add First Catalyst
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Catalysts Grid */}
      {catalysts.length > 0 && (() => {
        // Clamp visible count against the live list so deletes/seeding don't
        // leave the buttons referring to non-existent cards.
        const effectiveVisibleCount = Math.min(visibleCount, catalysts.length);
        const visibleCatalysts = catalysts.slice(0, effectiveVisibleCount);
        const hasMore = catalysts.length > effectiveVisibleCount;
        const canShowLess = effectiveVisibleCount > pageSize;
        return (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 sm:gap-5">
              {visibleCatalysts.map((catalyst) => (
                <CatalystCard
                  key={catalyst.id}
                  catalyst={catalyst}
                  isAdmin={isAdmin}
                  onEdit={() => handleEditCatalyst(catalyst)}
                  podcastId={podcastId}
                  xHandle={xHandle}
                  guestXHandle={guestXHandle}
                />
              ))}
            </div>
            {(hasMore || canShowLess) && (
              <div className="flex items-center justify-center gap-3 mt-4">
                {canShowLess && (
                  <button
                    onClick={() => setVisibleCount(pageSize)}
                    className="px-5 py-2 text-sm font-medium rounded-full dark:backdrop-blur-sm bg-gray-100 dark:bg-dld-white/[0.06] border border-gray-200 dark:border-dld-white/10 text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white hover:border-dld-violet/40 transition-all"
                  >
                    Show less
                  </button>
                )}
                {hasMore && (
                  <button
                    onClick={() =>
                      setVisibleCount((prev) => {
                        // Grow from what's actually visible so a stale
                        // over-count after a delete doesn't cause a phantom jump.
                        const base = Math.min(prev, catalysts.length);
                        return Math.min(base + pageSize, catalysts.length);
                      })
                    }
                    className="px-5 py-2 text-sm font-medium rounded-full dark:backdrop-blur-sm bg-gray-100 dark:bg-dld-white/[0.06] border border-gray-200 dark:border-dld-white/10 text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white hover:border-dld-violet/40 transition-all"
                  >
                    Show more
                  </button>
                )}
              </div>
            )}
          </>
        );
      })()}

      {/* Soft CTA — temporarily hidden per product request */}
      {/* {!isLoading && isAuthLoaded && (
        <div className="pt-6">
          <div className="flex flex-col sm:flex-row items-center justify-center gap-2 sm:gap-3 text-center sm:text-left">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-teal-500" />
              <span className="font-dm-sans text-gray-600 dark:text-gray-400">
                Interested in becoming a Key Catalyst?
              </span>
            </div>
            <button
              onClick={() => setIsInterestModalOpen(true)}
              className="font-dm-sans font-medium text-teal-600 dark:text-teal-400 hover:text-teal-700 dark:hover:text-teal-300 underline underline-offset-2 decoration-teal-600/30 hover:decoration-teal-600 transition-colors"
            >
              Reach out to partner with us
            </button>
          </div>
        </div>
      )} */}

      {/* Interest Modal */}
      <NominationCatalystInterestModal
        isOpen={isInterestModalOpen}
        onClose={() => setIsInterestModalOpen(false)}
        podcastId={podcastId}
        xHandle={xHandle}
        speakerName={speakerName}
      />

      {/* Admin Manager Modal */}
      <NominationCatalystManager
        isOpen={isManagerOpen}
        onClose={() => {
          setIsManagerOpen(false);
          setEditingCatalyst(null);
        }}
        catalysts={catalysts}
        editingCatalyst={editingCatalyst}
        onCreate={createCatalyst}
        onUpdate={updateCatalyst}
        onDelete={deleteCatalyst}
        onReorder={reorderCatalysts}
      />

      {/* Seed Dialog */}
      {canUseSeedDialog && podcastId && xHandle && podcastName && (
        <SectionSeedDialog
          open={seedOpen}
          onOpenChange={setSeedOpen}
          title="Key Catalysts"
          podcastId={podcastId}
          podcastName={podcastName}
          showAuthorToggle
          seedEndpoint="/api/v2/admin/seed-nomination/catalysts"
          // mode=generate returns rows for review/edit without writing; save
          // re-POSTs the same endpoint with mode=apply + edited rows.
          // force_regenerate so generate doesn't short-circuit when AI rows exist.
          seedParams={{ x_handle: xHandle, mode: "generate", force_regenerate: true }}
          promptKey="nomination_catalysts"
          renderReview={(data, onChange) => {
            const rows: CatalystRow[] = Array.isArray(data?.rows) ? data.rows : [];
            return (
              <CatalystsReview
                items={rows}
                onChange={(next) => onChange({ ...data, rows: next })}
              />
            );
          }}
          onSave={async (data, postAsDlogos) => {
            const rows: CatalystRow[] = stripDeletedRows(Array.isArray(data?.rows) ? data.rows : []);
            if (rows.length === 0) {
              adminToast({ variant: "destructive", title: "Nothing to save — add at least one catalyst." });
              throw new Error("empty rows");
            }
            const res = await fetch("/api/v2/admin/seed-nomination/catalysts", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${accessToken ?? ""}`,
              },
              body: JSON.stringify({
                podcast_id: podcastId,
                x_handle: xHandle,
                mode: "apply",
                rows,
                post_as_dlogos: postAsDlogos,
              }),
            });
            const payload = await res.json();
            if (!res.ok || !payload.success) {
              throw new Error(payload?.message || payload?.error || `HTTP ${res.status}`);
            }
            mutateCatalysts();
          }}
        />
      )}
        </div>
      </V3SectionHeader>
    </section>
  );
}

export default NominationCatalystsSection;
