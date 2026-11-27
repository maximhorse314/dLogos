import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useSWRConfig } from "swr";
import Link from "next/link";
import Head from "next/head";
import dynamic from "next/dynamic";
import { useRouter } from "next/router";
import { GetServerSideProps } from "next";
import { useQuery, useQueryClient, QueryClient, dehydrate, DehydratedState } from "@tanstack/react-query";
import { guestPageKeys, nominationPledgeKeys } from "@/lib/queryKeys";
import { timed, serverTimingHeader, type SsrTimings } from "@/lib/ssrTiming";
import { hostnameFromHostHeader } from "@/lib/pledging/pledgingUi";
import { resolveBeneficiaryBySlug, toPublicBeneficiaryList } from "@/lib/pledging/beneficiary";
import {
  toPledgeLeaderboard,
  type PledgeLeaderboardRow,
} from "@/lib/pledging/leaderboard";
import { pickImageVariantForUA } from "@/lib/seo/imageForUserAgent";
import { overridesFromPageConfig } from "@/lib/share-templates/readOverrides";
import {
  isCustomSlotCode,
  isShareParamCode,
  customSlotFromCode,
} from "@/lib/share-templates/config";
import { toast } from "sonner";
// Modals below are all conditionally rendered (open/close state), like the
// ManageSponsorsModal/etc. block further down — dynamic-imported so their code
// isn't in the page's initial chunk for the visits that never open them.
const BridgeModal = dynamic(
  () => import("@/components/podcast/BridgeModal").then((m) => m.BridgeModal),
  { ssr: false },
);
import { motion } from "framer-motion";

// Confetti is heavy (~30KB gzipped) and only renders for a few seconds after a
// successful vote. Dynamic-import it client-side so the cold mobile bundle stays
// lean. ssr:false because Confetti reads window dimensions and never runs server-side.
const Confetti = dynamic(() => import("react-confetti"), { ssr: false });

// UI Components
import { TooltipProvider } from "@/components/ui/tooltip";
import { Card, CardContent } from "@/components/ui/card";
import { Grid } from "@/components/ui/atoms/grid/Grid";
// import { V3SectionNav } from "@/components/podcast/v3/V3SectionNav";
import { usePodcastActivity } from "@/hooks/usePodcastActivity";
import { mapActivityToV3Activity } from "@/components/podcast/v3/v3DataMappers";
import type { V3Activity } from "@/components/podcast/v3/types";
import Text from "@/components/ui/atoms/typography/Text";
import { Button } from "@/components/ui/button";
import { Button as OldButton } from "@/components/ui/button";
import { BlinkerArrow } from "@/components/ui/atoms/blinker-arrow/BlinkerArrow";
import { ArrowLeft, ChevronUp } from "lucide-react";

// Page Components
import { useHostProfiles } from "@/hooks/useHostProfiles";
import {
  // Types
  NominationData,
  NominationCardData,
  // Components
  HeroSection,
  ShapeDiscussionSection,
  RelatedNominations,
  // Petition-Style Components
  NominationSignForm,
  NominationPledgesSection,
  NominationContextSection,
  NominationCatalystsSection,
  NominationUpdatesSection,
  // Disabled: redundant with voices; re-enable when AI seeding work lands.
  // NominationWhatPeopleAreSayingSection,
  NominationPulseCard,
  NominationSectionNav,
} from "@/components/nomination";
import {
  useNominationPledgeData,
  FULL_BOARD_LIMIT,
} from "@/components/nomination/useNominationPledgeData";
// Imported from the atom module (not the barrel) so the static bundle doesn't
// pull in EditNominationLayoutModal just for this constant.
import { DEFAULT_NOMINATION_SECTIONS } from "@/lib/nomination/defaults";
import type {
  NominationPageConfig,
  NominationPageSection,
  NominationContextSource,
  NominationSectionId,
} from "@/components/nomination";
import { NominationSupportersSection } from "@/components/podcast/v2/NominationSupportersSection";
import { NominationFeaturedVideosSection } from "@/components/nomination/NominationFeaturedVideosSection";
import { NominationEmbeddedMediaSection } from "@/components/nomination/NominationEmbeddedMediaSection";
import { NominationShareSection } from "@/components/nomination/NominationShareSection";
import { NominationSponsorsSection } from "@/components/nomination/NominationSponsorsSection";
import { NominationPresentedByStrip } from "@/components/nomination/NominationPresentedByStrip";
import { useNominationSponsors } from "@/hooks/useNominationSponsors";
import type { NominationSponsor } from "@/services/nominations";
import { sortSponsorsByTier } from "@/lib/nomination/sponsorTiers";
import { goldPresentedSponsors, EXAMPLE_PRESENTED_SPONSORS } from "@/legacy/share-images/lib/canvas-share/render-sponsored";
import { readLocalBoostCents } from "@/lib/nomination/localBoost";
import { boostEnabledFor } from "@/lib/nomination/boostEnabled";
import { buildSupporterRows, type SupporterSort } from "@/lib/nomination/supporterRows";
import {
  ChampionHubCard,
  ChampionHubModal,
  ChampionHubSection,
  trackChampionHubOpen,
  type ChampionHubData,
  type ChampionHubHandlers,
  type ChampionHubSurface,
} from "@/components/nomination/ChampionHub";
import type { ChampionActionInput } from "@/components/nomination/championHubLogic";
import { NominationProgressBanner } from "@/components/nomination/NominationProgressBanner";
import { RecentVotesList } from "@/components/nomination/RecentVotesList";
// The landing welcome renders only for newcomers, so its code loads on demand.
const NominationWelcomeModal = dynamic(
  () => import("@/components/nomination/welcome/NominationWelcomeModal").then((m) => m.NominationWelcomeModal),
  { ssr: false },
);
import { trackWelcomeAction, trackWelcomeView } from "@/components/nomination/welcome/welcomeAnalytics";
import {
  buildWelcome,
  markSeen,
  readSeen,
  readWelcomeVariant,
  storeWelcomeVariant,
  welcomeGate,
  welcomeSeenKey,
  welcomeStageFor,
  welcomeVariantFor,
  type WelcomeSource,
  type WelcomeVariant,
} from "@/components/nomination/welcome/welcomeLogic";
import { useNominationInviter } from "@/hooks/queries/useNominationInviter";
import { peekPendingFlow } from "@/prototypes/nominate/components/pendingFlow";
import { isNominateFlowOpen } from "@/components/nominate/flowOpen";
import { getFOMOMilestone } from "@/lib/nomination/fomoMilestone";
import { isSectionVisible } from "@/components/nomination/isSectionVisible";
import { LazyMount } from "@/components/nomination/LazyMount";
import { defaultVisibilityFor, DEFAULT_ACTIVITY_FEED_SPEED } from "@/lib/nomination/defaults";
import { SECTION_VISIBILITY_DEFAULTS } from "@/lib/nomination/sections";
import { applySectionTitle, applySectionSubtitle } from "@/components/nomination/sectionTitleHelpers";

// Admin / post-vote modals — only mounted when an admin opens the editor or after
// a successful sign action. Import deep (not via the barrel) so the dynamic chunk
// only contains the modal itself, not every other nomination export.
const ManageSponsorsModal = dynamic(
  () => import("@/components/nomination/ManageSponsorsModal").then((m) => m.ManageSponsorsModal),
  { ssr: false },
);
const EditNominationLayoutModal = dynamic(
  () =>
    import("@/components/nomination/EditNominationLayoutModal").then(
      (m) => m.EditNominationLayoutModal,
    ),
  { ssr: false },
);
const NominationContextEditModal = dynamic(
  () =>
    import("@/components/nomination/NominationContextEditModal").then(
      (m) => m.NominationContextEditModal,
    ),
  { ssr: false },
);
const PasteFromClaudeModal = dynamic(
  () =>
    import("@/components/nomination/PasteFromClaudeModal").then(
      (m) => m.PasteFromClaudeModal,
    ),
  { ssr: false },
);
import { UniversalShare } from "@/components/podcast/v3/universal-share";
import type { VoteResult, ShapeResult } from "@/components/podcast/v3/universal-share/types";
import { V3LiveActivityBand } from "@/components/podcast/v3/V3LiveActivityBand";
const ActivityModal = dynamic(
  () => import("@/components/explore/ActivityModal").then((m) => m.ActivityModal),
  { ssr: false },
);
import type { GlobalActivity } from "@/hooks/useGlobalActivity";

// Petition-Style Hooks
import { useNominationSignaturesInfinite, useSignerStats, type SignerStats } from "@/hooks/useNominationSignatures";
import { useNominationVideos, type NominationVideo } from "@/hooks/useNominationVideos";
import { useNominationUpdates, type NominationUpdate } from "@/hooks/useNominationUpdates";
import type { NominationCatalyst } from "@/hooks/useNominationCatalysts";
import { useEmbeddedMedia } from "@/hooks/useEmbeddedMedia";
import {
  useNominationBoostSummary,
  useNominationBoostHistory,
  type BoostHistoryItem,
} from "@/hooks/useNominationBoostSummary";
import { useNominationPledgeActivity } from "@/hooks/queries/useNominationPledgeActivity";

// Interfaces and utils
import {
  PodcastBase,
  Podcast,
  PodcastPageConfig,
  PodcastNomination,
  PodcastEmbeddedMedia,
  Topic,
} from "@/interfaces/podcast";
import GuestSEOHead from "@/components/GuestSEOHead";
import { UserIdentity } from "@/interfaces/petition";
import type { PledgeStats, PublicBeneficiaryResponse } from "@/interfaces/pledge";
import { buildPledgeSeoSentence } from "@/lib/seo/pledgeSeoSentence";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import {
  type ResolvedNominee,
  nomineeKey,
  nomineeRpcFilter,
} from "@/utils/nomineeIdentity";
import {
  formatTwitterHandle,
  isValidTwitterHandle,
  generateDisplayName,
  generatePodcastUrl,
  generatePodGuestUrl,
  generateGuestPath,
  extractNameFromXHandle,
  sanitizeForSerialization,
  getHighResTwitterAvatar,
  getAvatarImageUrl,
} from "@/utils/utils";
import { getProxiedImageUrl } from "@/utils/imageProxy";
import { stripHtml } from "@/utils/stripHtml";
import { readServerIdentity } from "@/utils/serverIdentity";
import {
  assemblePodcastActivity,
  type PodcastActivity as PodcastActivityRow,
} from "@/lib/podcast/assembleActivity";
import { NOMINATION_PAGE_LIMITS, resolveDeviceLimit } from "@/lib/nomination/pageLimits";
import { isMobileUserAgent } from "@/lib/http/device";
import { getGuestShareImageUrl } from "@/lib/share-templates/storage";
import type { CustomShareTemplateRow } from "@/hooks/useNominationCustomShareTemplates";
import { isBackerShareParam } from "@/lib/canvas-share/backerShareParam";
import { useAuthState } from "@/hooks/useAuthState";
import type { PodcastActivity } from "@/hooks/usePodcastActivity";
import type { NominationSignature } from "@/hooks/useNominationSignatures";
import { useSidebar } from "@/contexts/SidebarContext";
import useAuth from "@/hooks/useAuth";
import { getFEAccessToken } from "@/utils/auth";
import { shallowLoginEmail } from "@/utils/auth/shallowLoginEmail";
import { useNominationSharesCount } from "@/hooks/useNominationSharesCount";
import { useNominationPageViewsCount } from "@/hooks/useNominationPageViewsCount";
import { useNominationPageViewTracker } from "@/hooks/useNominationPageViewTracker";
import { useTopics } from "@/hooks/useTopics";
import { AuthenticationDialog } from "@/components/auth/AuthenticationDialog";
import { AUTH_DIALOG_CONTENT_FOR_PODCAST } from "@/constants";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { PodcastEmbeddedMediaGrid } from "@/components/podcast/PodcastEmbeddedMediaGrid";
import { DeepDiveSection } from "@/components/podcast/DeepDiveSection";
import { RecentVotes } from "@/components/RecentVotes";
import { isDLogosEmail } from "@/utils/utils";
import { viewAsFanFromCookies } from "@/lib/admin/viewAsFan";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { shouldHidePage } from "@/lib/nomination/hiddenGate";
import { resolveNominationCategories } from "@/constants/categories";
import { resolveDisplayTaxonomy } from "@/constants/taxonomyDisplay";
import { AdminEditButton } from "@/components/admin/AdminEditButton";
// Admin-only furniture on a page every visitor loads: lazy, so neither the hub
// nor its live data source reaches the public chunk.
const AdminHubMount = dynamic(() => import("@/components/admin/hub/AdminHubMount").then((m) => m.AdminHubMount), { ssr: false, loading: () => null });
import { nominationHubEntity } from "@/components/admin/hub/pageEntity";
import type { HubToolHost } from "@/components/admin/hub/types";
import { useNominationFavorite } from "@/hooks/useNominationFavorite";
import { NominationEpisodeCards } from "@/components/nomination/NominationEpisodeSection";

import { triggerCTAFromEngagement } from "@/components/podcast/NominateAnotherCTA";
import { useEngageQuickVote } from "@/components/engage/useEngageQuickVote";
import type { SignaturePostData, SignatureTarget } from "@/lib/nomination/postNominationSignature";
import { useEngageShare } from "@/components/engage/useEngageShare";
import { useNominateFlow } from "@/components/nominate/useNominateFlow";
import { useEngageHashTrigger } from "@/components/engage/useEngageHashTrigger";
import { ENGAGE_INTENTS } from "@/components/nominate/nominateOpenConfig";
const NominateModal = dynamic(
  () => import("@/components/nominate/NominateModal").then((m) => m.NominateModal),
  { ssr: false },
);
import { writeLocalPledge } from "@/lib/pledging/localPledge";
import { usePledgingUiEnabled } from "@/lib/pledging/pledgingUi";
const DelphiTopicModal = dynamic(
  () =>
    import("@/components/podcast/v3/topics/DelphiTopicModal").then(
      (m) => m.DelphiTopicModal,
    ),
  { ssr: false },
);
import {
  getPendingPostSignEngage,
  clearPendingPostSignEngage,
} from "@/utils/pendingPostSignEngage";
import { armFavoritesNudgeOnFirstSign } from "@/utils/favoritesNudge";
import { RecentVotesSkeleton } from "@/components/RecentVotesSkeleton";

// Mapping from section IDs (as stored in admin config) to sticky-header nav entries.
// navIds are the user-facing identifiers used in the URL (?f=) and as keys
// for sectionRefs / active-section state — kept distinct from admin section.id
// so they can stay short and human-readable.
const NAV_SECTION_MAP: Record<string, { navId: string; label: string }> = {
  context:    { navId: "context",    label: "Context" },
  voices:     { navId: "media",      label: "Voices" },
  sponsor:    { navId: "sponsor",    label: "Sponsors" },
  catalysts:  { navId: "catalysts",  label: "Catalysts" },
  updates:    { navId: "updates",    label: "Updates" },
  shape:      { navId: "shape",      label: "Topics & Questions" },
  // "saying" intentionally omitted — redundant with "voices"; will be revisited
  // alongside upcoming AI-seeding fixes.
  // saying:     { navId: "saying",     label: "Saying" },
  pledges:    { navId: "pledges",    label: "Pledges" },
  supporters: { navId: "supporters", label: "Supporters" },
  featured_videos: { navId: "videos", label: "Videos" },
};

// Below-the-fold sections whose body is wrapped in LazyMount. EVERY SECTION IS IN
// THE SSR HTML, including these — LazyMount defers the browser's RENDERING WORK
// with `content-visibility: auto`, it does not withhold content. Membership here
// only means "this section is far enough down to be worth containing".
//
// It used to mean the opposite: LazyMount rendered nothing until an effect fired,
// so these ten shipped as empty divs and anything that doesn't run JavaScript saw
// a blank page below the fold — which also threw away the first-page data
// getServerSideProps fetches for them. See LazyMount's own docstring.
//
// context (the case-for-conversation, above the fold) and shape (topics/questions,
// the primary interaction right under it) are excluded because containing content
// that is immediately visible costs more than it saves.
const LAZY_MOUNT_SECTIONS = new Set<string>([
  "voices",
  "pledges",
  "catalysts",
  "updates",
  "supporters",
  "featured_videos",
  "deep_dive",
  "related",
  "share",
  "sponsor",
]);

// Find the nearest scrollable ancestor of `el`, walking up the DOM. Used by
// the slow ?f= scroll because mobile and desktop use different scroll
// containers (desktop: [data-app-shell-main], mobile: an unmarked wrapper).
// Returns null when no ancestor is actually scrollable — caller should fall
// back to el.scrollIntoView so the browser picks the surface itself.
function getScrollParent(el: HTMLElement): HTMLElement | Window | null {
  let parent: HTMLElement | null = el.parentElement;
  while (parent) {
    const overflowY = window.getComputedStyle(parent).overflowY;
    const isScrollable =
      (overflowY === "auto" || overflowY === "scroll") &&
      parent.scrollHeight > parent.clientHeight;
    if (isScrollable) return parent;
    parent = parent.parentElement;
  }
  if (document.documentElement.scrollHeight > window.innerHeight) return window;
  return null;
}

// AppShell renders {children} in BOTH the desktop shell (hidden md:block) and
// the mobile wrapper (md:hidden), so every section lives in the DOM twice
// with one copy inside a display:none ancestor. `el.offsetParent === null`
// identifies that hidden copy (zero-rect, can't be scrolled to). The section
// ref callback uses this so sectionRefs always points to the visible copy.
function isVisibleInLayout(el: HTMLElement): boolean {
  return el.offsetParent !== null;
}

// Custom-eased scroll animation. Native `scrollTo({ behavior: "smooth" })` is
// short and snappy (~300-500ms) which feels like a jump for long deep-link
// scrolls; this runs over a controllable duration with cosine ease-in-out.
function animateScrollY(target: HTMLElement | Window, toY: number, duration: number) {
  const isWindow = target === window;
  const getY = () => isWindow ? window.scrollY : (target as HTMLElement).scrollTop;
  const setY = (y: number) => {
    if (isWindow) window.scrollTo(0, y);
    else (target as HTMLElement).scrollTo(0, y);
  };
  const fromY = getY();
  const distance = toY - fromY;
  if (Math.abs(distance) < 1) return;
  const ease = (t: number) => 0.5 * (1 - Math.cos(Math.PI * t));
  let startTime: number | null = null;
  const tick = (now: number) => {
    if (startTime === null) startTime = now;
    const progress = Math.min((now - startTime) / duration, 1);
    setY(fromY + distance * ease(progress));
    if (progress < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

// Module-level dedup so the ?f= auto-scroll fires at most once per (path + f)
// across React Strict Mode double-mounts and dev HMR re-runs (a `useRef` guard
// gets reset on those, causing duplicate scrolls that fight each other).
const handledFocusKeys = new Set<string>();

// SEO Head component
interface GuestPageSEOHeadProps {
  podcast: PodcastBase | null;
  nominee: UserIdentity | null;
  seo?: {
    title: string;
    description: string;
    canonicalUrl: string;
    imageUrl: string;
    keywords?: string;
    modifiedTime?: string;
  };
  currentVoteCount?: number;
  initialTopics?: Topic[];
  initialQuestions?: Topic[];
}

function GuestPageSEOHead({
  podcast,
  nominee,
  seo,
  currentVoteCount = 0,
  initialTopics = [],
  initialQuestions = [],
}: GuestPageSEOHeadProps) {
  const displayName = nominee ? generateDisplayName(nominee) : "Guest";

  // SEO data with fallbacks
  const pageTitle =
    seo?.title ||
    (podcast && nominee
      ? `Vote for ${displayName} on ${podcast.name} | dLogos`
      : "Podcast Guest Nomination | dLogos");
  const pageDescription =
    seo?.description ||
    (podcast && nominee
      ? `Vote to get ${displayName} on ${podcast.name}! Join ${currentVoteCount.toLocaleString()} people who want to see this dialogue happen. ${podcast.description ? podcast.description.replace(/<[^>]*>/g, "").substring(0, 100) + "..." : ""}`
      : "Vote for your favorite podcast guests and help shape meaningful dialogue.");
  const pageUrl = seo?.canonicalUrl || "";
  const pageImage = seo?.imageUrl || "";

  return (
    <Head>
      {/* Primary Meta Tags */}
      <title>{pageTitle}</title>
      <meta name="title" content={pageTitle} />
      <meta name="description" content={pageDescription} />
      {seo?.keywords && <meta name="keywords" content={seo.keywords} />}
      <link rel="canonical" href={pageUrl} />

      {/* Open Graph / Facebook - Enhanced */}
      <meta property="og:type" content="article" />
      <meta property="og:url" content={pageUrl} />
      <meta property="og:title" content={pageTitle} />
      <meta property="og:description" content={pageDescription} />
      <meta property="og:site_name" content="dLogos" />
      {pageImage && (
        <>
          <meta property="og:image" content={pageImage} />
          <meta property="og:image:url" content={pageImage} />
          <meta property="og:image:secure_url" content={pageImage} />
          <meta property="og:image:width" content="1200" />
          <meta property="og:image:height" content="630" />
          <meta property="og:image:alt" content={`Vote for ${displayName} on ${podcast?.name}`} />
          <meta property="og:image:type" content="image/jpeg" />
        </>
      )}

      {/* Twitter - Enhanced */}
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:url" content={pageUrl} />
      <meta name="twitter:title" content={pageTitle} />
      <meta name="twitter:description" content={pageDescription} />
      {pageImage && <meta name="twitter:image" content={pageImage} />}
      <meta name="twitter:creator" content={nominee?.x_handle ? `@${nominee.x_handle.replace("@", "")}` : "@dLogosxyz"} />

      {/* Article metadata for better indexing */}
      <meta property="article:section" content="Podcast Guest Voting" />
      {seo?.modifiedTime && <meta property="article:modified_time" content={seo.modifiedTime} />}

      {/* Topic tags for article indexing - helps with categorization */}
      {initialTopics?.slice(0, 5).map((topic) => (
        <meta key={`topic-tag-${topic.id}`} property="article:tag" content={topic.title} />
      ))}
      {initialQuestions?.slice(0, 5).map((question) => (
        <meta key={`question-tag-${question.id}`} property="article:tag" content={question.title} />
      ))}

      {/* App link tags for mobile */}
      <meta property="al:ios:url" content={pageUrl} />
      <meta property="al:android:url" content={pageUrl} />
      <meta property="al:web:url" content={pageUrl} />

      {/* Robots directive for search engines */}
      <meta name="robots" content="index, follow, max-image-preview:large" />

      {/* Theme color */}
      <meta name="theme-color" content="#826bff" />
    </Head>
  );
}

// Auth protected action types
type AuthAction = "vote" | "related_vote";

// Pending action storage key
const PENDING_ACTION_KEY = "dlogos_pending_action";

interface PendingAction {
  type: AuthAction;
  podcastId: string;
  xHandle: string;
  timestamp: number;
  // Additional fields for related_vote actions
  redirectUrl?: string;
  nominationId?: string;
}

// Helper to store pending action
function storePendingAction(action: PendingAction) {
  if (typeof window !== "undefined") {
    localStorage.setItem(PENDING_ACTION_KEY, JSON.stringify(action));
  }
}

// Helper to get and clear pending action
function getPendingAction(): PendingAction | null {
  if (typeof window === "undefined") return null;
  const stored = localStorage.getItem(PENDING_ACTION_KEY);
  if (!stored) return null;

  try {
    const action = JSON.parse(stored) as PendingAction;
    // Only return if action is less than 5 minutes old
    if (Date.now() - action.timestamp > 5 * 60 * 1000) {
      localStorage.removeItem(PENDING_ACTION_KEY);
      return null;
    }
    return action;
  } catch {
    localStorage.removeItem(PENDING_ACTION_KEY);
    return null;
  }
}

// Helper to clear pending action
function clearPendingAction() {
  if (typeof window !== "undefined") {
    localStorage.removeItem(PENDING_ACTION_KEY);
  }
}

interface BotSEOProps {
  podcast: Podcast | null;
  nominee: UserIdentity | null;
  fallbackSignaturesCount: number;
  seo?: {
    title: string;
    description: string;
    canonicalUrl: string;
    imageUrl: string;
    keywords?: string;
    modifiedTime?: string;
  };
  initialTopics?: Topic[];
  initialQuestions?: Topic[];
  // Total counts (the arrays above are capped at the SEO sample size, so
  // their `.length` would understate the real numbers in stat displays).
  initialTopicsCount: number;
  initialQuestionsCount: number;
}

type GuestPageProps = {
  seoProps: BotSEOProps;
  dehydratedState: DehydratedState;
  ssrSharesCount: number;
  ssrPageViewsCount: number;
  ssrActivities: PodcastActivity[];
  ssrUserSignature: NominationSignature | null;
  ssrUserProfile: {
    id: string;
    email: string | null;
    first_name: string | null;
    last_name: string | null;
    image_url: string | null;
    x_handle: string | null;
  } | null;
  ssrInitialHostProfiles: Array<{
    first_name: string | null;
    image_url: string | null;
    x_handle?: string | null;
  } | null>;
  // First page of the sections that used to fetch client-side only. All three
  // come off the same `get_nomination_page_sections` round trip, so they cost
  // nothing extra, and their hooks take them as SWR fallbackData — which is what
  // makes these sections present in the SSR HTML for crawlers and on first paint.
  ssrCatalysts: NominationCatalyst[];
  ssrUpdates: NominationUpdate[];
  ssrVideos: NominationVideo[];
  /** Server-resolved device classification (see lib/http/device.ts). Threaded
   *  through rather than re-derived client-side via matchMedia so the activity
   *  feed's client refetch asks for the SAME page size the SSR seed used —
   *  a client guess disagreeing with the server's would split the cache entry
   *  or immediately refetch a different size on mount. */
  ssrIsMobile: boolean;
  // The nominee's identity (id + slug + x_handle), resolved server-side
  // regardless of whether the [xHandle] URL segment arrived as a handle or a
  // profiles.slug. The client derives the slug-first cache key (nomineeKey) and
  // the display handle from this — slug-form URLs would otherwise produce the
  // wrong handle and miss the SSR-seeded cache, and X-less nominees have no
  // handle to re-derive at all.
  resolvedNominee: ResolvedNominee;
  /*
   * THE HOST HEADER, so `usePledgingUiEnabled` can answer on the server.
   *
   * That hook reads `window.location.hostname` in an effect and returns false until it
   * has one, which meant EVERY pledging surface on this page was absent from the SSR
   * HTML: the Pledges section rendered as an empty 174-byte div, and the nav pill, the
   * rail card and the backing rows appeared a beat after hydration.
   *
   * Safe here specifically because this page sends `Cache-Control: private, no-store`
   * (see the top of getServerSideProps). A page cached across hostnames must not do
   * this — one deployment answers to both a *.vercel.app alias and a custom domain,
   * which resolve differently.
   */
  ssrHostname: string | null;
  /*
   * The recipient of the earmarked portion, resolved in-process rather than over an HTTP
   * hop to our own `/beneficiary` route. Null when the show takes no pledges, when none
   * is configured, or when the read failed — all three mean the section falls back to
   * fetching it client-side, which is what it did before.
   */
  ssrBeneficiary: PublicBeneficiaryResponse | null;
  /*
   * From the signed `dlogos_user` cookie (readServerIdentity — pure JWT verify,
   * no network), not from a DB read. `useAuthState`'s `userSignedIn` is
   * hardcoded `false` through SSR and the entire first client render (it only
   * reads localStorage inside an effect), so a signed-in visitor's server HTML
   * and first paint rendered the SIGNED-OUT shape of every component that reads
   * it — most visibly the sticky vote panel, whose two OAuth chips unmount and
   * whose Vote button reflows to full width the moment the auth effect
   * resolves. These two seed the page's own `isSignedIn`/`isAdmin` instead of
   * waiting on that effect, the same `loaded ? client : ssrValue` pattern
   * TopNavbar/SignedOutLightTheme already use with `initialAuthSignal` from
   * _app. Deliberately scoped to this page rather than changing useAuthState's
   * default for the whole site — see docs/tech-debt.md.
   */
  ssrIsSignedIn: boolean;
  ssrIsAdmin: boolean;
  error: string | null;
};

interface RouteParams {
  slug: string;
  xHandle: string;
}

/**
 * Validates and extracts parameters from the route
 */
/**
 * The SSR first-page sizes, passed to the bundle RPCs as `p_limits` and echoed
 * back by them on `limits`. Sourced from NOMINATION_PAGE_LIMITS (the single
 * registry for every section's page size, including the device-varying
 * ones) rather than redeclared here — a seed that claims a different page
 * size than the one the rows were actually fetched with makes "show more"
 * resume at the wrong offset and silently skip rows.
 *
 * Entries that vary by device (catalysts, the activity feed) are NOT module
 * constants — they're resolved once per request inside getServerSideProps via
 * resolveDeviceLimit(..., ssrIsMobile) and threaded through props, so the SSR
 * seed and the client's own query key never disagree on which number was used.
 */
const TOPICS_LIMIT = NOMINATION_PAGE_LIMITS.topics;
// The Supporters section paginates every tab (All/Featured/Comments) at this
// size — see useNominationSignaturesInfinite and its RPC-side default.
const SIGNATURES_LIMIT = NOMINATION_PAGE_LIMITS.signatures;
const OTHER_NOMINEES_LIMIT = NOMINATION_PAGE_LIMITS.otherNominees;
/** How long after auth resolves the welcome gate waits for the viewer's own signature. */
const WELCOME_SETTLE_MS = 900;
/** How long a shared-link arrival waits for "Maya invited you" before opening without it. */
const WELCOME_INVITER_WAIT_MS = 1200;
const CROSS_PODCAST_VOTES_LIMIT = NOMINATION_PAGE_LIMITS.crossPodcastVotes;
/*
 * media/links/catalysts/updates had NO limit until 20260917090000 — the RPC
 * aggregated every row. It cost nothing while LazyMount kept these sections out
 * of the SSR HTML entirely; once they shipped, one nomination's 38 embeds meant
 * 30 react-tweet fetches, 2 Instagram iframes, 4 Facebook iframes and 2 Reddit
 * oEmbeds mounting in one pass. Six is a full first screen of the section, and
 * — since "Show more voices" was removed for a plain +6-per-click reveal —
 * also the increment every subsequent page asks for.
 */
const MEDIA_LIMIT = NOMINATION_PAGE_LIMITS.embeddedMedia;
const LINKS_LIMIT = NOMINATION_PAGE_LIMITS.deepDiveLinks;
const UPDATES_LIMIT = NOMINATION_PAGE_LIMITS.updates;
const FEATURED_VIDEOS_LIMIT = NOMINATION_PAGE_LIMITS.featuredVideos;
// Also what the vote card's supporters list merges in (see STICKY_SUPPORTERS_RAIL_LIMIT).
const BOOST_LIST_LIMIT = NOMINATION_PAGE_LIMITS.boostList;
// The supporters list's display cap. The underlying sources (signatures, boosts,
// the pledge board) keep their existing sizes; this only bounds what
// buildSupporterRows returns after merging/ranking them.
const STICKY_SUPPORTERS_RAIL_LIMIT = NOMINATION_PAGE_LIMITS.stickySupportersRail;

/** Shape of the get_nomination_page_boosting SSR seed (guestPageKeys.nominationBoosting). */
interface SsrBoostingSeed {
  boost_enabled: boolean;
  boost_count: number;
  total_amount_cents: number;
  boosts: BoostHistoryItem[];
  my_amount_cents: number;
  my_boost_count: number;
  my_last_paid_at: string | null;
}

function validateRouteParams(params: any): RouteParams | null {
  const { slug, xHandle } = params || {};

  if (!slug || !xHandle) {
    return null;
  }

  // Handle array params (shouldn't happen in this route structure)
  const slugStr = Array.isArray(slug) ? slug[0] : slug;
  const xHandleStr = Array.isArray(xHandle) ? xHandle[0] : xHandle;

  if (!slugStr || !xHandleStr) {
    return null;
  }

  return { slug: slugStr, xHandle: xHandleStr };
}


function getLatestTimestamp(values: Array<string | null | undefined>): string | undefined {
  const validDates = values
    .filter((value): value is string => Boolean(value))
    .map((value) => new Date(value))
    .filter((date) => !Number.isNaN(date.getTime()));

  if (validDates.length === 0) {
    return undefined;
  }

  return new Date(Math.max(...validDates.map((date) => date.getTime()))).toISOString();
}

/**
 * Resolve the og:image URL with ZERO database round trips.
 *
 * Every input this needs is already on the core bundle: `share_templates` is
 * every custom upload for this nomination (slot + carousel_position), and
 * `metadata.page_config` carries `share_overrides.seoDefaultVariant`. The old
 * path spent up to four sequential service-role queries rediscovering exactly
 * that — readShareOverrides, resolveSeoDefaultVariant, a custom_share_templates
 * slot lookup and a carousel-position-1 lookup — so those are gone rather than
 * merely parallelised.
 *
 * AN EXPLICIT `?t=` WINS OUTRIGHT. When the request names a variant, that is
 * what the sharer asked for; it is built directly and overrides whatever
 * default the page config holds, without consulting it at all. Only an
 * unrequested visit falls through to the configured default below.
 *
 * Ordering within each branch is priority, not preference: the first non-empty
 * candidate is taken (resolveFirstReachableImageUrl no longer probes the
 * network — see its module doc).
 */
function resolveGuestOgImage(args: {
  podcastSlug: string;
  nomineeSlug: string | null;
  nomineeImageUrl: string | null;
  shareTemplates: CustomShareTemplateRow[];
  nominationPageConfig: unknown;
  templateParam: string | null;
  boostParam: string | null;
  shareParam: string;
  fallbackUrl: string;
}): string {
  const {
    podcastSlug, nomineeSlug, nomineeImageUrl, shareTemplates,
    nominationPageConfig, templateParam, boostParam, shareParam, fallbackUrl,
  } = args;

  const bySlot = (code: string): string | null => {
    const slot = customSlotFromCode(code);
    return slot === null
      ? null
      : shareTemplates.find((t) => t.slot === slot)?.image_url ?? null;
  };
  const storageUrl = (variant: string): string | null =>
    nomineeSlug ? getGuestShareImageUrl(podcastSlug, nomineeSlug, variant) : null;

  const candidates: Array<string | null> = [];

  if (boostParam) {
    // A backer's personalised card (boost-/pledge-{refCode}). Per-link, so it
    // outranks everything including an admin default.
    candidates.push(storageUrl(boostParam));
  } else if (templateParam) {
    // Explicit variant request — build it, ignore the page config.
    candidates.push(
      isCustomSlotCode(shareParam) ? bySlot(shareParam) : storageUrl(shareParam),
    );
  } else {
    // No `?t=`: the page's own configured default, resolved from data already
    // in hand. A custom-slot default resolves against share_templates; a tone
    // code becomes the storage variant.
    const configured = overridesFromPageConfig(nominationPageConfig)
      ?.seoDefaultVariant?.trim() || null;

    if (configured && isCustomSlotCode(configured)) {
      candidates.push(bySlot(configured));
    } else if (configured && isShareParamCode(configured)) {
      candidates.push(storageUrl(configured));
    } else if (!configured) {
      // Legacy implicit rule, and ONLY when no default is set at all: whichever
      // upload the admin starred into carousel position 1. An admin who picked
      // a real tone/template variant must not fall through to this — that was
      // the bug where a chosen template was silently overridden by the starred
      // upload.
      candidates.push(
        shareTemplates.find((t) => t.hero_order === 1)?.image_url ?? null,
      );
    }
  }

  // Safety net: the configured default may not have been rendered into storage
  // yet, so still try plain "gd" before the avatar and the site logo.
  candidates.push(storageUrl("gd"));
  candidates.push(nomineeImageUrl ? getHighResTwitterAvatar(nomineeImageUrl) : null);

  for (const candidate of candidates) {
    if (candidate) return candidate;
  }
  return fallbackUrl;
}

/**
 * Nomination page SSR.
 *
 * FOUR slug-keyed bundle RPCs replace what used to be ~15 sequential database
 * round trips. See docs/architecture/nomination-page-ssr.md; the short version:
 *
 *   wave 1   get_nomination_page_core          (awaited alone)
 *   wave 2   get_nomination_page_sections      ┐
 *            get_nomination_page_discovery     │ all in parallel
 *            get_nomination_page_viewer        │
 *            assemblePodcastActivity           ┘
 *
 * Core is awaited on its own for three reasons, not just one: it is the
 * cheapest of the four (small indexed reads only), it carries the notFound /
 * hidden-page decisions so a 404 costs exactly one query, and it resolves the
 * podcast id and section gates that the activity assembler needs. Everything
 * that does not depend on those answers runs together in wave 2.
 *
 * SLUG IS THE IDENTITY. The [xHandle] route segment is read as a profiles.slug.
 * The one exception is a hyphen-free segment that matches an x_handle, which
 * 308s to that profile's slug URL (legacy handle links). Anything else that is
 * not a live profile slug is a 404.
 */
export const getServerSideProps: GetServerSideProps<GuestPageProps> = async ({ req, res, params, query }) => {
  const routeParams = validateRouteParams(params);
  if (!routeParams) return { notFound: true };

  // `xHandle` is the route's directory name, kept for the file path; the value
  // is a profiles.slug.
  const { slug, xHandle: nomineeSlug } = routeParams;

  // Legacy handle URLs (/guests/<x_handle>) 308 to the slug URL. Profile slugs
  // carry a hyphen and X handles cannot, so only a hyphen-free segment is tried
  // as a handle. No match falls through to the normal slug path (and its 404).
  if (!nomineeSlug.includes("-")) {
    try {
      const handle = formatTwitterHandle(nomineeSlug);
      const { data: byHandle } = handle
        ? await createBackendSupabaseClient().from("profiles").select("slug").eq("x_handle", handle).maybeSingle()
        : { data: null };
      if (byHandle?.slug && byHandle.slug !== nomineeSlug) {
        const search = new URLSearchParams();
        for (const [key, value] of Object.entries(query)) {
          if (key === "slug" || key === "xHandle" || value === undefined) continue;
          for (const v of Array.isArray(value) ? value : [value]) search.append(key, v);
        }
        const qs = search.toString();
        return {
          redirect: {
            destination: `/podcasts/${encodeURIComponent(slug)}/guests/${encodeURIComponent(byHandle.slug)}${qs ? `?${qs}` : ""}`,
            permanent: true,
          },
        };
      }
    } catch (error) {
      console.error("[getServerSideProps] handle-to-slug lookup failed:", { slug, nomineeSlug, error });
    }
  }

  // Edge caching is OFF deliberately while the uncached baseline is being
  // measured. It will come back as a considered decision rather than an
  // inherited one — see the architecture doc.
  res.setHeader("Cache-Control", "private, no-store");

  const identity = readServerIdentity(req);
  // An admin in "View as a fan" gets the fan's first paint: no admin furniture.
  // Access checks (the hidden-page gate) still read the real admin below.
  const ssrViewAsFan = viewAsFanFromCookies(req.cookies);
  // Port stripped, because `window.location.hostname` carries none and the two have to
  // resolve identically or the seed reintroduces the mismatch it exists to remove.
  const ssrHostname = hostnameFromHostHeader(req.headers.host);
  // Device classification, resolved ONCE here and threaded through props —
  // never re-derived client-side via matchMedia for anything that has to
  // agree with an SSR-fetched limit (the activity feed's query key), since a
  // client guess disagreeing with the server's would either refetch on mount
  // or serve the wrong page size. Sections whose client pagination is
  // independent of the SSR fetch size (catalysts) don't need this threaded
  // through at all — only the SSR p_limits call cares.
  const ssrIsMobile = isMobileUserAgent(req.headers["user-agent"]);
  const templateParam = typeof query.t === "string" ? query.t : null;
  const boostParam = isBackerShareParam(templateParam) ? templateParam : null;
  const shareParam = pickImageVariantForUA(req.headers["user-agent"], templateParam);

  // Per-RPC timings, attributed rather than guessed at from outside — see
  // lib/ssrTiming.ts. Read via a testnet `curl -D -` (Server-Timing header) or the
  // single structured log line emitted right before this function returns, on
  // EVERY exit path (not just success — a 404/hidden-page short-circuit is a
  // real, timeable outcome too; see the notFound call sites below). `elapsedMs`
  // wraps the whole function, so it's the number to trust for total wall time;
  // the rest of the object is the same per-RPC breakdown as the Server-Timing
  // header, for attributing that time to a specific RPC.
  const timings: SsrTimings = {};
  const gsspStart = performance.now();
  const logGsspEnd = (reason: string) => {
    const elapsedMs = Math.round(performance.now() - gsspStart);
    console.log("[nomination-ssr]", JSON.stringify({ slug, nomineeSlug, reason, elapsedMs, ...timings }));
  };

  try {
    const supabase = createBackendSupabaseClient();

    // ── The two pledge reads, built before the wave so they can fire in it ────
    //
    // Neither depends on `core`, and neither depends on EACH OTHER: both are
    // slug-addressed, self-gating, SECURITY DEFINER front doors, the same
    // pattern in both cases, called through the plain anon `supabase` client —
    // the DEFINER body is what reaches the service-role-only tables underneath
    // (nomination_pledges-adjacent for pledging, nomination_beneficiaries /
    // verified_organizations / app_configs for beneficiary), not the caller's
    // own role. Neither needs a service-role client on the JS side anymore.
    //
    // get_nomination_page_pledging is a self-gating front door onto the
    // existing, UNMODIFIED get_nomination_pledge_leaderboard -- it resolves
    // podcast_id/nominee_id and checks pledge_enabled itself, exactly like
    // sections/discovery/core each independently re-read page_config to
    // self-gate rather than being told by a sibling. That existing leaderboard
    // function stays untouched: it is payment-critical (founder detection,
    // per-backer aggregation, a proven subset invariant) and this environment
    // has no way to execute a change to it against real Postgres to verify
    // one. See supabase/migrations/20260917110000_get_nomination_page_pledging.sql
    // and docs/tech-debt.md (2026-09-17) for the full reasoning.
    //
    // get_nomination_page_beneficiary (20260917120000) replaces what used to be
    // resolveBeneficiaryBySlug's THREE sequential PostgREST hops — (podcasts ∥
    // profiles) → nomination_beneficiaries → verified_organizations — with one
    // round trip. Unlike pledging, there was no existing SQL function to
    // delegate to (resolveBeneficiary's multi-tier resolution — nomination
    // assignment → podcast default → verified global default, S21 eligibility —
    // lived only in TypeScript), so this migration reimplements that chain
    // directly in plpgsql rather than delegating. resolveBeneficiary() itself
    // (lib/pledging/beneficiary.ts) is UNCHANGED and still used, unmodified, by
    // the id-addressed `/beneficiary` route — this RPC is a second, independent
    // implementation of the same business rules for the slug-addressed SSR
    // path, not a replacement for the TS one. See docs/tech-debt.md (2026-09-17)
    // for that duplication trade-off.
    const pledgingPromise = timed(
      "pledging",
      supabase.rpc("get_nomination_page_pledging", {
        p_podcast_slug: slug,
        p_nominee_slug: nomineeSlug,
        p_limit: FULL_BOARD_LIMIT,
      }),
      timings,
    );

    // get_nomination_page_boosting: same self-gating shape as pledging above
    // (checks podcasts.page_config->>'boost_enabled' itself, never queries
    // nomination_boosts when it's off). Powers the always-visible sticky
    // supporters rail and the Boosting tab's list. Deliberately NOT passing
    // p_viewer_profile_id / seeding "my own boost" here — this page never
    // displays the viewer's own boost during SSR (the boosted-share-card
    // default already falls back to readLocalBoostCents client-side), so
    // there's nothing to justify the extra per-viewer query. StepRally.tsx /
    // NominateFlow.tsx still get that via the live /boost-summary route.
    const boostingPromise = timed(
      "boosting",
      supabase.rpc("get_nomination_page_boosting", {
        p_podcast_slug: slug,
        p_nominee_slug: nomineeSlug,
        p_limit: BOOST_LIST_LIMIT,
      }),
      timings,
    );

    const beneficiaryPromise = timed(
      "beneficiary",
      // Refusal is the CONFIGURED state here, not a failure: this throws
      // `pledge_no_beneficiary` for a disabled podcast or a nomination nobody
      // has assigned one to. Either way the seed is absent and the card asks
      // for itself, which is the old behaviour.
      resolveBeneficiaryBySlug(supabase, slug, nomineeSlug).then(
        toPublicBeneficiaryList,
        (beneficiaryError) => {
          // `pledge_no_beneficiary` is expected (disabled, or nobody assigned
          // one) and not worth logging; anything else is a real failure the
          // seed silently swallowing was hiding.
          if (beneficiaryError?.code !== "pledge_no_beneficiary") {
            console.error("[getServerSideProps] beneficiary resolve failed:", {
              slug,
              nomineeSlug,
              beneficiaryError,
            });
          }
          return null;
        },
      ),
      timings,
    );

    // ── One wave. Everything fires together; nothing waits on core. ───────────
    //
    // core is IN this array, not awaited alone first — the remaining reason it
    // used to be is the 404/hidden-page decision, which now happens AFTER the
    // wave instead of gating it. Trade-off, accepted deliberately: a 404 or a
    // hidden page now costs the whole wave's worth of queries (~7) instead of
    // one. See docs/architecture/nomination-page-ssr.md.
    //
    // activity fires unconditionally now (slug-addressed, no dependency on
    // podcast.id/resolvedNominee.id from core), matching how sections/
    // discovery/media/catalysts/updates already work on this page: always
    // fetched, the CLIENT independently re-checks page_config before
    // rendering the chiron (see `showActivityChiron` below in the component),
    // so an admin-disabled activity feed still costs one query but never
    // renders — the same accepted trade-off every other section already makes.
    const [
      coreResult,
      sectionsResult,
      discoveryResult,
      viewerResult,
      activityResult,
      pledgingResult,
      beneficiaryResult,
      boostingResult,
    ] = await Promise.allSettled([
        timed(
          "core",
          supabase.rpc("get_nomination_page_core", {
            p_podcast_slug: slug,
            p_nominee_slug: nomineeSlug,
            p_section_defaults: SECTION_VISIBILITY_DEFAULTS,
          }),
          timings,
        ),
        timed(
          "sections",
          supabase.rpc("get_nomination_page_sections", {
            p_podcast_slug: slug,
            p_nominee_slug: nomineeSlug,
            p_section_defaults: SECTION_VISIBILITY_DEFAULTS,
            p_limits: {
              topics: TOPICS_LIMIT,
              signatures: SIGNATURES_LIMIT,
              featured_signatures: SIGNATURES_LIMIT,
              media: MEDIA_LIMIT,
              links: LINKS_LIMIT,
              catalysts: resolveDeviceLimit(NOMINATION_PAGE_LIMITS.catalysts, ssrIsMobile),
              updates: UPDATES_LIMIT,
              videos: FEATURED_VIDEOS_LIMIT,
            },
          }),
          timings,
        ),
        timed(
          "discovery",
          supabase.rpc("get_nomination_page_discovery", {
            p_podcast_slug: slug,
            p_nominee_slug: nomineeSlug,
            p_limits: {
              other_nominees: OTHER_NOMINEES_LIMIT,
              cross_podcast: CROSS_PODCAST_VOTES_LIMIT,
            },
          }),
          timings,
        ),
        identity
          ? timed(
              "viewer",
              supabase.rpc("get_nomination_page_viewer", {
                p_podcast_slug: slug,
                p_nominee_slug: nomineeSlug,
                // Server-verified identity from the signed cookie — never client
                // input. The RPC is SECURITY DEFINER and returns whatever it is given.
                p_profile_id: identity.profile_id,
                p_email: identity.email.toLowerCase(),
              }),
              timings,
            )
          : Promise.resolve({ data: null, error: null }),
        timed(
          "activity",
          assemblePodcastActivity(supabase, {
            podcastSlug: slug,
            nomineeSlug,
            limit: resolveDeviceLimit(NOMINATION_PAGE_LIMITS.activityFeed, ssrIsMobile),
          }).catch((activityError) => {
            console.error("[getServerSideProps] activity feed failed:", {
              slug,
              nomineeSlug,
              activityError,
            });
            return [] as PodcastActivityRow[];
          }),
          timings,
        ),
        pledgingPromise,
        beneficiaryPromise,
        boostingPromise,
      ]);

    const rpcData = (label: string, r: PromiseSettledResult<any>): any => {
      if (r.status === "rejected") {
        console.error("[getServerSideProps] RPC rejected:", { slug, nomineeSlug, label, reason: r.reason });
        return null;
      }
      if (r.value?.error) {
        console.error("[getServerSideProps] RPC returned error:", {
          slug,
          nomineeSlug,
          label,
          error: r.value.error,
        });
        return null;
      }
      return r.value?.data ?? null;
    };

    // ── Post-wave: the 404/hidden-page decision, now that core has resolved ───
    const core = rpcData("core", coreResult);
    // NULL = unknown podcast slug, unknown nominee slug, or the RPC errored
    // (already logged by rpcData above). A nominee with no signatures yields a
    // null `nomination`, which is the same 404 the old "RPC returned no rows"
    // branch produced.
    if (!core?.podcast || !core?.nominee || !core?.nomination) {
      logGsspEnd("notFound:core");
      return { notFound: true };
    }

    const podcast: Podcast = {
      ...core.podcast,
      image_url: getProxiedImageUrl(core.podcast.image_url),
    };
    const nomination: PodcastNomination = core.nomination;
    // core only emits `nomination` when the nominee profile resolved, so this is
    // always present in practice; the guard keeps the 404 path honest rather
    // than asserting it away.
    if (!nomination.nominee) {
      console.error("[getServerSideProps] Nominee data missing:", { slug, nomineeSlug });
      logGsspEnd("notFound:nomineeMissing");
      return { notFound: true };
    }
    const nominee: UserIdentity = nomination.nominee;
    const metadataRow = core.metadata ?? null;
    const pageConfig: NominationPageConfig | null =
      (metadataRow?.page_config as NominationPageConfig | null) ?? null;

    const resolvedNominee: ResolvedNominee = {
      id: core.nominee.id ?? null,
      slug: core.nominee.slug ?? null,
      x_handle: core.nominee.x_handle ?? null,
    };
    const nomineeCacheKey = nomineeKey(resolvedNominee);
    const signatureCount = Number(core.signature_count) || 0;

    // Hidden-page gate: non-admins get a real 404, admins pass through to a
    // client-rendered banner. This is the one check that STILL has to wait for
    // core specifically — it needs page_config, which only core carries — but
    // it no longer saves the rest of the wave from firing (see the note above
    // the wave itself).
    const ssrIsAdmin = !!(identity?.email && isDLogosEmail(identity.email));
    if (shouldHidePage(pageConfig, ssrIsAdmin)) {
      console.warn(
        "[nomination] hidden-page 404",
        JSON.stringify({
          podcast_id: podcast.id,
          nominee_slug: nomineeSlug,
          hasIdentity: !!identity,
          identityEmail: identity?.email ?? null,
          ssrIsAdmin,
        }),
      );
      logGsspEnd("notFound:hiddenPage");
      return { notFound: true };
    }

    // `core.pledge_enabled` gates only the STATS seed below (it already comes
    // off the core bundle for the bot-only SEO sentence); it is NOT what
    // decided whether pledgingPromise/beneficiaryPromise fired above — those
    // self-gate on the identical podcasts.page_config->>'pledge_enabled' read,
    // independently, the same duplicated-gating trade-off every sibling bundle
    // already makes to stay parallel-fireable.
    const pledgeEnabledForShow = Boolean(core.pledge_enabled);

    const sectionData = rpcData("sections", sectionsResult) ?? {};
    const discovery = rpcData("discovery", discoveryResult) ?? {};
    const viewer = rpcData("viewer", viewerResult) ?? null;
    const ssrActivities =
      activityResult.status === "fulfilled" && Array.isArray(activityResult.value)
        ? (activityResult.value as PodcastActivityRow[])
        : [];

    const initialTopics: Topic[] = sectionData.topics ?? [];
    const initialQuestions: Topic[] = sectionData.questions ?? [];
    const initialTopicsCount = Number(sectionData.total_topics) || initialTopics.length;
    const initialQuestionsCount = Number(sectionData.total_questions) || initialQuestions.length;

    const ssrInitialCustomShareTemplates: CustomShareTemplateRow[] =
      (core.share_templates as CustomShareTemplateRow[]) ?? [];

    // ── SEO ──────────────────────────────────────────────────────────────────
    const baseUrl =
      process.env.NEXT_PUBLIC_SITE_URL ||
      process.env.NEXT_PUBLIC_BASE_URL ||
      "https://dlogos.xyz";

    const displayName = generateDisplayName(nominee);
    // Guest URLs are canonical on profiles.slug, and a page only renders when
    // that slug resolved — so there is no handle-form fallback to build here.
    const canonicalUrl = `${baseUrl}/podcasts/${podcast.slug}/guests/${resolvedNominee.slug}`;

    const imageUrl = resolveGuestOgImage({
      podcastSlug: podcast.slug,
      nomineeSlug: resolvedNominee.slug,
      nomineeImageUrl: nominee.image_url ?? null,
      shareTemplates: ssrInitialCustomShareTemplates,
      nominationPageConfig: metadataRow?.page_config ?? null,
      templateParam,
      boostParam,
      shareParam,
      fallbackUrl: `${baseUrl}/logo_meta.jpg`,
    });

    // Bot-only pledge summary, folded into the meta/OG description. Comes off
    // the core bundle; the interactive pledging UI stays client-side and gated
    // on usePledgingUiEnabled regardless of this.
    const pledgeSeoSentence = core.pledge_enabled
      ? buildPledgeSeoSentence(core.pledge_stats as PledgeStats | undefined)
      : "";

    const customTitle = metadataRow?.custom_title?.trim() || null;
    const pageTitle = customTitle
      ? `${customTitle} | dLogos`
      : `Get ${displayName} on ${podcast.name} | dLogos`;

    const pageDescription = `Vote to get ${displayName} on ${podcast.name}! Join ${signatureCount.toLocaleString()} supporters who want to see this dialogue happen.${pledgeSeoSentence} ${podcast.description ? podcast.description.replace(/<[^>]*>/g, "").substring(0, 100) + "..." : ""}`;
    const keywords = `${displayName}, ${podcast.name}, ${podcast.name} podcast, ${displayName} ${podcast.name}, vote ${displayName}, nominate ${displayName}, ${podcast.name} guests, ${podcast.name} nominations, ${podcast.name} voting, podcast guest voting, ${resolvedNominee.x_handle ?? ""}`;
    const enhancedKeywords = [
      keywords,
      initialTopics.map((t) => t.title).join(", "),
      initialQuestions.map((q) => q.title).join(", "),
    ].filter(Boolean).join(", ");

    const modifiedTime = getLatestTimestamp([
      podcast.updated_at,
      nomination.first_vote_at,
      ...initialTopics.map((t) => t.updated_at),
      ...initialQuestions.map((q) => q.updated_at),
    ]);

    const seoProps: BotSEOProps = {
      podcast: sanitizeForSerialization(podcast),
      nominee: sanitizeForSerialization(nominee),
      fallbackSignaturesCount: signatureCount,
      seo: {
        title: pageTitle,
        description: pageDescription,
        canonicalUrl,
        imageUrl,
        keywords: enhancedKeywords,
        modifiedTime,
      },
      initialTopics: sanitizeForSerialization(initialTopics),
      initialQuestions: sanitizeForSerialization(initialQuestions),
      initialTopicsCount,
      initialQuestionsCount,
    };

    // ── Tanstack seeds ───────────────────────────────────────────────────────
    // No staleTime here: dehydrate() serializes query STATE, not options, so a
    // value set on this client would be dead code. What decides refetching is
    // each hook's own staleTime measured against the SSR dataUpdatedAt.
    const queryClient = new QueryClient();

    queryClient.setQueryData(guestPageKeys.podcast(slug), sanitizeForSerialization(podcast));
    queryClient.setQueryData(
      guestPageKeys.nomination(slug, nomineeCacheKey),
      sanitizeForSerialization(nomination),
    );
    queryClient.setQueryData(
      guestPageKeys.signatureCount(podcast.id, nomineeCacheKey),
      signatureCount,
    );
    queryClient.setQueryData(
      guestPageKeys.nominationMetadata(podcast.id, nomineeCacheKey),
      sanitizeForSerialization(metadataRow),
    );
    queryClient.setQueryData(
      guestPageKeys.topTopics(podcast.id, nomineeCacheKey),
      sanitizeForSerialization(initialTopics),
    );
    queryClient.setQueryData(
      guestPageKeys.topQuestions(podcast.id, nomineeCacheKey),
      sanitizeForSerialization(initialQuestions),
    );
    queryClient.setQueryData(
      guestPageKeys.nominationMedia(podcast.id, nomineeCacheKey),
      sanitizeForSerialization(sectionData.media ?? []),
    );
    queryClient.setQueryData(
      guestPageKeys.nominationMediaTotal(podcast.id, nomineeCacheKey),
      Number(sectionData.total_media) || 0,
    );
    queryClient.setQueryData(
      guestPageKeys.nominationLinks(podcast.id, nomineeCacheKey),
      sanitizeForSerialization(sectionData.links ?? []),
    );
    queryClient.setQueryData(
      guestPageKeys.nominationSponsors(podcast.id, nomineeCacheKey),
      sanitizeForSerialization(sortSponsorsByTier((core.sponsors as NominationSponsor[]) ?? [])),
    );
    queryClient.setQueryData(
      guestPageKeys.sharesCount(podcast.id, nomineeCacheKey),
      Number(core.shares_count) || 0,
    );
    queryClient.setQueryData(
      guestPageKeys.pageViewsCount(podcast.id, nomineeCacheKey),
      Number(core.page_views_count) || 0,
    );
    queryClient.setQueryData(
      guestPageKeys.customShareTemplates(podcast.id, nomineeCacheKey),
      sanitizeForSerialization(ssrInitialCustomShareTemplates),
    );
    queryClient.setQueryData(
      guestPageKeys.otherNominees(podcast.id, nomineeCacheKey),
      sanitizeForSerialization(discovery.other_nominees ?? []),
    );
    queryClient.setQueryData(
      guestPageKeys.crossPodcastVotes(nomineeCacheKey),
      sanitizeForSerialization(discovery.cross_podcast_votes ?? []),
    );

    const userSignatureRow = viewer?.signature ?? null;
    if (identity) {
      queryClient.setQueryData(
        guestPageKeys.userSignature(podcast.id, nomineeCacheKey, identity.profile_id),
        sanitizeForSerialization(userSignatureRow),
      );
      if (viewer?.signer_stats && viewer?.invite_code) {
        queryClient.setQueryData(
          guestPageKeys.signerStats(podcast.id, nomineeCacheKey, viewer.invite_code),
          sanitizeForSerialization(viewer.signer_stats),
        );
      }
    }

    /*
     * THE PLEDGES SECTION'S TWO READS, seeded onto the keys it mounts with.
     *
     * Without these the section rendered `$0`, "no backers yet" and an empty fan stack
     * into the SSR HTML and then corrected itself — which is worse than rendering
     * nothing, because a crawler keeps the first answer. Both are public aggregates
     * (the board is projected by the RPC and already excludes anyone who chose privacy),
     * so neither is viewer-scoped and neither leaks into a shared cache entry.
     *
     * The stats come off the core bundle, which computes them for the SEO sentence
     * regardless. The board is the wave-2 sibling above.
     */
    const pledgeStatsRow = pledgeEnabledForShow
      ? (core.pledge_stats as Partial<Record<keyof PledgeStats, number | string>> | null)
      : null;
    if (pledgeStatsRow && resolvedNominee.id) {
      // Coerced field by field, the same way `/pledge-stats` coerces them. These are
      // bigints, and the seed has to be interchangeable with what the client fetch would
      // have produced -- a string total reaches `formatCents` and prints nonsense.
      const pledgeStats: PledgeStats = {
        total_amount_cents: Number(pledgeStatsRow.total_amount_cents ?? 0),
        pledge_count: Number(pledgeStatsRow.pledge_count ?? 0),
        unique_backers: Number(pledgeStatsRow.unique_backers ?? 0),
        private_backer_count: Number(pledgeStatsRow.private_backer_count ?? 0),
      };
      queryClient.setQueryData(
        nominationPledgeKeys.stats(podcast.id, resolvedNominee.id),
        pledgeStats,
      );
    }

    // .board, not the RPC's whole payload — get_nomination_page_pledging wraps
    // get_nomination_pledge_leaderboard's rows inside {pledge_enabled,
    // podcast_id, nominee_profile_id, board}, unlike the old direct call whose
    // `.data` WAS the row array.
    const pledgingData = rpcData("pledging", pledgingResult);
    const pledgeBoardRows = pledgingData?.board ?? null;
    if (pledgeBoardRows && resolvedNominee.id) {
      queryClient.setQueryData(
        nominationPledgeKeys.leaderboard(podcast.id, resolvedNominee.id, FULL_BOARD_LIMIT),
        sanitizeForSerialization(
          toPledgeLeaderboard(pledgeBoardRows as PledgeLeaderboardRow[]),
        ),
      );
    }

    const ssrBeneficiary =
      beneficiaryResult.status === "fulfilled" ? beneficiaryResult.value : null;

    // Boosting tab + boost summary, one seed off get_nomination_page_boosting —
    // replaces the old client-side /boost-summary + /boost-history round
    // trips. Seeded even when boosting is off (the RPC's own self-gated,
    // all-zero shape), so the client hook never has to guess at an absent key.
    const boostingData = rpcData("boosting", boostingResult) ?? {
      boost_enabled: false,
      boost_count: 0,
      total_amount_cents: 0,
      boosts: [],
      my_amount_cents: 0,
      my_boost_count: 0,
      my_last_paid_at: null,
    };
    queryClient.setQueryData(
      guestPageKeys.nominationBoosting(podcast.id, nomineeCacheKey),
      sanitizeForSerialization(boostingData),
    );

    // Seed the Supporters section's "All" and "Featured" lists straight onto
    // the exact Tanstack Query cache entries useNominationSignaturesInfinite
    // reads (guestPageKeys.nominationSignatures), shaped as page 1 of an
    // InfiniteData — see pages/podcasts/[slug]/index.tsx's `infinitePageOf`
    // note for why the plain {data, pagination} shape does not work here.
    // "Featured" is the fix for the actual bug: it used to have NO SSR seed at
    // all (a client-only companion fetch), so a nomination whose featured
    // signatures fell outside the recency-ordered main page had nothing to
    // render until that fetch resolved. is_public redaction already happened
    // in the RPC's projection, so there is nothing to sanitize here beyond
    // shaping the pagination wrapper.
    const signaturesLimit = Number(sectionData.limits?.signatures) || SIGNATURES_LIMIT;
    const featuredSignaturesLimit =
      Number(sectionData.limits?.featured_signatures) || SIGNATURES_LIMIT;

    const infiniteSignaturesPageOf = (rows: any[], limit: number, total: number) => ({
      pages: [
        {
          signatures: rows,
          pagination: {
            page: 1,
            limit,
            total,
            totalPages: Math.max(1, Math.ceil(total / limit)),
            hasMore: total > rows.length,
          },
        },
      ],
      pageParams: [1],
    });

    // Same identity formula the client computes as `formattedXHandle`
    // (canonicalHandle || nomineeCacheKey || null) — the seed key and the
    // read key must be byte-identical or hydration silently misses.
    const ssrNomineeXHandle = resolvedNominee.x_handle || nomineeCacheKey || null;
    if (ssrNomineeXHandle) {
      const signatureRows: any[] = sectionData.signatures ?? [];
      const signaturesTotal = Number(sectionData.total_signatures) || signatureRows.length;
      const featuredSignatureRows: any[] = sectionData.featured_signatures ?? [];
      const featuredSignaturesTotal =
        Number(sectionData.total_featured_signatures) || featuredSignatureRows.length;

      queryClient.setQueryData(
        guestPageKeys.nominationSignatures(podcast.id, ssrNomineeXHandle, "all"),
        sanitizeForSerialization(
          infiniteSignaturesPageOf(signatureRows, signaturesLimit, signaturesTotal),
        ),
      );
      queryClient.setQueryData(
        guestPageKeys.nominationSignatures(podcast.id, ssrNomineeXHandle, "featured"),
        sanitizeForSerialization(
          infiniteSignaturesPageOf(
            featuredSignatureRows,
            featuredSignaturesLimit,
            featuredSignaturesTotal,
          ),
        ),
      );
    }

    res.setHeader(
      "Server-Timing",
      serverTimingHeader({ ...timings, total: Math.round(performance.now() - gsspStart) }),
    );
    logGsspEnd("success");

    return {
      props: {
        seoProps,
        dehydratedState: dehydrate(queryClient),
        ssrSharesCount: Number(core.shares_count) || 0,
        ssrPageViewsCount: Number(core.page_views_count) || 0,
        ssrActivities: sanitizeForSerialization(ssrActivities),
        ssrUserSignature: sanitizeForSerialization(userSignatureRow),
        ssrUserProfile: sanitizeForSerialization(viewer?.profile ?? null),
        ssrInitialHostProfiles: (core.host_profiles as GuestPageProps["ssrInitialHostProfiles"]) ?? [null, null],
        ssrCatalysts: sanitizeForSerialization(sectionData.catalysts ?? []),
        ssrUpdates: sanitizeForSerialization(sectionData.updates ?? []),
        ssrVideos: sanitizeForSerialization(sectionData.videos ?? []),
        ssrIsMobile,
        resolvedNominee,
        ssrHostname,
        ssrBeneficiary: sanitizeForSerialization(ssrBeneficiary),
        ssrIsSignedIn: !!identity,
        ssrIsAdmin: ssrIsAdmin && !ssrViewAsFan,
        error: null,
      },
    };
  } catch (error) {
    console.error("[getServerSideProps] Unexpected error:", { slug, nomineeSlug, error });
    logGsspEnd("error");
    return {
      props: {
        seoProps: {
          podcast: null,
          nominee: null,
          fallbackSignaturesCount: 0,
          initialTopicsCount: 0,
          initialQuestionsCount: 0,
        },
        dehydratedState: dehydrate(new QueryClient()),
        ssrSharesCount: 0,
        ssrPageViewsCount: 0,
        ssrActivities: [],
        ssrUserSignature: null,
        ssrUserProfile: null,
        ssrInitialHostProfiles: [null, null],
        ssrCatalysts: [],
        ssrUpdates: [],
        ssrVideos: [],
        ssrIsMobile,
        resolvedNominee: { id: null, slug: null, x_handle: null },
        // The hostname is request scope, not page data — it survives a failed load, and
        // the error state renders inside the same providers.
        ssrHostname: hostnameFromHostHeader(req.headers.host),
        ssrBeneficiary: null,
        // Identity is request scope too (a pure cookie verify, computed before the
        // try block) — it survives a failed load the same way ssrHostname does.
        ssrIsSignedIn: !!identity,
        ssrIsAdmin: !!(identity?.email && isDLogosEmail(identity.email)) && !ssrViewAsFan,
        error: error instanceof Error ? error.message : "Failed to load page data",
      },
    };
  }
};

/**
 * Error state component for when guest data cannot be loaded
 */
function GuestErrorState({
  error,
  podcast,
}: {
  error: string;
  podcast: PodcastBase | null;
}) {
  return (
    <div className="container mx-auto px-4 py-8">
      <div className="text-center py-16 max-w-md mx-auto">
        <Text variant="h3" className="mb-4 text-foreground">
          Guest Not Found
        </Text>
        <Text variant="bodyM" className="text-muted-foreground mb-6 leading-relaxed">{error}</Text>

        {podcast ? (
          <Link href={generatePodcastUrl(podcast.slug) || ""}>
            <OldButton variant="outline" className="gap-2">
              <ArrowLeft className="h-4 w-4" />
              Back to {podcast.name}
            </OldButton>
          </Link>
        ) : (
          <Link href="/podcasts">
            <OldButton variant="outline" className="gap-2">
              <ArrowLeft className="h-4 w-4" />
              Browse Podcasts
            </OldButton>
          </Link>
        )}
      </div>
    </div>
  );
}

/**
 * Transform real data to prototype's NominationData format
 */
function transformToNominationData(
  podcast: Podcast,
  nominee: UserIdentity,
  votesCount: number,
  whyThisMatters?: string | null,
  nominationTags?: string[] | null,
): NominationData {
  const displayName = generateDisplayName(nominee);
  
  // Use admin-curated "why this matters" if available, otherwise use default
  const defaultWhyNominated = `${displayName}'s perspective would make for a profound long-form conversation on ${podcast.name}. Their thoughtful approach to complex issues aligns perfectly with the podcast's deep-dive format.`;
  const whyNominated = whyThisMatters || defaultWhyNominated;
  
  // Use getProxiedImageUrl to validate and handle image URLs properly
  const validNomineeImage = getProxiedImageUrl(nominee.image_url, {
    fallback: "/images/fallback.png",
    useProxy: false // Don't proxy since these might be local or already proxied
  });
  
  const validPodcastImage = getProxiedImageUrl(podcast.image_url, { 
    fallback: "/podcasts/placeholder.webp",
    useProxy: false // Don't proxy since these might be local or already proxied
  });
  
  return {
    id: `nom-${podcast.id}-${nominee.x_handle}`,
    speaker: {
      name: displayName,
      handle: nominee.x_handle || "",
      slug: nominee.slug ?? null,
      image: validNomineeImage,
      bio: nominee.bio || "",
      followers: 0, // Not available from API
    },
    speakers: [
      {
        name: displayName,
        handle: nominee.x_handle || "",
        slug: nominee.slug ?? null,
        image: validNomineeImage,
        bio: nominee.bio || "",
        followers: 0,
      },
    ],
    podcast: {
      name: podcast.name || "",
      slug: podcast.slug || "",
      image: validPodcastImage,
      host: podcast.host || "",
      description: stripHtml(podcast.description) || "",
    },
    stats: {
      votes: votesCount,
      verifiedVotes: 0, // Not tracked - removed mock estimate
      pledgeTotal: 0, // Not used
      pageViews: 0, // Not tracked - removed mock estimate
      shares: 0, // Not tracked - removed mock estimate
      impressions: 0, // Not tracked - removed mock estimate
      weeklyGain: 0, // Not tracked - removed mock estimate
    },
    nominatedBy: {
      name: "Community",
      handle: "@dlogosxyz",
      image: "/images/logo.png",
    },
    whyNominated,
    createdAt: new Date().toISOString().split("T")[0],
    // Derived on read (never stored): the podcast's and the guest's own categories
    // intersected, unioned when they share none, then capped — plus this
    // nomination's own tags, which may narrow OR widen the categories.
    taxonomy: resolveDisplayTaxonomy(
      resolveNominationCategories(podcast.categories ?? [], nominee.categories ?? []),
      nominationTags ?? [],
    ),
  };
}

// ── Exported default: every UA renders the same page. ──
// The bot fork (GuestBotPage) was removed in task 2.5.2 to fix the
// "Crawled — currently not indexed" status caused by serving Googlebot a
// near-empty body. Per-platform OG images are still selected at SSR time via
// pickImageVariantForUA in getServerSideProps.
export default function GuestPage(props: GuestPageProps) {
  return <GuestUserPage {...props} />;
}

function GuestUserPage({
  seoProps,
  ssrSharesCount,
  ssrPageViewsCount,
  ssrActivities,
  ssrUserSignature,
  ssrUserProfile,
  ssrInitialHostProfiles,
  ssrCatalysts,
  ssrUpdates,
  ssrVideos,
  ssrIsMobile,
  resolvedNominee,
  ssrBeneficiary,
  ssrIsSignedIn,
  ssrIsAdmin,
  error,
}: GuestPageProps) {
  const {
    podcast: ssrPodcast,
    nominee: ssrNominee,
    fallbackSignaturesCount: ssrSignatureCount,
    seo,
    initialTopics: ssrTopics = [],
    initialQuestions: ssrQuestions = [],
    initialTopicsCount: ssrTopicsCount = 0,
    initialQuestionsCount: ssrQuestionsCount = 0,
  } = seoProps;

  const router = useRouter();
  const { slug, ref: referrerCode, from: fromParam } = router.query;
  const slugStr = typeof slug === "string" ? slug : "";
  // Slug-first cache identifier; equals the bare handle only on the legacy
  // handle-without-profile path. X-display spots use canonicalHandle and must
  // tolerate "" (X-less nominees).
  // The gSSP error path ships a sentinel { id:null, slug:null, x_handle:"" };
  // nomineeKey() throws on it, and the error UI below must still render.
  const nomineeCacheKey = error ? "" : nomineeKey(resolvedNominee);
  const canonicalHandle = resolvedNominee.x_handle ?? "";
  // Extract referrer code as string (for tracking who referred this visitor)
  const referrerCodeStr = typeof referrerCode === "string" ? referrerCode : undefined;
  const [isClientReady, setIsClientReady] = useState(false);

  // Bridge modal (shown when arriving from nomination flow)
  const [showBridgeModal, setShowBridgeModal] = useState(false);

  useEffect(() => {
    if (fromParam === "nominate") {
      setShowBridgeModal(true);
      const { from, ...rest } = router.query;
      router.replace({ pathname: router.pathname, query: rest }, undefined, { shallow: true });
    }
  }, [fromParam]);

  // P5-R9: the `?pledge=success|cancelled` handler that used to sit here is DELETED.
  //
  // It was pre-D1 Stripe CHECKOUT-REDIRECT residue. Nothing in the repo produces those
  // params (a repo-wide search finds one row in the sitemap doc and nothing else), the
  // SetupIntent flow does not redirect at all, and the `dlogos-pledge-completed`
  // sessionStorage key it wrote had zero readers. Its success toast also carried a real em
  // dash in shipped fan-facing copy, which d7 bans.
  //
  // Left in place, the next reader would reasonably conclude the pledge takeover returns via
  // a redirect and build against a path that cannot fire.

  // The `?boost=success|cancelled` return handler that used to sit here is DELETED
  // (t123). Boost no longer redirects: it runs as the nominate takeover's boost entry
  // with Stripe's EMBEDDED Checkout, so completion, the celebration and the share
  // step all happen in the modal. Nothing produces those params any more.

  // Track client-side navigation skeleton (starts false to match server)
  const [showInitialSkeleton, setShowInitialSkeleton] = useState(false);

  // Track when client-side hydration is complete
  useEffect(() => {
    setIsClientReady(true);
  }, []);

  // ── Tanstack Query: access SSR-hydrated data from cache ──
  // HydrationBoundary in _app.tsx populates these immediately — no loading flash.
  // enabled: false prevents any client-side re-fetch; data lives in the SSR cache.
  const { data: podcast = ssrPodcast } = useQuery<Podcast | null>({
    queryKey: guestPageKeys.podcast(slugStr),
    queryFn: () => Promise.resolve(null),
    enabled: false,
  });

  const { data: nomination } = useQuery<PodcastNomination | null>({
    queryKey: guestPageKeys.nomination(
      slugStr,
      nomineeCacheKey
    ),
    queryFn: () => Promise.resolve(null),
    enabled: false,
  });

  const { data: fallbackSignaturesCount = ssrSignatureCount } = useQuery<number>({
    queryKey: guestPageKeys.signatureCount(
      podcast?.id ?? "",
      nomineeCacheKey
    ),
    queryFn: () => Promise.resolve(0),
    enabled: false,
  });

  const { data: initialTopics = ssrTopics } = useQuery<Topic[]>({
    queryKey: guestPageKeys.topTopics(
      podcast?.id ?? "",
      nomineeCacheKey
    ),
    queryFn: () => Promise.resolve([] as Topic[]),
    enabled: false,
  });

  const { data: initialQuestions = ssrQuestions } = useQuery<Topic[]>({
    queryKey: guestPageKeys.topQuestions(
      podcast?.id ?? "",
      nomineeCacheKey
    ),
    queryFn: () => Promise.resolve([] as Topic[]),
    enabled: false,
  });

  const { data: nominationMetadata } = useQuery<{
    why_this_matters?: string | null;
    hook?: string | null;
    custom_title?: string | null;
    sources?: Array<{ title: string; url: string; source?: string }> | null;
    page_config?: NominationPageConfig | null;
    /** Nomination-level freeform tags. This shape is a local whitelist, so a column
     *  missing here is dropped even though the SSR query and the metadata route both
     *  return it — the hero's taxonomy row reads it. */
    tags?: string[] | null;
  } | null>({
    queryKey: guestPageKeys.nominationMetadata(
      podcast?.id ?? "",
      nomineeCacheKey
    ),
    queryFn: () => Promise.resolve(null),
    enabled: false,
  });

  const { data: initialNominationMedia = [] } = useQuery<PodcastEmbeddedMedia[]>({
    queryKey: guestPageKeys.nominationMedia(
      podcast?.id ?? "",
      nomineeCacheKey
    ),
    queryFn: () => Promise.resolve([] as PodcastEmbeddedMedia[]),
    enabled: false,
  });

  const { data: ssrTotalMedia = 0 } = useQuery<number>({
    queryKey: guestPageKeys.nominationMediaTotal(
      podcast?.id ?? "",
      nomineeCacheKey
    ),
    queryFn: () => Promise.resolve(0),
    enabled: false,
  });

  const { data: initialNominationLinks = [] } = useQuery<PodcastEmbeddedMedia[]>({
    queryKey: guestPageKeys.nominationLinks(
      podcast?.id ?? "",
      nomineeCacheKey
    ),
    queryFn: () => Promise.resolve([] as PodcastEmbeddedMedia[]),
    enabled: false,
  });

  const { data: otherNominees = [] } = useQuery<PodcastNomination[]>({
    queryKey: guestPageKeys.otherNominees(
      podcast?.id ?? "",
      nomineeCacheKey
    ),
    queryFn: () => Promise.resolve([] as PodcastNomination[]),
    enabled: false,
  });

  const { data: crossPodcastVotes = [] } = useQuery<PodcastNomination[]>({
    queryKey: guestPageKeys.crossPodcastVotes(
      nomineeCacheKey
    ),
    queryFn: () => Promise.resolve([] as PodcastNomination[]),
    enabled: false,
  });

  // Extract metadata fields from Tanstack cache
  const whyThisMatters = nominationMetadata?.why_this_matters ?? null;
  const nominationHook = nominationMetadata?.hook ?? null;
  const nominationCustomTitle = nominationMetadata?.custom_title ?? null;
  const nominationSources = nominationMetadata?.sources ?? null;
  const nominationPageConfig: NominationPageConfig | null =
    nominationMetadata?.page_config ?? null;

  // Local state for editable content — sync when route/metadata changes so
  // client-side navigation between nomination pages picks up fresh data.
  const [localWhyThisMatters, setLocalWhyThisMatters] = useState(whyThisMatters);
  const [localHook, setLocalHook] = useState<string | null>(nominationHook);
  const [localCustomTitle, setLocalCustomTitle] = useState<string | null>(nominationCustomTitle);
  const [localSources, setLocalSources] = useState<Array<{ title: string; url: string; source?: string }>>(
    nominationSources ?? []
  );

  useEffect(() => { setLocalWhyThisMatters(whyThisMatters); }, [whyThisMatters]);
  useEffect(() => { setLocalHook(nominationHook); }, [nominationHook]);
  useEffect(() => { setLocalCustomTitle(nominationCustomTitle); }, [nominationCustomTitle]);
  useEffect(() => { setLocalSources(nominationSources ?? []); }, [nominationSources]);

  // nominee comes from the nomination object in cache
  const nominee = nomination?.nominee ?? ssrNominee;

  // Sponsor branding (multiple per nomination, tier-ordered: gold → silver → bronze).
  // Uses podcast?.id and route xHandle (formatted) instead of the podcastId/speakerXHandle
  // aliases declared further down, because this needs to be above the share image opts block.
  const sponsorHandle = canonicalHandle || undefined;

  // Keyed on the nominee's slug, which is the key getServerSideProps seeded —
  // so this reads the SSR value out of the hydrated cache rather than being
  // handed it as a prop.
  const { sponsors } = useNominationSponsors(podcast?.id || undefined, nomineeCacheKey);
  // The highest-tier sponsor brands the generated share cards.
  const primarySponsor = sponsors[0] ?? null;
  // Promo/pitch mode (?promo=1): show open sponsor slots to share with prospects.
  const sponsorPromoMode = router.query.promo === "1" || router.query.promo === "true";
  // Sponsored "Presented by" share card: the default share template when the page
  // has gold sponsors (mirrors the on-page Presented-by strip) or in promo mode
  // (example sponsors). Mapped to the card's { name, logoUrl } shape.
  const presentedShareSponsors = sponsorPromoMode
    ? EXAMPLE_PRESENTED_SPONSORS
    : goldPresentedSponsors(sponsors);
  // The sponsored "Presented by" share card is not ready for production: showing
  // it there can misrepresent brands as sponsoring before that's live (BLD-2251).
  // Gate it to non-production hosts (preview/staging/local) so it stays testable
  // but never surfaces on the prod domain. Default to "production" (hidden) so it
  // fails safe — it never flashes on prod and the SSR/first-client render agree.
  const [isProductionHost, setIsProductionHost] = useState(true);
  useEffect(() => {
    setIsProductionHost(
      ["dlogos.xyz", "www.dlogos.xyz"].includes(window.location.hostname),
    );
  }, []);
  const sponsoredShareDefault = false; // Hotfix BLD-2353: sponsor card not ready for production

  // Mirror of podcast.page_config — kept in sync after the Manage modal saves.
  const [localPodcastPageConfig, setLocalPodcastPageConfig] = useState<PodcastPageConfig | null>(
    podcast?.page_config ?? null
  );
  /**
   * Does this show take pledges? `localPodcastPageConfig` first, then the SSR row, the same
   * pair `boost_enabled` reads -- so an admin who flips the flag in the Manage modal sees the
   * section without a reload. Declared before its first read (`navigationSections`) — a `const` is not hoisted.
   */
  /**
   * THE PAGE'S ONE PLEDGING-UI READ (`lib/pledging/pledgingUi`).
   *
   * ANDed into `pledgeEnabledForPage` deliberately, because that flag is already this
   * page's single answer to "is there pledging here": the Pledges section, its nav pill,
   * the desktop rail card, the OG card's pledge line, `pledgeCtaReady` (and through it the
   * nav coin, both backing rows and the `#pledge` hash trigger) all read it. Gating at the
   * one place they already share is what makes the sweep complete rather than a list of
   * render sites someone has to keep in step.
   *
   * It answers false during SSR and the first client render, so on testnet the pledging
   * surfaces appear a beat after hydration. That is the accepted pattern here (g116).
   */
  const pledgingUi = usePledgingUiEnabled();
  const pledgeEnabledForPage =
    pledgingUi &&
    Boolean(localPodcastPageConfig?.pledge_enabled ?? podcast?.page_config?.pledge_enabled);
  /**
   * U6: the figures the OG card states. The SAME query key the Pledges section mounts
   * (default leaderboardLimit), so TanStack dedupes and a pledge-enabled page pays for
   * this read exactly once; a disabled page never fires it.
   */
  const sharePledge = useNominationPledgeData({
    podcastId: podcast?.id,
    nomineeProfileId: resolvedNominee.id,
    enabled: pledgeEnabledForPage,
  });

  // Stored share cards are ensured on the server (services/shareImages): by the
  // App Router page and the vote route. This parked copy no longer mints them.

  const isMissingData = isClientReady && (!podcast || !nominee) && !error;

  const heroRef = useRef<HTMLElement>(null);
  const navRef = useRef<HTMLDivElement>(null);
  const sectionRefs = useRef<{ [key: string]: HTMLElement | null }>({});
  const recentVotesSectionRef = useRef<HTMLDivElement | null>(null);
  const activeSectionRef = useRef("media");
  const scrollIgnoreRef = useRef(false);
  const scrollIgnoreTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const { userSignedIn: clientUserSignedIn, userInfo, isLoaded } = useAuthState();
  // SSR-first, exactly the `loaded ? client : ssrValue` pattern TopNavbar and
  // SignedOutLightTheme already use with initialAuthSignal — useAuthState's raw
  // value is hardcoded false through SSR and the whole first client render (it
  // only reads localStorage inside an effect), so every one of this page's 14
  // `userSignedIn` reads below rendered the signed-out shape for a signed-in
  // visitor until `isLoaded` flipped. Shadowing the name here means those
  // reads don't need touching individually.
  const userSignedIn = isLoaded ? clientUserSignedIn : ssrIsSignedIn;
  const { isCollapsed } = useSidebar();
  const { authenticate } = useAuth();

  // Favorite star in the sticky section nav. Slug-first identifier so X-less
  // nominees work; votes also auto-favorite server-side, this is the manual toggle.
  const {
    isFavorited: isNomFavorited,
    isLoading: nomFavoriteLoading,
    toggleFavorite: toggleNomFavorite,
  } = useNominationFavorite(
    podcast?.id,
    nominee?.slug || nominee?.x_handle || undefined,
  );
  // Stable ref so the onVoteSuccess callback captures mutateSignatures even
  // though the hook is called before mutateSignatures is defined below.
  const mutateSignaturesRef = useRef<(() => void) | undefined>(undefined);
  // Stable ref for the post-vote local-state updater. Assigned later in this
  // component (after the localSignatureData / flowStep useStates are declared)
  // so the quick-vote path can set hasSigned immediately on POST success.
  const applyQuickVoteSignatureRef = useRef<
    | ((sig: { id: string; invite_code: string; first_name: string; signature_number: number }) => void)
    | undefined
  >(undefined);
  const engageQuickVote = useEngageQuickVote({
    onVoteSuccess: useCallback((_target: SignatureTarget, signature?: SignaturePostData) => {
      mutateSignaturesRef.current?.();
      // Share-image refresh for this path now happens inside
      // postNominationSignature() itself (the chokepoint quick-vote already
      // goes through) — not duplicated here.
      if (signature) applyQuickVoteSignatureRef.current?.(signature);
    }, []),
    onCommentSaved: useCallback(() => { mutateSignaturesRef.current?.(); }, []),
  });
  const engageGlobal = useNominateFlow();
  const engageRally = useEngageShare(engageGlobal.open);
  // "Add your voice" on the new nominate flow — non-null while open, carrying
  // whether the Featured Videos CTA locked it onto the recorder.
  const [voiceFlow, setVoiceFlow] = useState<{ lockedView?: "record" | "comment" | null } | null>(
    null
  );
  /**
   * THE PAGE'S OWN VOTE, CONTINUING INTO THE FLOW (items 22 + 31), and the rally a fan
   * opens from their own position (item 29).
   *
   * Held as an INTENT rather than as a resolved `FlowEntry` so the mount can read
   * `pledgeCtaReady` and the invite code at render time. Building the entry here would
   * mean naming values declared further down this component inside a callback's
   * dependency list, which is a temporal-dead-zone error rather than a style preference.
   */
  const [flowContinuation, setFlowContinuation] = useState<
    { kind: "voted" } | { kind: "voter-rally"; voterNumber: number } | null
  >(null);
  /** Set below, read by the ?engage= effect, which is declared before it. */
  const openAddYourVoiceRef = useRef<((lockedView?: "record" | "comment") => void) | null>(null);
  const [showAuthDialog, setShowAuthDialog] = useState(false);
  const [authAction, setAuthAction] = useState<AuthAction>("vote");
  const [shouldExecutePendingAction, setShouldExecutePendingAction] = useState(false);

  const [showLayoutModal, setShowLayoutModal] = useState(false);
  const [manageSponsorsOpen, setManageSponsorsOpen] = useState(false);

  const [showContextEditModal, setShowContextEditModal] = useState(false);
  const [isPasteFromClaudeOpen, setIsPasteFromClaudeOpen] = useState(false);
  const [isGeneratingWhyThisMatters, setIsGeneratingWhyThisMatters] = useState(false);
  const [localPageConfig, setLocalPageConfig] = useState<NominationPageConfig | null>(
    nominationPageConfig
  );
  useEffect(() => {
    setLocalPageConfig(nominationPageConfig);
  }, [nominationPageConfig]);

  // Host handle list: the show's first two linked hosts (podcast_hosts, by
  // position), as returned in the SSR core bundle's host_profiles.
  const hostHandles = useMemo<Array<string | null>>(
    () => [0, 1].map((i) => ssrInitialHostProfiles[i]?.x_handle?.trim() || null),
    [ssrInitialHostProfiles],
  );

  // SSR pre-fetched host profile rows seed SWR's fallbackData so the overlay
  // paints with real images on first render. Empty array if SSR was the
  // bot/error path or overlay was hidden — in that case the hook just falls
  // back to client-fetch behavior.
  const hostProfiles = useHostProfiles(hostHandles, {
    fallback: ssrInitialHostProfiles,
  });

  // Visibility flags derived once from the local page config — used to gate
  // hidden-section client fetches so SSR + client stay in sync.
  const showStatsClient = isSectionVisible(localPageConfig?.sections, "stats", defaultVisibilityFor("stats"));
  const showActivityChironClient = isSectionVisible(
    localPageConfig?.sections,
    "activity_chiron",
    defaultVisibilityFor("activity_chiron"),
  );
  const showContextClient = isSectionVisible(localPageConfig?.sections, "context", defaultVisibilityFor("context"));
  const showDeepDiveClient = isSectionVisible(localPageConfig?.sections, "deep_dive", defaultVisibilityFor("deep_dive"));

  const persistPageConfig = async (
    nextConfig: NominationPageConfig,
    previousConfig: NominationPageConfig | null,
    errorLabel: string,
  ) => {
    if (!podcast?.id || !formattedXHandle) return;
    setLocalPageConfig(nextConfig); // optimistic

    try {
      const accessToken = await getFEAccessToken();
      const normalizedHandle = formattedXHandle.replace(/^@/, "").toLowerCase();
      const res = await fetch(
        `/api/v2/podcasts/${podcast.id}/nominations/${normalizedHandle}/metadata`,
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({ page_config: nextConfig }),
        },
      );
      const data = await res.json();
      if (!res.ok || data?.success === false) {
        setLocalPageConfig(previousConfig);
        toast.error(data?.error || `Couldn't save ${errorLabel}`);
        return;
      }
      // Refresh server snapshot so the next read replaces the optimistic value.
      queryClient.invalidateQueries({
        queryKey: guestPageKeys.nominationMetadata(podcast.id, nomineeCacheKey),
      });
    } catch (err) {
      console.error(`Failed to save section ${errorLabel}:`, err);
      setLocalPageConfig(previousConfig);
      toast.error(`Couldn't save ${errorLabel}`);
    }
  };

  const saveSectionTitle = (sectionId: NominationSectionId, nextTitle: string | null) => {
    const previousConfig = localPageConfig;
    const nextConfig = applySectionTitle(localPageConfig, sectionId, nextTitle);
    return persistPageConfig(nextConfig, previousConfig, "heading");
  };

  const saveSectionSubtitle = (sectionId: NominationSectionId, nextSubtitle: string | null) => {
    const previousConfig = localPageConfig;
    const nextConfig = applySectionSubtitle(localPageConfig, sectionId, nextSubtitle);
    return persistPageConfig(nextConfig, previousConfig, "subheading");
  };

  const buildSectionTitleHandlers = (
    sectionId: NominationSectionId,
    section: NominationPageSection | undefined,
  ) => ({
    customTitle: section?.title,
    onSaveHeading: (next: string | null) => saveSectionTitle(sectionId, next),
    onResetHeading: section?.title ? () => saveSectionTitle(sectionId, null) : undefined,
    customSubtitle: section?.subtitle,
    onSaveSubtitle: (next: string | null) => saveSectionSubtitle(sectionId, next),
    onResetSubtitle: section?.subtitle ? () => saveSectionSubtitle(sectionId, null) : undefined,
  });

  // Resolve the ordered + visibility-aware section list, merging defaults with
  // any saved config so newly-added sections appear by default.
  const resolvedSections: NominationPageSection[] = useMemo(() => {
    const saved = localPageConfig?.sections;
    if (!saved?.length) return DEFAULT_NOMINATION_SECTIONS;

    // Start from the admin's saved order, then splice in any sections added to
    // the defaults since this config was saved — at their DEFAULT position
    // (immediately before their nearest default-successor that's already
    // present) instead of dumping them at the bottom. This is why e.g. the
    // "Campaign Made Possible By" sponsor section lands directly above Key
    // Catalysts even on pages whose saved layout predates it.
    const result = [...saved];
    const present = new Set(saved.map((s) => s.id));
    const missing = DEFAULT_NOMINATION_SECTIONS.filter((s) => !present.has(s.id));

    for (const m of missing) {
      const defIdx = DEFAULT_NOMINATION_SECTIONS.findIndex((d) => d.id === m.id);
      let insertAt = result.length;
      for (let i = defIdx + 1; i < DEFAULT_NOMINATION_SECTIONS.length; i++) {
        const pos = result.findIndex((r) => r.id === DEFAULT_NOMINATION_SECTIONS[i].id);
        if (pos !== -1) {
          insertAt = pos;
          break;
        }
      }
      result.splice(insertAt, 0, { ...m });
      present.add(m.id);
    }

    return result.map((s, i) => ({ ...s, order: i + 1 }));
  }, [localPageConfig]);

  // Sticky-header navigation tabs — derived from the admin-ordered/visible section list
  // so that reordering sections in the admin panel is immediately reflected in the nav.
  const navigationSections = useMemo(
    () =>
      resolvedSections
        .filter((s) => {
          if (!s.visible || !NAV_SECTION_MAP[s.id]) return false;
          // The sponsor section (and its pill) only renders when there's
          // something to show — real sponsors, or the promo pitch view.
          if (s.id === "sponsor") return sponsorPromoMode || sponsors.length > 0;
          // The Pledges pill follows the sponsor precedent: the section only exists when
          // the show is taking pledges, and a pill that scrolls to a section rendering
          // null is the g144 shape (a control present in the code and nowhere on screen).
          if (s.id === "pledges") return pledgeEnabledForPage;
          return true;
        })
        .map((s) => ({ id: NAV_SECTION_MAP[s.id].navId, label: NAV_SECTION_MAP[s.id].label })),
    [resolvedSections, sponsors.length, sponsorPromoMode, pledgeEnabledForPage]
  );

  // Keep a ref so scroll/click handlers always see the latest nav order without
  // needing to re-register event listeners on every config change.
  const navigationSectionsRef = useRef<{ id: string; label: string }[]>([]);
  useEffect(() => {
    navigationSectionsRef.current = navigationSections;
  }, [navigationSections]);

  // UI State
  const [rotatingTopicIndex, setRotatingTopicIndex] = useState(0);
  const [activeSection, setActiveSection] = useState(
    () => navigationSections[0]?.id ?? "context",
  );
  const [relatedVotingId, setRelatedVotingId] = useState<string | null>(null);
  const [newQuestion, setNewQuestion] = useState("");
  const [recentVotesVisible, setRecentVotesVisible] = useState(false);
  /* How the supporters rail is ordered. Recent is the default: the rail's job is to show
     that support is arriving, and a leaderboard opens on whoever gave most however long
     ago. The two money orders are opt-in. */
  const [supporterSort, setSupporterSort] = useState<SupporterSort>("recent");
  /*
   * A tab the Pledges section asked the Supporters section to open ("See all backers").
   * A COUNTER rides along with it so a second press re-applies the request: the child keys
   * its effect on this value, and a bare string would be unchanged the second time and the
   * scroll would land on whatever tab the reader had since chosen.
   */
  const [supportersFocusTab, setSupportersFocusTab] = useState<{ tab: string; nonce: number } | null>(
    null
  );

  // Champion Hub → "Pick a share card" gold-glimmers the share
  // carousel for a few seconds after scrolling the user down to it.
  const [highlightShareCarousel, setHighlightShareCarousel] = useState(false);
  const shareGlimmerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [flowStep, setFlowStep] = useState(1);
  const [shapeOpenTrigger, setShapeOpenTrigger] = useState(0);
  const [showConfetti, setShowConfetti] = useState(false);
  const [windowDimensions, setWindowDimensions] = useState({
    width: 0,
    height: 0,
  });

  // Petition-Style UI State
  const [universalShareNominee, setUniversalShareNominee] = useState<VoteResult | undefined>(undefined);
  const [universalShareTopic, setUniversalShareTopic] = useState<ShapeResult | undefined>(undefined);
  // When true, UniversalShare opens as a standalone "Add your voice" modal —
  // re-themed vote step with a comment (text / audio / video) submission
  // wired to the signer's existing signature (not a new vote).
  const [universalShareCommentMode, setUniversalShareCommentMode] = useState(false);
  const [showUniversalShare, setShowUniversalShare] = useState(false);
  const [universalShareVoteResult, setUniversalShareVoteResult] = useState<VoteResult | null>(null);
  // The delphi-register add-a-topic takeover. Replaces the old-register route
  // this CTA used to take (UniversalShare's shape step); the submission itself
  // is unchanged — see components/podcast/v3/topics/DelphiTopicModal.tsx.
  const [showTopicModal, setShowTopicModal] = useState(false);

  // Legacy localStorage cleanup. handleSignSuccess used to write
  // dlogos_pending_shape_modal so the UniversalShare Shape modal survived an
  // auth-triggered page reload. The post-vote flow is now the engage modal,
  // and handleSignSuccess no longer writes this key. Sessions that wrote it
  // before this change can still have a stale entry — purge it on mount so
  // it doesn't cling around indefinitely.
  const PENDING_SHAPE_MODAL_KEY = "dlogos_pending_shape_modal";
  useEffect(() => {
    if (!podcast?.id) return;
    try {
      localStorage.removeItem(PENDING_SHAPE_MODAL_KEY);
    } catch {
      // ignore
    }
  }, [podcast?.id]);
  const [userSignatureInviteCode, setUserSignatureInviteCode] = useState<string | null>(null);
  const [localInviteCode, setLocalInviteCode] = useState<string | null>(null);
  // Store signature data locally for when it's not in the paginated list
  const [localSignatureData, setLocalSignatureData] = useState<{
    id: string;
    invite_code: string;
    first_name: string;
    signature_number: number;
    comment?: string | null;
  } | null>(null);

  // Wire the quick-vote signature applier now that all setters exist. This
  // is the same pattern as mutateSignaturesRef above — engageQuickVote is
  // declared earlier in the component so we use a ref to bridge the gap.
  applyQuickVoteSignatureRef.current = (sig) => {
    setLocalInviteCode(sig.invite_code);
    setUserSignatureInviteCode(sig.invite_code);
    setLocalSignatureData({
      id: sig.id,
      invite_code: sig.invite_code,
      first_name: sig.first_name,
      signature_number: sig.signature_number,
      comment: null,
    });
    setFlowStep((prev) => (prev < 2 ? 2 : prev));
  };

  // API/localStorage/analytics identifier: handle-first. Most
  // nominations/[xHandle] REST endpoints understand only @handles (no slug
  // resolution); the slug reaches them only for X-less nominees, where the
  // handle-keyed surfaces are documented to no-op (docs/tech-debt.md).
  // TanStack cache keys intentionally differ: they use nomineeCacheKey.
  const formattedXHandle = canonicalHandle || nomineeCacheKey || null;

  const hashNominee = useMemo<UserIdentity | null>(() => {
    if (!nominee) return null;
    const handle = (formattedXHandle || nominee.x_handle || "").replace("@", "");
    return {
      id: nominee.id || "",
      first_name: nominee.first_name ?? undefined,
      last_name: nominee.last_name ?? undefined,
      x_handle: handle,
      image_url: nominee.image_url || undefined,
      fields: [],
    };
  }, [nominee, formattedXHandle]);

  useEngageHashTrigger({
    enabled: Boolean(podcast && nominee),
    podcast: podcast ?? null,
    nominee: hashNominee,
    open: engageGlobal.open,
  });

  // After an X-OAuth sign, the callback page writes pendingPostSignEngage
  // and redirects here. Pick it up exactly once, refresh the signature
  // count, and open the engage modal at the post-vote thank-you state —
  // mirroring what the inline email-sign path does in handleSignSuccess.
  const xOauthResumeFiredRef = useRef(false);
  useEffect(() => {
    if (xOauthResumeFiredRef.current) return;
    if (!podcast || !nominee || !formattedXHandle) return;
    const pending = getPendingPostSignEngage();
    if (!pending) return;
    const currentHandle = formattedXHandle.replace(/^@/, "").toLowerCase();
    if (pending.podcastId !== podcast.id || pending.xHandle !== currentHandle) {
      // Stale flag for a different nomination — clear it so it doesn't
      // mis-fire on the next navigation.
      clearPendingPostSignEngage();
      return;
    }
    xOauthResumeFiredRef.current = true;
    clearPendingPostSignEngage();
    // First-ever signature in this browser arms the sidebar's "+ Add
    // favorites" nudge (no-op on later signs).
    armFavoritesNudgeOnFirstSign();
    // mutateSignatures is declared further down (~line 2200); the existing
    // pattern in this file is to fan-out through mutateSignaturesRef so
    // effects above the SWR hook call site can still trigger revalidation.
    mutateSignaturesRef.current?.();
    // Same continuation as the inline path: the vote is already written (the
    // callback page wrote it), so the flow enters at Comment and attaches to
    // that signature rather than casting anything.
    setFlowContinuation({ kind: "voted" });
  }, [podcast, nominee, formattedXHandle]);

  // Load signature data from localStorage on mount (for returning users)
  useEffect(() => {
    if (!podcast?.id || !formattedXHandle) return;
    const inviteCodeKey = `nomination_invite_code_${podcast.id}_${formattedXHandle}`;
    const signatureDataKey = `nomination_signature_${podcast.id}_${formattedXHandle}`;
    try {
      const storedInviteCode = localStorage.getItem(inviteCodeKey);
      if (storedInviteCode) {
        setLocalInviteCode(storedInviteCode);
      }
      const storedSignatureData = localStorage.getItem(signatureDataKey);
      if (storedSignatureData) {
        const parsed = JSON.parse(storedSignatureData);
        // Only use localStorage data if it has a valid id
        if (parsed?.id) {
          setLocalSignatureData(parsed);
        }
      }
    } catch {
      // Ignore localStorage errors
    }
  }, [podcast?.id, formattedXHandle]);


  // Admin Modal State for Updates
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const [editingUpdate, setEditingUpdate] = useState<{
    id?: string;
    title: string;
    content: string;
  } | null>(null);

  // Activity feed "View all" modal
  const [activityModalOpen, setActivityModalOpen] = useState(false);

  // Both counts read the entries getServerSideProps seeded from the core
  // bundle, so the stats card is server-rendered and neither hits the network
  // until the entry goes stale. No fallbackCount prop any more — the seed
  // arrives through hydration rather than being threaded down.
  const { count: sharesCount, refetch: refetchSharesCount } = useNominationSharesCount({
    podcastId: podcast?.id,
    nomineeKey: nomineeCacheKey,
    nomineeProfileId: resolvedNominee.id,
  });

  const { count: pageViewsCount, refetch: refetchPageViewsCount } = useNominationPageViewsCount({
    podcastId: podcast?.id,
    nomineeKey: nomineeCacheKey,
    nomineeProfileId: resolvedNominee.id,
  });

  // Track page view on mount (fires once per page load)
  useNominationPageViewTracker({
    podcastId: podcast?.id,
    xHandle: formattedXHandle,
    enabled: !!podcast?.id && !!formattedXHandle,
    onSuccess: () => refetchPageViewsCount(),
  });

  // Extract podcast ID and speaker X handle for topics
  const podcastId = podcast?.id || null;
  const speakerXHandle = formattedXHandle || null;
  // Canonical nominee identity for the content hooks.
  //
  // MUST come from `resolvedNominee`, NOT `nominee`: `nominee` is the JSONB blob
  // from get_podcast_nomination_votes, which builds only
  // {first_name,last_name,x_handle,bio,image_url,slug} — it has NO `id` key
  // (20260702140000). `nominee?.id` is therefore always undefined, and because
  // UserIdentity.id is optional TypeScript never complains. `resolvedNominee` is
  // the gSSP-resolved identity and is exactly what the SSR topic queries filter on.
  //
  // Getting this wrong is worse than not filtering by hand: with no profile id AND
  // a slug rejected as a handle, useTopics sends NO speaker filter and the section
  // renders every topic in the podcast as if it were this nominee's.
  const nomineeProfileId = resolvedNominee.id;
  const nomineeIdentifier = resolvedNominee.slug || speakerXHandle || null;

  // Fetch real topics (statements) from database
  const {
    topics: realTopicsData,
    isLoading: isLoadingTopics,
    upvoteTopic: upvoteSidebarTopic,
    removeVote: removeSidebarTopicVote,
    isVoting: isVotingSidebarTopic,
    editTopic: editSidebarTopic,
    deleteTopic: deleteSidebarTopic,
    mutate: mutateSidebarTopics,
    pagination: topicsPagination,
  } = useTopics({
    podcastId: podcastId || undefined,
    speakerXHandle: speakerXHandle || undefined,
    speakerProfileId: nomineeProfileId || undefined,
    type: "statement",
    sort: "most_recent",
    limit: 50,
    enabled: !!podcastId && (!!nomineeProfileId || !!speakerXHandle),
    // SSR-fetched (gSSP's most_upvoted top 5, already in the TanStack cache
    // via guestPageKeys.topTopics) so Shape the Discussion has real content on
    // first paint/no-JS instead of the loading-spinner branch. Best-effort
    // only — useTopics reconciles to this hook's own most_recent sort on mount.
    initialTopics,
  });

  // Fetch real questions from database
  const {
    topics: realQuestionsData,
    isLoading: isLoadingQuestions,
    upvoteTopic: upvoteSidebarQuestion,
    removeVote: removeSidebarQuestionVote,
    isVoting: isVotingSidebarQuestion,
    editTopic: editSidebarQuestion,
    deleteTopic: deleteSidebarQuestion,
    mutate: mutateSidebarQuestions,
    pagination: questionsPagination,
  } = useTopics({
    podcastId: podcastId || undefined,
    speakerXHandle: speakerXHandle || undefined,
    speakerProfileId: nomineeProfileId || undefined,
    type: "question",
    sort: "most_recent",
    limit: 50,
    enabled: !!podcastId && (!!nomineeProfileId || !!speakerXHandle),
    // Same reasoning as the statements call above.
    initialTopics: initialQuestions,
  });

  // Petition-Style Data Hooks — one useInfiniteQuery per Supporters tab.
  // "All" and "Featured" are seeded onto their exact cache keys in
  // getServerSideProps (see the Tanstack seed block above); "Comments" is
  // client-fetched only, same as the per-type topics lists on this page.
  // toggleFeature/mutate keep all three in step regardless of which instance
  // is called, so any one of them works — "all"'s is what the rest of the
  // page already reaches for.
  const {
    signatures,
    total: totalSignatures,
    hasMore: hasMoreSignatures,
    isLoading: isLoadingSignatures,
    loadMore: loadMoreSignatures,
    toggleFeature: toggleSignatureFeature,
    mutate: mutateSignatures,
  } = useNominationSignaturesInfinite(podcastId || undefined, speakerXHandle || undefined, "all");

  const {
    signatures: featuredSignatures,
    total: totalFeaturedSignatures,
    hasMore: hasMoreFeaturedSignatures,
    isLoading: isLoadingFeaturedSignatures,
    loadMore: loadMoreFeaturedSignatures,
  } = useNominationSignaturesInfinite(
    podcastId || undefined,
    speakerXHandle || undefined,
    "featured",
  );

  const {
    signatures: commentSignatures,
    hasMore: commentsHasMore,
    isLoadingMore: isLoadingMoreComments,
    loadMore: loadMoreComments,
  } = useNominationSignaturesInfinite(
    podcastId || undefined,
    speakerXHandle || undefined,
    "comments",
  );

  // Keep the ref in sync so the engage-quick-vote callback always triggers the
  // latest mutate function without re-creating the hook's option callback.
  mutateSignaturesRef.current = mutateSignatures;

  /* How many pages of "What People Are Saying" the reader has asked for.
     Starts at 1 on server and first client render alike, so the markup
     matches and the six seeded rows hydrate without a refetch. Plain +1
     pagination (MEDIA_LIMIT per page) — no more jumping straight to a
     30-item "Show more voices" batch. */
  const [voicesPage, setVoicesPage] = useState(1);

  const {
    media: embeddedMedia,
    isLoading: isLoadingEmbeddedMedia,
    mutate: mutateEmbeddedMedia,
  } = useEmbeddedMedia({
    podcastId: podcastId || undefined,
    xHandle: speakerXHandle || undefined,
    showOnNomination: true,
    /*
     * MEDIA_LIMIT is the same number the sections RPC sliced with, so the
     * hydrated rows and this hook describe one page rather than two different
     * answers to the same question. Each "Show more" click asks for one more
     * page's worth; nothing is hidden, it is just not all mounted before
     * anyone asks.
     */
    limit: voicesPage * MEDIA_LIMIT,
    fallbackData: voicesPage === 1 ? initialNominationMedia : undefined,
  });

  const {
    approvedVideos,
    isLoading: isLoadingVideos,
    toggleFeature: toggleVideoFeature,
  } = useNominationVideos(podcastId || undefined, speakerXHandle || undefined, ssrVideos);

  const {
    updates,
    isLoading: isLoadingUpdates,
    createUpdate,
    editUpdate,
    deleteUpdate,
    mutate: mutateNominationUpdates,
  } = useNominationUpdates(podcastId || undefined, nomineeIdentifier || undefined, ssrUpdates);

  const { mutate: swrMutate } = useSWRConfig();
  const queryClient = useQueryClient();

  // Direct API check for current user's signature (bypasses pagination)
  const [directUserSignature, setDirectUserSignature] = useState<{
    id: string;
    invite_code: string;
    first_name: string;
    signature_number: number;
    comment?: string | null;
  } | null>(null);

  useEffect(() => {
    if (!podcastId || !speakerXHandle || !userInfo?.email) return;
    // Skip if we already have signature data — SSR-seeded (the common case for an
    // identified visitor; see ssrUserSignature/userSignature above) or locally cached.
    // This is a fallback for when SSR could NOT resolve it (anonymous signer, or the
    // viewer RPC errored — see docs/tech-debt.md 2026-09-17), not a query to always run;
    // without the ssrUserSignature check this refetched the exact thing SSR already
    // seeded correctly, on every load, for every already-voted visitor.
    if (localSignatureData || ssrUserSignature) return;

    const checkUserSignature = async () => {
      try {
        const res = await fetch(
          `/api/v2/podcasts/${podcastId}/nominations/${speakerXHandle.replace(/^@/, '')}/signatures?email=${encodeURIComponent(userInfo.email!)}&limit=1`
        );
        if (res.ok) {
          const data = await res.json();
          if (data.data?.signatures?.length > 0) {
            const sig = data.data.signatures[0];
            setDirectUserSignature({
              id: sig.id,
              invite_code: sig.invite_code,
              first_name: sig.first_name,
              signature_number: sig.signature_number || 0,
              comment: sig.comment || null,
            });
          }
        }
      } catch {
        // Ignore errors
      }
    };
    checkUserSignature();
  }, [podcastId, speakerXHandle, userInfo?.email, localSignatureData]);

  // Check if current user has signed this nomination
  // First try by signer_id (logged in user), then email, then invite_code from localStorage
  const userSignature = useMemo(() => {
    // SSR-seeded — wins on first paint when identity was known server-side.
    if (ssrUserSignature) return ssrUserSignature;

    // 1. Check by user ID (most reliable for logged-in users)
    if (userInfo?.id) {
      const bySigner = signatures.find(s => s.signer_id === userInfo.id);
      if (bySigner) return bySigner;
    }
    // 2. Check by email (fallback for older signatures)
    if (userInfo?.email) {
      const byEmail = signatures.find(s => s.email === userInfo.email);
      if (byEmail) return byEmail;
    }
    // 3. Check by stored invite_code (anonymous/soft signers)
    if (localInviteCode) {
      return signatures.find(s => s.invite_code === localInviteCode);
    }
    return null;
  }, [ssrUserSignature, signatures, userInfo?.id, userInfo?.email, localInviteCode]);

  // hasSigned is true if we found signature in DB, local data, OR direct API check
  const hasSigned = !!userSignature || !!localSignatureData || !!directUserSignature;

  // Effective signature data: prefer DB, then direct API, then local
  const effectiveSignatureData = userSignature ? {
    id: userSignature.id,
    invite_code: userSignature.invite_code,
    first_name: userSignature.first_name,
    signature_number: userSignature.signature_number || 0,
    comment: userSignature.comment || null,
  } : (directUserSignature || localSignatureData);

  // Sync flowStep with hasSigned state (for users who signed in a previous session)
  useEffect(() => {
    if (hasSigned && flowStep === 1) {
      setFlowStep(2);
    }
  }, [hasSigned, flowStep]);

  // Transform real data to prototype format
  const nominationData = podcast && nominee
    ? transformToNominationData(
        podcast,
        nominee,
        totalSignatures || fallbackSignaturesCount,
        localWhyThisMatters,
        nominationMetadata?.tags,
      )
    : null;

  // Pull SSR-seeded signer stats (if any) from the cache.
  const { data: ssrSignerStats } = useQuery<SignerStats | null>({
    queryKey: guestPageKeys.signerStats(
      podcast?.id ?? "",
      nomineeCacheKey,
      effectiveSignatureData?.invite_code ?? "",
    ),
    queryFn: () => Promise.resolve(null),
    enabled: false,
  });

  // Get signer stats for returning users
  const { stats: signerStats } = useSignerStats(
    podcastId || undefined,
    speakerXHandle || undefined,
    effectiveSignatureData?.invite_code,
    ssrSignerStats ?? undefined,
  );

  // Nominee ref for the boost hooks — prefer the profile id (works for X-less
  // nominees), with the handle as the legacy fallback.
  const boostNomineeRef = { nomineeProfileId: nominee?.id ?? null, xHandle: speakerXHandle };

  // SSR seed from get_nomination_page_boosting — same fallbackData pattern as
  // ssrSignerStats above, so this page paints boosts instantly instead of
  // waiting on the /boost-summary + /boost-history round trips (SWR still
  // revalidates live in the background).
  const { data: ssrBoosting } = useQuery<SsrBoostingSeed | null>({
    queryKey: guestPageKeys.nominationBoosting(podcast?.id ?? "", nomineeCacheKey),
    queryFn: () => Promise.resolve(null),
    enabled: false,
  });

  // BLD-2138: paid boost summary for "N people boosted $X" social proof.
  const { summary: boostSummary } = useNominationBoostSummary(
    podcastId || undefined,
    boostNomineeRef,
    ssrBoosting
      ? {
          boost_count: ssrBoosting.boost_count,
          total_amount_cents: ssrBoosting.total_amount_cents,
          my_amount_cents: ssrBoosting.my_amount_cents,
          my_boost_count: ssrBoosting.my_boost_count,
          my_last_paid_at: ssrBoosting.my_last_paid_at,
        }
      : undefined,
  );

  // Boosted "Option 1" share card: the default share template for viewers who
  // boosted this campaign, keyed by their referral/invite code so their
  // ?t=boost-{code} link unfurls to it (mirrors the engage modal rally step).
  // `?boostpreview=1` forces it with sample data on preview/staging (never in
  // production) so the card + OG flow can be QA'd without going through Stripe.
  const myBoostCents = Math.max(
    boostSummary?.my_amount_cents ?? 0,
    readLocalBoostCents(podcastId, speakerXHandle),
  );
  // QA aid: force the boosted card with sample data. Gated to non-production
  // hosts (preview/staging/local) so it can never surface on the prod domain.
  const boostPreviewMode =
    (router.query.boostpreview === "1" || router.query.boostpreview === "true") &&
    typeof window !== "undefined" &&
    !["dlogos.xyz", "www.dlogos.xyz"].includes(window.location.hostname);
  const boostShareRefCode =
    effectiveSignatureData?.invite_code || (boostPreviewMode ? "preview" : undefined);
  const boostedShareDefault = !!boostShareRefCode && (myBoostCents > 0 || boostPreviewMode);
  const boostShareHandle =
    userInfo?.x_handle?.replace(/^@/, "") || (boostPreviewMode ? "previewtester" : undefined);
  const boostShareData = {
    amountLabel: myBoostCents > 0 ? `$${Math.round(myBoostCents / 100)}` : boostPreviewMode ? "$15" : undefined,
    boosterName:
      [userInfo?.first_name, userInfo?.last_name].filter(Boolean).join(" ").trim() ||
      (boostShareHandle ? `@${boostShareHandle}` : "a fan"),
    boosterHandle: boostShareHandle,
    boosterAvatarUrl: userInfo?.image_url ?? undefined,
  };
  // Fuller booster list (capped) powering the Supporters "Boosting" tab and the
  // activity surfaces. The old 5-row `recentBoosts` read only fed the compact
  // boost card preview, which is gone (BLD-2493); reading just 5 meant most
  // boosters — and any booster who never voted — were missing from the table +
  // activity views (BLD-2210 / BLD-2211). Capped at BOOST_LIST_LIMIT (10),
  // matching get_nomination_page_boosting's own default — not the 50 this
  // used to ask for.
  const { boosts: boostList } = useNominationBoostHistory(
    podcastId || undefined,
    boostNomineeRef,
    BOOST_LIST_LIMIT,
    ssrBoosting?.boosts,
  );

  /**
   * Publishable pledge rows for THIS nomination (P6a U5), read client-side for
   * the same reason the boosts above are: this page's `getServerSideProps` holds
   * the ANON client and `podcast_pledges` is REVOKEd from anon, so the SSR
   * activity assembly cannot carry a pledge source. Following the boost
   * precedent rather than minting a service-role client inside a public page's
   * SSR for one decorative row.
   *
   * CONSEQUENCE: a pledge row is not in this page's server-rendered HTML,
   * exactly as a boost row is not today.
   */
  const { pledgeActivity } = useNominationPledgeActivity({
    podcastId: podcastId || null,
    nomineeProfileId: nomineeProfileId || null,
    xHandle: speakerXHandle || null,
    /*
     * GATED AT THE READ, not at each of the three renderers. These rows feed the
     * activity ticker, the Live Activity modal and nothing else; with pledging off the
     * list is empty, so every "$X pledged" row disappears at once and the page does not
     * even ask for money it will not show.
     */
    enabled: pledgeEnabledForPage,
  });

  /*
   * SUPPORTERS, not signers.
   *
   * The rail read `nomination_signatures` alone and called the result supporters, so a
   * booster who never voted and a pledger who never voted were both missing from the list
   * of people supporting the nomination they had put money behind. All three sources go in
   * now and `buildSupporterRows` merges them on profile id.
   *
   * EACH SOURCE ARRIVES ALREADY FILTERED FOR PRIVACY, and that stays true here: public
   * signatures only, and the pledge board is the RPC's own `pledge_on_leaderboard` output,
   * so a private backer has no row to pass along.
   *
   * BOOST/PLEDGE AMOUNTS FOR A VISIBLE SIGNER COME FROM THE SIGNATURE ROW ITSELF
   * (`boosted`/`boost_amount_cents`, `pledged`/`pledge_amount_cents` -- both computed
   * per-row server-side against exactly this page's signer ids, see
   * get_nomination_page_sections), NOT by looking the signer up in `boostList` /
   * `sharePledge.board.entries`. Those two are ranked, capped lists (top boosters by
   * recency, top pledgers by amount) -- a signer whose contribution ranked below the cap
   * would be missing from them and render on this rail as a plain voter with no amount,
   * while the page's totals still counted their money. That was a real 2026-08-19
   * production incident for pledges specifically. `visibleBoosted`/`visiblePledged`
   * below is exactly the set of profile ids already getting their correct amount this
   * way, so `boostList`/board entries are filtered to NOT include them -- otherwise the
   * same contribution would be added twice (once from the signature, once from the
   * ranked list) and double the amount shown.
   *
   * `boostList`/`sharePledge.board.entries` still matter for a booster or pledger who
   * never signed at all -- someone who paid but never voted has no signature row to carry
   * their amount, so they can only appear via these lists, still capped as before.
   */
  const supporterRows = useMemo(() => {
    const publicSignatures = (signatures ?? []).filter((s) => s.is_public !== false);
    const signatureProfileId = (s: (typeof publicSignatures)[number]) =>
      s.signer_id || s.signer?.id || null;

    const visibleBoosted = new Set(
      publicSignatures
        .filter((s) => s.boosted && signatureProfileId(s))
        .map((s) => signatureProfileId(s) as string)
    );
    const visiblePledged = new Set(
      publicSignatures
        .filter((s) => s.pledged && signatureProfileId(s))
        .map((s) => signatureProfileId(s) as string)
    );

    return buildSupporterRows(
      {
        signatures: publicSignatures.map((s) => ({
          id: s.id,
          // The column, not the embedded object: `signer_id` is what this page keys
          // its own signature lookups on, while `signer.id` is optional on the
          // embedded shape and absent whenever the join was not selected. A missing
          // id keeps the row separate rather than merging it with a stranger.
          profileId: signatureProfileId(s),
          displayName: s.display_name || s.first_name || "Anonymous",
          avatarUrl: s.signer?.avatar_url ?? undefined,
          createdAt: (s.created_at as string | null) ?? null,
          // What they SAID, which is the half of a supporter this rail used to drop.
          comment: s.comment ?? null,
          signatureNumber: s.signature_number ?? null,
        })),
        boosts: [
          ...publicSignatures
            .filter((s) => s.boosted && s.boost_amount_cents)
            .map((s) => ({
              id: `sig-boost:${s.id}`,
              profileId: signatureProfileId(s),
              displayName: s.display_name || s.first_name || "Supporter",
              avatarUrl: s.signer?.avatar_url ?? undefined,
              amountCents: s.boost_amount_cents ?? 0,
              at: (s.created_at as string | null) ?? null,
            })),
          ...(boostList ?? [])
            .filter((b) => !b.profile_id || !visibleBoosted.has(b.profile_id))
            .map((b) => ({
              id: b.id,
              profileId: b.profile_id,
              displayName: b.display_name || "Supporter",
              avatarUrl: b.avatar_url,
              amountCents: b.amount_cents,
              at: b.paid_at,
            })),
        ],
        pledges: [
          ...publicSignatures
            .filter((s) => s.pledged && s.pledge_amount_cents)
            .map((s) => ({
              id: `sig-pledge:${s.id}`,
              profileId: signatureProfileId(s),
              displayName: s.display_name || s.first_name || "A backer",
              avatarUrl: s.signer?.avatar_url ?? undefined,
              amountCents: s.pledge_amount_cents ?? 0,
              at: (s.created_at as string | null) ?? null,
            })),
          ...sharePledge.board.entries
            .filter((entry) => !entry.backer_id || !visiblePledged.has(entry.backer_id))
            .map((entry) => ({
              id: `${entry.backer_id ?? entry.rank}`,
              profileId: entry.backer_id,
              displayName: entry.display_name,
              avatarUrl: entry.avatar_url,
              amountCents: entry.total_amount_cents,
              at: entry.first_pledged_at,
            })),
        ],
      },
      supporterSort,
      STICKY_SUPPORTERS_RAIL_LIMIT
    );
  }, [signatures, boostList, sharePledge.board.entries, supporterSort]);

  // Boost activity rows (this guest's recent boosts) injected into the Live
  // Activity modal, which otherwise only carries votes/topics/questions from
  // the global feed.
  const boostActivities = useMemo<GlobalActivity[]>(() => {
    const guestName = nominee ? generateDisplayName(nominee) : (formattedXHandle || "this guest");
    return (boostList ?? []).map((b) => ({
      id: `boost-${b.id}`,
      type: "pledge",
      boosted: true,
      actor: { name: b.display_name || "Supporter", image_url: b.avatar_url ?? null, x_handle: null },
      target: guestName,
      target_handle: formattedXHandle || null,
      podcast_name: podcast?.name ?? null,
      podcast_slug: podcast?.slug ?? null,
      detail: null,
      created_at: b.paid_at ?? new Date().toISOString(),
      boost_amount_cents: b.amount_cents,
    }));
  }, [boostList, nominee, formattedXHandle, podcast?.name, podcast?.slug]);

  /**
   * REAL pledge rows for the Live Activity modal (P6a U5, P6-R1).
   *
   * `type: "pledge"` with `boosted` ABSENT is the discriminator: the boost rows
   * above claim the same type WITH `boosted: true`, and `V3ActivityFeed` resolves
   * `item.boosted ? BOOST_CONFIG : ACTIVITY_CONFIG[item.type]` — so a pledge row
   * gets the gold "pledged" config and a boost row the blue "boosted" one.
   * The amount rides `pledge_amount_cents`, never `boost_amount_cents`: one
   * field for two kinds of money is how the two become indistinguishable.
   *
   * Nothing is filtered here. The route's RPC already applied
   * `pledge_on_leaderboard`, so a private backer has no row to begin with.
   */
  const pledgeActivities = useMemo<GlobalActivity[]>(
    () =>
      pledgeActivity.map((p) => ({
        id: `pledge-${p.pledge_id}`,
        type: "pledge",
        actor: {
          name: p.display_name || "A backer",
          image_url: p.avatar_url ?? null,
          x_handle: null,
        },
        target: p.nominee_name ?? null,
        target_handle: formattedXHandle || null,
        podcast_name: podcast?.name ?? null,
        podcast_slug: podcast?.slug ?? null,
        detail: null,
        created_at: p.created_at,
        pledge_amount_cents: Number(p.total_amount_cents) || 0,
      })),
    [pledgeActivity, formattedXHandle, podcast?.name, podcast?.slug],
  );

  // Check if user is admin. SSR-first like userSignedIn above: userInfo (the
  // email isDLogosEmail checks) comes from localStorage and is null until
  // isLoaded, so falling through to the client formula pre-load would always
  // read false regardless of clientUserSignedIn — ssrIsAdmin (computed
  // server-side from the same signed cookie) is what actually renders the
  // admin-only furniture in the SSR HTML and first paint.
  // `adminControls` is off while the admin views the page as a fan.
  const { isAdmin: adminControls } = useIsAdmin();
  const isAdmin = isLoaded
    ? !!(userSignedIn && adminControls)
    : ssrIsAdmin;

  // ── Admin Hub ──────────────────────────────────────────────────────────────
  // The hub's Tools section opens the pencil's OWN modals, so the pencil hands us
  // its host when it mounts. `setState` is a stable identity, which is what the
  // prop requires.
  const [adminToolHost, setAdminToolHost] = useState<HubToolHost | null>(null);
  // Null (and so no button) when the nominee has no profiles row — every hub route
  // addresses a nomination by two uuids, so there is nothing here to open.
  const adminHubEntity = useMemo(
    () =>
      podcast && nominee
        ? nominationHubEntity(
            { id: podcast.id, slug: podcast.slug, name: podcast.name, imageUrl: podcast.image_url },
            {
              id: nominee.id ?? resolvedNominee.id ?? null,
              slug: nominee.slug ?? resolvedNominee.slug ?? null,
              name: generateDisplayName(nominee),
              xHandle: nominee.x_handle ?? resolvedNominee.x_handle ?? null,
              imageUrl: nominee.image_url ?? null,
            },
          )
        : null,
    [podcast, nominee, resolvedNominee],
  );

  // Check if user has already engaged with topics/questions (voted or created) - if so, advance to Rally step
  const hasEngagedWithTopicsOrQuestions = useMemo(() => {
    const userId = userInfo?.id;

    // Check if voted on any topic or created a topic
    const engagedWithTopic = realTopicsData?.some(topic =>
      topic.has_voted || (userId && topic.creator_id === userId)
    ) ?? false;

    // Check if voted on any question or created a question
    const engagedWithQuestion = realQuestionsData?.some(question =>
      question.has_voted || (userId && question.creator_id === userId)
    ) ?? false;

    return engagedWithTopic || engagedWithQuestion;
  }, [realTopicsData, realQuestionsData, userInfo?.id]);

  // Auto-advance to Rally step if user has already engaged with topics/questions
  useEffect(() => {
    if (hasSigned && hasEngagedWithTopicsOrQuestions && flowStep === 2) {
      setFlowStep(3);
    }
  }, [hasSigned, hasEngagedWithTopicsOrQuestions, flowStep]);

  // Transform real topics and questions for the rotating display.
  // Falls back to SSR-seeded top-5 (most_upvoted) so the chip renders on first
  // paint — client `useTopics` (most_recent, limit 50) takes over once it resolves.
  const realRotatingTopics = useMemo(() => {
    const items = [];

    const topicsSource =
      realTopicsData && realTopicsData.length > 0 ? realTopicsData : initialTopics;
    const questionsSource =
      realQuestionsData && realQuestionsData.length > 0 ? realQuestionsData : initialQuestions;

    if (topicsSource && topicsSource.length > 0) {
      items.push(...topicsSource.map((topic) => ({
        id: topic.id,
        topic: topic.title,
        votes: topic.votes_count || 0,
        href: "#shape",
        type: "statement" as const,
        has_voted: topic.has_voted || false,
      })));
    }

    if (questionsSource && questionsSource.length > 0) {
      items.push(...questionsSource.map((question) => ({
        id: question.id,
        topic: question.title,
        votes: question.votes_count || 0,
        href: "#shape",
        type: "question" as const,
        has_voted: question.has_voted || false,
      })));
    }

    // Sort by vote count descending to show most popular first
    return items.sort((a, b) => b.votes - a.votes);
  }, [realTopicsData, realQuestionsData, initialTopics, initialQuestions]);

  // Upvote handler for the hero "to discuss" chip
  const handleHeroUpvote = useCallback(async (id: string, type: "statement" | "question") => {
    if (!userSignedIn) {
      setShowAuthDialog(true);
      return;
    }
    if (type === "statement") {
      const topic = realTopicsData?.find((t) => t.id === id);
      if (topic?.has_voted) {
        await removeSidebarTopicVote(id);
      } else {
        await upvoteSidebarTopic(id);
      }
    } else {
      const question = realQuestionsData?.find((q) => q.id === id);
      if (question?.has_voted) {
        await removeSidebarQuestionVote(id);
      } else {
        await upvoteSidebarQuestion(id);
      }
    }
  }, [userSignedIn, realTopicsData, realQuestionsData, upvoteSidebarTopic, removeSidebarTopicVote, upvoteSidebarQuestion, removeSidebarQuestionVote]);

  // Rotate topics (only if there are real topics)
  useEffect(() => {
    if (realRotatingTopics.length === 0) return;
    const interval = setInterval(() => {
      setRotatingTopicIndex((prev) => (prev + 1) % realRotatingTopics.length);
    }, 2600);
    return () => clearInterval(interval);
  }, [realRotatingTopics.length]);

  // Handler for sidebar topic/question upvotes
  const handleSidebarUpvote = async (topic: Topic, type: "topic" | "question") => {
    if (!userSignedIn) {
      setShowAuthDialog(true);
      return;
    }

    // Prevent voting on own topic/question
    if (topic.creator_id === userInfo?.id) {
      return;
    }

    if (type === "topic") {
      if (topic.has_voted) {
        await removeSidebarTopicVote(topic.id);
      } else {
        await upvoteSidebarTopic(topic.id);
        setUniversalShareTopic({
          items: [{ topicText: topic.title, topicType: "statement", topicAction: "upvoted", upvotes: topic.votes_count || 0 }],
          speakerXHandle: (formattedXHandle || nominee?.x_handle || null)?.replace("@", "") ?? null,
        });
        setShowUniversalShare(true);
      }
    } else {
      if (topic.has_voted) {
        await removeSidebarQuestionVote(topic.id);
      } else {
        await upvoteSidebarQuestion(topic.id);
        setUniversalShareTopic({
          items: [{ topicText: topic.title, topicType: "question", topicAction: "upvoted", upvotes: topic.votes_count || 0 }],
          speakerXHandle: (formattedXHandle || nominee?.x_handle || null)?.replace("@", "") ?? null,
        });
        setShowUniversalShare(true);
      }
    }
  };

  useEffect(() => {
    if (recentVotesVisible) return;

    const target = recentVotesSectionRef.current;
    if (!target) return;

    if (typeof IntersectionObserver === "undefined") {
      setRecentVotesVisible(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setRecentVotesVisible(true);
          observer.disconnect();
        }
      },
      {
        rootMargin: "300px 0px",
        threshold: 0.01,
      }
    );

    observer.observe(target);
    return () => observer.disconnect();
  }, [recentVotesVisible]);

  // Window dimensions for confetti
  useEffect(() => {
    const updateWindowDimensions = () => {
      setWindowDimensions({
        width: window.innerWidth,
        height: Math.max(
          document.body.scrollHeight,
          document.body.offsetHeight,
          document.documentElement.clientHeight,
          document.documentElement.scrollHeight,
          document.documentElement.offsetHeight,
          window.innerHeight
        ),
      });
    };

    // Set initial dimensions
    updateWindowDimensions();

    // Add resize listener
    window.addEventListener("resize", updateWindowDimensions);

    return () => {
      window.removeEventListener("resize", updateWindowDimensions);
    };
  }, []);

  // Scroll-based active section tracking (mirrors V3PodcastPage logic).
  useEffect(() => {
    const updateActiveSection = () => {
      if (scrollIgnoreRef.current) return;
      // Activate a section only once its top has scrolled past the sticky nav
      // (roughly 47px nav + small buffer). This prevents premature highlighting.
      const refLine = 120;
      // Default to the first nav section in the admin-ordered list so that at
      // the top of the page the leftmost tab is highlighted regardless of how
      // sections are reordered. Hardcoding a specific id (e.g. "media") would
      // mismatch reordered nav and skew the progress bar.
      const navIds = navigationSectionsRef.current.map((s) => s.id);
      let bestId = navIds[0] ?? "";
      let bestTop = -Infinity;
      Object.entries(sectionRefs.current).forEach(([id, el]) => {
        if (!el || !el.offsetParent) return;
        const top = el.getBoundingClientRect().top;
        if (top <= refLine && top > bestTop) {
          bestTop = top;
          bestId = id;
        }
      });
      // Only track nav sections, not every sectionRef (e.g. "related")
      if (!navIds.includes(bestId)) return;
      if (bestId !== activeSectionRef.current) {
        activeSectionRef.current = bestId;
        setActiveSection(bestId);
      }
    };

    // rAF-based throttle so multiple scroll events within one frame
    // only trigger a single updateActiveSection call
    let rafId: number | null = null;
    const throttledUpdate = () => {
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        updateActiveSection();
        rafId = null;
      });
    };

    const desktopEl = document.querySelector("[data-app-shell-main]") as HTMLElement | null;
    const desktopContainer = desktopEl && desktopEl.clientHeight > 0 ? desktopEl : null;
    desktopContainer?.addEventListener("scroll", throttledUpdate, { passive: true });
    window.addEventListener("scroll", throttledUpdate, { passive: true, capture: true });
    updateActiveSection();
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      desktopContainer?.removeEventListener("scroll", throttledUpdate);
      window.removeEventListener("scroll", throttledUpdate, true);
    };
  }, []);

  // Scroll to section with smooth scroll + scroll-ignore guard.
  // `slow` opts into a longer custom-eased animation (used for ?f= deep links).
  // Lazy-mounted sections (LAZY_MOUNT_SECTIONS) must be fully built before we can compute
  // an accurate scroll offset -- otherwise we'd land on a collapsed placeholder. Any
  // programmatic scroll flips this on once, forcing every deferred section to mount.
  const forceMountSectionsRef = useRef(false);
  const [forceMountSections, setForceMountSections] = useState(false);
  const scrollToSectionRef = useRef<((id: string, opts?: { slow?: boolean }) => void) | null>(null);

  const scrollToSection = useCallback((sectionId: string, opts?: { slow?: boolean }) => {
    if (!forceMountSectionsRef.current) {
      forceMountSectionsRef.current = true;
      setForceMountSections(true);
      // Wait two frames so the just-mounted sections lay out, then run the real scroll.
      requestAnimationFrame(() =>
        requestAnimationFrame(() => scrollToSectionRef.current?.(sectionId, opts)),
      );
      return;
    }
    // AppShell renders {children} twice (desktop shell + mobile wrapper), so
    // every section exists in two DOM nodes — one inside a display:none
    // ancestor. The ref last-writer-wins, so sectionRefs may point to the
    // hidden copy. Pick the visible copy by querying the dual-render attribute
    // and filtering by offsetParent. Fall back to the ref / id as a safety net.
    const candidates = Array.from(
      document.querySelectorAll<HTMLElement>(`[data-section-ref-key="${sectionId}"]`),
    );
    const visible = candidates.find((c) => c.offsetParent !== null);
    const el = visible ?? sectionRefs.current[sectionId] ?? document.getElementById(sectionId);
    if (!el) return;

    const navIds = navigationSectionsRef.current.map((s) => s.id);
    if (navIds.includes(sectionId)) {
      activeSectionRef.current = sectionId;
      setActiveSection(sectionId);
    }
    const slowDuration = 1100;
    scrollIgnoreRef.current = true;
    if (scrollIgnoreTimerRef.current) clearTimeout(scrollIgnoreTimerRef.current);
    scrollIgnoreTimerRef.current = setTimeout(
      () => { scrollIgnoreRef.current = false; },
      opts?.slow ? slowDuration + 100 : 800,
    );

    if (opts?.slow) {
      // Slow (deep-link) scroll: walk up from the target to find whatever is
      // actually scrolling. Land the section ~40% down from the top so
      // there's breathing room above and below. If no scrollable ancestor
      // exists, fall back to scrollIntoView and let the browser figure it
      // out (loses custom duration but still works).
      const scroller = getScrollParent(el);
      if (!scroller) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      } else {
        const isWindow = scroller === window;
        const viewportH = isWindow ? window.innerHeight : (scroller as HTMLElement).clientHeight;
        const fromY = isWindow ? window.scrollY : (scroller as HTMLElement).scrollTop;
        const containerTop = isWindow ? 0 : (scroller as HTMLElement).getBoundingClientRect().top;
        const offsetTop = el.getBoundingClientRect().top - containerTop + fromY - viewportH * 0.4;
        animateScrollY(scroller, offsetTop, slowDuration);
      }
    } else {
      const scrollEl = document.querySelector("[data-app-shell-main]") as HTMLElement | null;
      const container = scrollEl && scrollEl.clientHeight > 0 ? scrollEl : null;
      if (container) {
        const stickyOffset = 100;
        const offsetTop = el.getBoundingClientRect().top - container.getBoundingClientRect().top + container.scrollTop - stickyOffset;
        container.scrollTo({ top: offsetTop, behavior: "smooth" });
      } else {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }
  }, []);

  /**
   * "See all backers" on the Pledges section.
   *
   * The full list already exists — it is the Supporters section's Pledging tab — so this
   * asks for that tab and scrolls, rather than building a second board in a dialog that
   * would have to keep its own privacy rule in step with the first. The nonce is what makes
   * a second press work after the reader has changed tabs themselves.
   */
  const handleSeeAllBackers = useCallback(() => {
    setSupportersFocusTab((prev) => ({ tab: "pledging", nonce: (prev?.nonce ?? 0) + 1 }));
    scrollToSection("supporters");
  }, [scrollToSection]);


  // Keep the ref pointing at the latest scrollToSection so the force-mount path above
  // can re-invoke it once the deferred sections have mounted.
  useEffect(() => {
    scrollToSectionRef.current = scrollToSection;
  }, [scrollToSection]);

  // Champion Hub: scroll the user to the share-template carousel and arm a
  // brief gold glimmer so they notice it and pick a template to share.
  const handleShareCustomTemplate = useCallback(() => {
    scrollToSection("share", { slow: true });
    setHighlightShareCarousel(true);
    if (shareGlimmerTimerRef.current) clearTimeout(shareGlimmerTimerRef.current);
    shareGlimmerTimerRef.current = setTimeout(
      () => setHighlightShareCarousel(false),
      4000,
    );
  }, [scrollToSection]);

  // ?f=<sectionId> — auto-scroll to a named section once per (path + f),
  // de-duped via a module-level Set so Strict Mode double-mounts and HMR
  // re-runs don't schedule duplicate scrolls that fight each other.
  // Waits 1200ms so async-loaded sections (topics, supporters, etc.) have
  // rendered and the offset lands correctly.
  useEffect(() => {
    if (!router.isReady) return;
    const raw = router.query.f;
    const sectionId = typeof raw === "string" ? raw : Array.isArray(raw) ? raw[0] : null;
    if (!sectionId) return;
    const validNavIds = Object.values(NAV_SECTION_MAP).map((v) => v.navId);
    if (!validNavIds.includes(sectionId)) return;
    const focusKey = `${router.asPath.split("?")[0]}::${sectionId}`;
    if (handledFocusKeys.has(focusKey)) return;
    handledFocusKeys.add(focusKey);

    const t = setTimeout(() => scrollToSection(sectionId, { slow: true }), 1200);
    return () => clearTimeout(t);
  }, [router.isReady, router.asPath, router.query.f, scrollToSection]);

  /*
   * ?engage=voice | rally — open the flow directly on arrival.
   *
   * The fan home's next actions used to deep-link with `?f=<section>`, which
   * only scrolls. A row that says "Say why it matters" should land the fan IN
   * the control, not somewhere near it (Ankit). Deduped per (path + value) the
   * same way the ?f= handler is, so Strict Mode double-mounts and HMR re-runs
   * cannot open it twice, and gated on the data the flows need — opening
   * before `nominee`/`podcast` resolve would render a modal about half a
   * pairing.
   */
  useEffect(() => {
    if (!router.isReady || !podcast || !nominee) return;
    const raw = router.query.engage;
    const value = typeof raw === "string" ? raw : Array.isArray(raw) ? raw[0] : null;
    if (value !== "voice" && value !== "rally") return;
    const key = `${router.asPath.split("?")[0]}::engage::${value}`;
    if (handledFocusKeys.has(key)) return;
    handledFocusKeys.add(key);

    if (value === "voice") {
      openAddYourVoiceRef.current?.();
      return;
    }
    engageRally.trigger({
      speaker: nominee,
      podcast,
      inviteCode: effectiveSignatureData?.invite_code,
    });
    // openAddYourVoice is read through a ref so this effect does not re-run on
    // every render that redefines it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router.isReady, router.asPath, router.query.engage, podcast, nominee]);

  // Handle petition signature success
  const handleSignSuccess = useCallback((signature: {
    id: string;
    invite_code: string;
    first_name: string;
    last_name: string;
    email: string;
    signature_number: number;
    already_signed?: boolean;
    comment?: string;
  }) => {
    // Save to localStorage for returning visitors
    if (podcast?.id && speakerXHandle) {
      try {
        localStorage.setItem(`nomination_invite_code_${podcast.id}_${speakerXHandle}`, signature.invite_code);
        localStorage.setItem(`nomination_signature_${podcast.id}_${speakerXHandle}`, JSON.stringify({
          id: signature.id,
          invite_code: signature.invite_code,
          first_name: signature.first_name,
          signature_number: signature.signature_number,
          comment: signature.comment || null,
        }));
      } catch {
        // Ignore localStorage errors
      }
    }
    setLocalInviteCode(signature.invite_code);
    setLocalSignatureData({
      id: signature.id,
      invite_code: signature.invite_code,
      first_name: signature.first_name,
      signature_number: signature.signature_number,
      comment: signature.comment || null,
    });

    // Store invite code for share modal
    setUserSignatureInviteCode(signature.invite_code);

    // First-ever signature in this browser arms the sidebar's "+ Add
    // favorites" nudge (no-op on later signs).
    armFavoritesNudgeOnFirstSign();

    // Show confetti
    setShowConfetti(true);
    setFlowStep(2); // Move to Shape step

    // Hide confetti after 3 seconds
    setTimeout(() => {
      setShowConfetti(false);
    }, 3000);

    triggerCTAFromEngagement();

    // Refresh signatures to update hasSigned state
    mutateSignatures();

    if (signature.already_signed) {
      toast.info("Welcome back!", {
        description: "You've already voted. Share it to grow the movement!",
      });
    } else {
      toast.success(signature.first_name ? `Thanks for voting, ${signature.first_name}!` : "Thanks for voting!", {
        description: signature.signature_number
          ? `You're voter #${signature.signature_number}. Now suggest what to discuss!`
          : "Now suggest what to discuss!",
      });
      // Open the post-vote flow (Comment → Pledge → Rally) — replaces the old
      // UniversalShare (Vote → Shape → Rally) modal so all entry points
      // (form Enter, Vote button click, soft-sign credentials) land on the
      // same flow. Either way the vote was already POSTed by handleSubmit
      // above, so neither branch may cast a second one: the new flow's voted
      // entry attaches the comment to the EXISTING signature, and the engage
      // fallback uses openModal rather than trigger's runPost.
      setTimeout(() => {
        if (nominee && podcast) {
          setFlowContinuation({ kind: "voted" });
        }
        // No localStorage persistence: shallow login is in-process (no auth
        // redirect) so there's no mid-flow reload to survive. A deep auth
        // flow that reloads the page later simply loses this continuation —
        // the fan lands back on the page having already voted.
      }, 1500);
    }

    // Soft login: Only authenticate if user is not already logged in with same email
    // Skip for already-logged-in users to avoid re-render that disrupts modal flow
    const alreadyLoggedInWithSameEmail = userSignedIn && userInfo?.email?.toLowerCase() === signature.email.toLowerCase();
    if (signature.email && !alreadyLoggedInWithSameEmail) {
      authenticate({
        email: signature.email,
        first_name: signature.first_name,
        last_name: signature.last_name,
      }).catch((err) => {
        console.error("Failed to soft login after signature:", err);
      });
    }
  }, [triggerCTAFromEngagement, authenticate, userSignedIn, userInfo?.email, nominee, formattedXHandle, podcast]);

  // Handle auth complete - only for direct OTP auth (social auth reloads the page)
  const handleAuthComplete = async (result?: { isNewUser?: boolean }) => {
    console.log("[GuestPage] handleAuthComplete called, result:", result);
    setShowAuthDialog(false);

    // For new OTP users, trigger onboarding by adding ?auth=otp to URL
    // The pending action will be executed after onboarding completes
    if (result?.isNewUser) {
      console.log("[GuestPage] New user detected, triggering onboarding");
      const url = new URL(window.location.href);
      url.searchParams.set("auth", "otp");
      window.history.replaceState({}, "", url.toString());
      // Dispatch event to trigger OnboardingFlow to check for auth param
      // This is needed because shallow routing doesn't always trigger useEffect immediately
      setTimeout(() => {
        window.dispatchEvent(new Event("trigger_onboarding_check"));
      }, 100);
      return;
    }

    // For existing OTP users, execute the pending action directly
    // The useEffect that watches shouldExecutePendingAction will handle the vote
    // with retry logic
    const pendingAction = getPendingAction();
    console.log("[GuestPage] Pending action in handleAuthComplete:", pendingAction);
    if (pendingAction && pendingAction.type === "vote") {
      // Small delay to ensure auth state is fully updated before setting the flag
      console.log("[GuestPage] Setting flag to execute pending vote action");
      setTimeout(() => {
        setShouldExecutePendingAction(true);
      }, 300);
    } else if (pendingAction && pendingAction.type === "related_vote") {
      // Execute the related vote action directly
      console.log("[GuestPage] Executing related_vote pending action");
      setTimeout(async () => {
        await executeRelatedVotePendingAction(pendingAction);
      }, 300);
    }
  };

  // Execute a related_vote pending action
  const executeRelatedVotePendingAction = async (pendingAction: PendingAction) => {
    if (!pendingAction.nominationId) return;

    setRelatedVotingId(pendingAction.nominationId);
    try {
      const accessToken = await getFEAccessToken();
      // Normalize x_handle (remove @ prefix for URL)
      const normalizedHandle = pendingAction.xHandle.replace(/^@/, "").toLowerCase();

      // Use signatures API instead of nomination-votes
      const response = await fetch(
        `/api/v2/podcasts/${pendingAction.podcastId}/nominations/${normalizedHandle}/signatures`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(accessToken && { "Authorization": `Bearer ${accessToken}` }),
          },
          body: JSON.stringify({
            email: userInfo?.email || "",
            first_name: userInfo?.first_name || userInfo?.email?.split("@")[0] || "Anonymous",
            last_name: userInfo?.last_name || "",
          }),
        }
      );

      clearPendingAction();

      if (!response.ok) {
        const errorData = await response.json();
        toast.error("Failed to vote", {
          description: errorData.message || errorData.error || "Please try again",
        });
        return;
      }

      // Navigate to the nomination page after successful vote
      if (pendingAction.redirectUrl) {
        router.push(pendingAction.redirectUrl);
      }
    } catch (error) {
      console.error("Related vote failed:", error);
      toast.error("Failed to vote. Please try again.");
      clearPendingAction();
    } finally {
      setRelatedVotingId(null);
    }
  };

  // Check for pending action after page load (for social auth redirects)
  // This executes after auth and onboarding (if needed) are complete
  // Handle pending related_vote actions (for voting on other nominations)
  useEffect(() => {
    // Only check when user is signed in and auth state is loaded
    if (!isLoaded || !userSignedIn || !userInfo?.id) {
      return;
    }

    const pendingAction = getPendingAction();
    if (!pendingAction) {
      return;
    }

    // Check if onboarding is in progress (has ?auth param)
    const urlParams = new URLSearchParams(window.location.search);
    const hasAuthParam = urlParams.has("auth");

    if (hasAuthParam) {
      // Onboarding is in progress, don't execute yet
      return;
    }

    // Handle related_vote actions - these are for different nominations
    if (pendingAction.type === "related_vote") {
      executeRelatedVotePendingAction(pendingAction);
      return;
    }

    // Note: Main page signing is handled by NominationSignForm, not pending actions
    // Clear any stale vote pending actions for this page
    if (pendingAction.type === "vote") {
      clearPendingAction();
    }
  }, [isLoaded, userSignedIn, userInfo?.id, podcast?.id, formattedXHandle]);

  // Listen for onboarding_complete event to execute related_vote pending actions
  useEffect(() => {
    const handleOnboardingComplete = () => {
      const pendingAction = getPendingAction();
      if (!pendingAction) return;

      // Handle related_vote actions - these are for different nominations
      if (pendingAction.type === "related_vote") {
        executeRelatedVotePendingAction(pendingAction);
        return;
      }

      // Clear stale vote pending actions (signing is now handled by form)
      if (pendingAction.type === "vote") {
        clearPendingAction();
      }
    };

    window.addEventListener("onboarding_complete", handleOnboardingComplete);
    return () => {
      window.removeEventListener("onboarding_complete", handleOnboardingComplete);
    };
  }, []);

  const handleAskQuestion = () => {
    if (!newQuestion.trim()) return;
    setNewQuestion("");
    setFlowStep(3);
    toast.success("Question submitted!", {
      description: "We'll highlight it for hosts and supporters.",
    });
  };

  /**
   * Every "share this nomination" control on the page, now on the NEW flow.
   *
   * This used to open UniversalShare's rally step (`shareNominee`), so the page
   * had two rally experiences side by side: `onShareClick` already went through
   * `engageRally` while `onShareNominationClick` and the hero/sticky `onShare`
   * still opened the legacy modal — same act, two different decks, and only one
   * of them carries the nomination's own admin-uploaded cards. Ankit's call,
   * 2026-09-04: the legacy modal is deprecated in favour of the full-screen
   * flow, so this is the swap that retires it for the nomination-rally case.
   *
   * Changing the BODY rather than the four call sites is deliberate — they all
   * hand this straight to a child as `onShare`/`onShareNominationClick`, so one
   * edit moves every one of them and none of them has to know about intents.
   *
   * THE DROPPED ARGUMENT IS NOT A REGRESSION. The old signature took
   * `{ boostedAmountCents }` and threaded it into the legacy VoteResult so the
   * rally step could draw a BOOSTED card. Nothing ever passed it — verified
   * repo-wide, the only writes are this function's own — so the boost card it
   * fed was unreachable. The new flow mints a backer slide from a COMMITTED
   * boost instead (`BackingFacts`), which is the honest source.
   */
  const handleShare = () => {
    if (!podcast || !nominee) return;
    engageRally.trigger({
      speaker: nominee,
      podcast,
      inviteCode: effectiveSignatureData?.invite_code,
    });
  };

  /**
   * Open the boost takeover (t123): the nominate flow's boost entry, reached
   * through the ONE engage seam exactly as the pledge is. The backing row, the
   * section nav's Zap and the rail card all call this, so none of them knows
   * about intents — and none of them gates on `hasSigned` any more: the
   * takeover collects the vote's own fields when it holds no identity and WRITES
   * THE VOTE at its Continue, before checkout, so a fan who has never voted can
   * boost from any of these controls.
   */
  const handleOpenBoost = useCallback(() => {
    if (!podcast || !nominee) return;

    engageGlobal.open({
      intent: ENGAGE_INTENTS.BOOST,
      initialSpeaker: {
        id: nominee.id ?? resolvedNominee.id ?? undefined,
        slug: resolvedNominee.slug ?? nominee.slug ?? undefined,
        x_handle: formattedXHandle || nominee.x_handle || undefined,
        first_name: nominee.first_name ?? undefined,
        last_name: nominee.last_name ?? undefined,
        image_url: nominee.image_url ?? undefined,
      },
      initialPodcast: {
        id: podcast.id,
        name: podcast.name ?? undefined,
        slug: podcast.slug ?? undefined,
        image_url: podcast.image_url ?? undefined,
      },
    });
  }, [podcast, nominee, resolvedNominee, formattedXHandle, engageGlobal]);

  // Opens the nominate flow's "voice" entry at the comment step, branded
  // "Add Your Voice" (voiceFlow drives its own local <NominateModal> mount
  // below, keyed by lockedView). `lockedView` (when set) skips the
  // record/comment chooser screen.
  const openAddYourVoice = (lockedView?: "record" | "comment") => {
    if (!podcast || !nominee) return;
    const handle = (formattedXHandle || nominee.x_handle || "").replace("@", "");
    if (!handle) return;
    setVoiceFlow({ lockedView: lockedView ?? null });
  };

  openAddYourVoiceRef.current = openAddYourVoice;

  const handleOpenCommentFlow = () => openAddYourVoice();
  const handleOpenRecordFlow = () => openAddYourVoice("record");
  /**
   * The voted card's write icon (v3(c)) locks the flow to the WRITE tab, where
   * `handleOpenCommentFlow` leaves the record/write chooser in place. Both are real states of
   * the same entry, and the icon promises one of them by name, so it asks for that one.
   */
  const handleOpenWriteFlow = () => openAddYourVoice("comment");

  // Handle vote click for related nominations (More voices / Where else should)
  const handleRelatedNominationVote = async (nomination: NominationCardData) => {
    if (!userSignedIn) {
      // Store pending action with nomination data for post-auth execution
      storePendingAction({
        type: "related_vote",
        podcastId: nomination.podcastId,
        xHandle: nomination.speakerHandle,
        redirectUrl: nomination.href,
        nominationId: nomination.id,
        timestamp: Date.now(),
      });
      setAuthAction("vote");
      setShowAuthDialog(true);
      return;
    }

    setRelatedVotingId(nomination.id);
    try {
      const accessToken = await getFEAccessToken();
      // Normalize x_handle (remove @ prefix for URL)
      const normalizedHandle = nomination.speakerHandle.replace(/^@/, "").toLowerCase();

      // Use signatures API instead of nomination-votes
      const response = await fetch(
        `/api/v2/podcasts/${nomination.podcastId}/nominations/${normalizedHandle}/signatures`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(accessToken && { "Authorization": `Bearer ${accessToken}` }),
          },
          body: JSON.stringify({
            email: userInfo?.email || "",
            first_name: userInfo?.first_name || userInfo?.email?.split("@")[0] || "Anonymous",
            last_name: userInfo?.last_name || "",
          }),
        }
      );

      if (!response.ok) {
        const errorData = await response.json();
        toast.error("Failed to vote", {
          description: errorData.message || errorData.error || "Please try again",
        });
        return;
      }

      // Navigate to the nomination page after successful vote
      router.push(nomination.href);
    } catch (error) {
      console.error("Vote failed:", error);
      toast.error("Failed to vote. Please try again.");
    } finally {
      setRelatedVotingId(null);
    }
  };

  /**
   * Open the pledge takeover: Track A's fourth `FlowEntry`, reached through the ONE engage
   * seam rather than a second door. The section and the rail card both call this, so neither
   * of them knows about intents.
   */
  const handleOpenPledge = useCallback(() => {
    if (!podcast || !nominee) return;

    engageGlobal.open({
      intent: ENGAGE_INTENTS.PLEDGE,
      initialSpeaker: {
        id: nominee.id ?? resolvedNominee.id ?? undefined,
        slug: resolvedNominee.slug ?? nominee.slug ?? undefined,
        x_handle: formattedXHandle || nominee.x_handle || undefined,
        first_name: nominee.first_name ?? undefined,
        last_name: nominee.last_name ?? undefined,
        image_url: nominee.image_url ?? undefined,
      },
      initialPodcast: {
        id: podcast.id,
        name: podcast.name ?? undefined,
        slug: podcast.slug ?? undefined,
        image_url: podcast.image_url ?? undefined,
      },
    });
  }, [podcast, nominee, resolvedNominee, formattedXHandle, engageGlobal]);

  /**
   * IS THERE A PLEDGE TAKEOVER TO OPEN AT ALL?
   *
   * The show has to be taking pledges AND the cutover flag has to be on, because with the
   * flag off `ENGAGE_INTENTS.PLEDGE` does not reach the nominate flow and the old modal has
   * no pledge step in it -- a rendered Pledge control would open the wrong journey (the
   * button-lies defect P5-R4 names). Every pledge affordance on this page reads this ONE
   * value: the section, the rail card, the sign form's backing row, the voted card's backing
   * row, and the nav coin. One answer, so five controls cannot disagree about whether
   * pledging is available.
   *
   * AR-1 is why nothing here consults `hasSigned` any more. The takeover collects the vote's
   * own fields when it holds no identity and WRITES THE VOTE at its submission, before it
   * prepares the pledge, so a fan who has never voted can pledge from any of these controls
   * and the server's has-voted gate is satisfied rather than worked around. The vote-first
   * alias this replaced (`handlePledgeVoteFirst`) pointed at exactly the same handler, which
   * is what made its two "vote first" sentences false rather than merely redundant.
   */
  const pledgeCtaReady = Boolean(
    pledgeEnabledForPage && podcast?.id && nomineeProfileId
  );

  /**
   * RALLY FROM THE FAN'S OWN POSITION (item 29).
   *
   * Clicking "You are voter #13" opens the share step with a card carrying
   * that number.
   */
  const handleVoterNumberRally = useCallback(
    (voterNumber: number) => {
      if (!nominee || !podcast) return;
      setFlowContinuation({ kind: "voter-rally", voterNumber });
    },
    [nominee, podcast]
  );

  /**
   * IS THE SHOW TAKING BOOSTS? The ONE answer every boost affordance on this page
   * reads: the backing row on both cards, the section nav's Zap and the rail card.
   * `boost_enabled` is on unless an admin turned it off (`boostEnabledFor`), and
   * nothing here consults `hasSigned` any more (t123) — the takeover writes the
   * vote itself. Keyed on the nominee's profile id OR handle, since the boost row
   * resolves either and an X-less nominee carries only the id.
   */
  const boostConfigured = boostEnabledFor(localPodcastPageConfig, podcast?.page_config);
  const boostEnabledForPage = Boolean(
    podcast?.id && (nomineeProfileId || speakerXHandle) && boostConfigured
  );

  // Handle "Take the next step" — open the engage modal seeded with this
  // (guest, podcast) pair and jump straight to the rally step. Replaces the
  // old navigation into /podcasts/nominate with a `step=rally` query param.
  const handleTakeNextStep = useCallback(() => {
    if (!podcast || !nominee) return;

    engageGlobal.open({
      intent: ENGAGE_INTENTS.START_CAMPAIGN,
      deferAuthUntilSubmit: true,
      startStep: "rally",
      initialSpeaker: {
        id: nominee.id ?? resolvedNominee.id ?? undefined,
        // resolvedNominee is the authoritative slug-first identity from gSSP;
        // the cached nomination row's slug is the fallback.
        slug: resolvedNominee.slug ?? nominee.slug ?? undefined,
        x_handle: formattedXHandle || nominee.x_handle || undefined,
        first_name: nominee.first_name ?? undefined,
        last_name: nominee.last_name ?? undefined,
        image_url: nominee.image_url ?? undefined,
      },
      initialPodcast: {
        id: podcast.id,
        name: podcast.name,
        slug: podcast.slug,
        image_url: podcast.image_url,
      } as any,
      // Thread the voter's invite code so the rally step's share links carry
      // ?ref= and the BOOSTED card (keyed by this code) can render — same as
      // the universal share modal on this page.
      inviteCode: effectiveSignatureData?.invite_code,
    });
  }, [podcast, nominee, resolvedNominee, formattedXHandle, engageGlobal, effectiveSignatureData?.invite_code]);

  // Handle shape click - scroll to the shape section
  const handleShapeClick = useCallback(() => {
    const element = document.getElementById("shape");
    if (element) {
      // Use scrollIntoView which respects scroll-mt-[160px] CSS class
      element.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, []);
  
  const handleSeedWhyThisMatters = useCallback(async () => {
    if (!podcast?.id || !formattedXHandle) return;
    if (isGeneratingWhyThisMatters) return;

    setIsGeneratingWhyThisMatters(true);
    try {
      const accessToken = await getFEAccessToken();
      if (!accessToken) {
        toast.error("Authentication required");
        return;
      }

      const res = await fetch("/api/v2/admin/why-this-matters/generate", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          podcast_id: podcast.id,
          x_handle: formattedXHandle,
          // Empty state (Add Context button) implies no existing content,
          // but pass force_regenerate=true so admins can re-seed deliberately
          // even if stale metadata lingers.
          force_regenerate: true,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || data?.success === false) {
        toast.error(data?.message || data?.error || "Failed to seed with AI");
        return;
      }

      const generated = data?.data?.why_this_matters as string | undefined;
      if (generated) {
        setLocalWhyThisMatters(generated);
        toast.success("Seeded with AI");
      } else {
        toast.error("AI returned no content");
      }
    } catch (err) {
      console.error("Seed with AI failed:", err);
      toast.error("Failed to seed with AI");
    } finally {
      setIsGeneratingWhyThisMatters(false);
    }
  }, [podcast?.id, formattedXHandle, isGeneratingWhyThisMatters]);

  // Helper function to convert UUID string to number for component compatibility
  const uuidToNumber = (uuid: string): number => {
    // Simple hash: take first 8 chars and convert to int
    return parseInt(uuid.replace(/-/g, "").substring(0, 8), 16);
  };

  // Transform real topics data to match component interface
  const transformedRealTopics = (realTopicsData || []).map((topic) => {
    const validImageUrl = getProxiedImageUrl(topic.creator?.image_url, {
      fallback: "/images/fallback.png",
      useProxy: false
    });
    
    return {
      id: uuidToNumber(topic.id),
      label: topic.title,
      votes: topic.votes_count || 0,
      color: "amber" as const,
      icon: "pulse" as const,
      suggestedBy: {
        name: topic.creator ? generateDisplayName(topic.creator) : "Anonymous",
        handle: topic.creator?.x_handle || "@anonymous",
        avatar: validImageUrl,
        isCelebrity: false,
        time: "recently",
      },
      supporters: [], // Can be expanded later if needed
    };
  });

  // Transform real questions data to match component interface
  const transformedRealQuestions = (realQuestionsData || []).map((question) => {
    const validImageUrl = getProxiedImageUrl(question.creator?.image_url, {
      fallback: "/images/fallback.png",
      useProxy: false
    });
    
    return {
      id: uuidToNumber(question.id),
      question: question.title,
      votes: question.votes_count || 0,
      askedBy: {
        name: question.creator ? generateDisplayName(question.creator) : "Anonymous",
        handle: question.creator?.x_handle || "@anonymous",
        avatar: validImageUrl,
        isCelebrity: false,
      },
      replies: question.comments_count || 0,
      time: "recently",
    };
  });

  // Get questions and topics - use only real data from database
  const questions = transformedRealQuestions;
  const badgeTopics = transformedRealTopics;

  const topSidebarTopics = useMemo(
    () =>
      [...(realTopicsData || [])]
        .sort((a, b) => (b.votes_count || 0) - (a.votes_count || 0))
        .slice(0, 5),
    [realTopicsData]
  );

  const topSidebarQuestions = useMemo(
    () =>
      [...(realQuestionsData || [])]
        .sort((a, b) => (b.votes_count || 0) - (a.votes_count || 0))
        .slice(0, 4),
    [realQuestionsData]
  );

  const shapeDiscussionTopicData = useMemo(
    () => ({
      statements: realTopicsData || [],
      questions: realQuestionsData || [],
      isLoadingStatements: isLoadingTopics,
      isLoadingQuestions,
      isVoting: isVotingSidebarTopic || isVotingSidebarQuestion,
      handlers: {
        upvoteTopic: upvoteSidebarTopic,
        removeVote: removeSidebarTopicVote,
        upvoteQuestion: upvoteSidebarQuestion,
        removeQuestionVote: removeSidebarQuestionVote,
        editTopic: editSidebarTopic,
        deleteTopic: deleteSidebarTopic,
        editQuestion: editSidebarQuestion,
        deleteQuestion: deleteSidebarQuestion,
        mutateStatements: mutateSidebarTopics,
        mutateQuestions: mutateSidebarQuestions,
      },
    }),
    [
      realTopicsData,
      realQuestionsData,
      isLoadingTopics,
      isLoadingQuestions,
      isVotingSidebarTopic,
      isVotingSidebarQuestion,
      upvoteSidebarTopic,
      removeSidebarTopicVote,
      upvoteSidebarQuestion,
      removeSidebarQuestionVote,
      editSidebarTopic,
      deleteSidebarTopic,
      editSidebarQuestion,
      deleteSidebarQuestion,
      mutateSidebarTopics,
      mutateSidebarQuestions,
    ]
  );

  // Activity feed — votes + topics for this specific guest nomination.
  // Profile-id scoping first (X-less nominees have no handle — with only the
  // handle option, X-less pages fetched UNSCOPED podcast-wide activity and
  // replaced the guest-scoped SSR feed with other guests' rows).
  // Same constant this page's getServerSideProps assembles `ssrActivities` with
  // — it is part of the activity cache key, and it used to be 50 here against
  // an SSR-side 30, so the client immediately re-fetched a 50-row feed to
  // render a marquee that loops whatever it is given.
  const { activities: rawActivities } = usePodcastActivity({
    podcastId: podcast?.id ?? "",
    // Same number the SSR seed used (ssrIsMobile threaded from getServerSideProps,
    // not re-derived via matchMedia) — the query key includes this limit, so
    // disagreeing with the server's choice here would split the cache entry.
    limit: resolveDeviceLimit(NOMINATION_PAGE_LIMITS.activityFeed, ssrIsMobile),
    speakerProfileId: nomineeProfileId || undefined,
    speakerXHandle: formattedXHandle || undefined,
    enabled: showActivityChironClient,
    initialData: ssrActivities,
  });
  const chironActivities = useMemo(() => {
    const mapped = mapActivityToV3Activity(
      rawActivities.filter((a) => a.type === "vote" || a.type === "topic" || a.type === "question")
    );
    // Inject boost activity client-side so boosters appear in the feed with a
    // blue ring + "Boosted" pill.
    //
    // APPENDED, not prepended: `mapped` (votes/topics/questions) is SSR-seeded and
    // already on screen — and already animating — by the time this runs. Boosts and
    // pledges only resolve after a client round trip (RLS blocks the anon SSR client
    // from `podcast_pledges`/boost reads — see useNominationPledgeActivity's docstring),
    // so on every cold load they start as `[]` and pop in a beat later. `V3ActivityFeed`
    // lays these out in a flex row and measures its width for the marquee's CSS
    // duration; prepending a newly-arrived group of chips shoves every already-visible
    // chip sideways by that group's width — a jump the whole nomination-page SSR pass
    // exists to eliminate. Appending only extends the row, so nothing already on
    // screen moves. (Was prepended for prominence — the marquee loops infinitely, so
    // boosts/pledges still surface, just not guaranteed first.)
    const guestName = nominee ? generateDisplayName(nominee) : (formattedXHandle || "this guest");
    const boostActivities: V3Activity[] = (boostList ?? []).map((b) => ({
      id: `boost-${b.id}`,
      type: "pledge",
      boosted: true,
      actor: { name: b.display_name || "Supporter", handle: "", avatar: b.avatar_url ?? "" },
      target: guestName,
      createdAt: b.paid_at ?? new Date().toISOString(),
      // The value the ticker states on hover. Its own field, never
      // `pledgeAmountCents` — one amount for two kinds of money is how a boost
      // and a pledge become the same row.
      boostAmountCents: b.amount_cents,
    }));
    // Real pledge rows, alongside the boosts. Same discriminator: `boosted` is
    // ABSENT here, so the feed reaches ACTIVITY_CONFIG.pledge's gold "pledged"
    // rather than BOOST_CONFIG's blue "boosted". BOTH sites get these rows or the
    // modal and the marquee disagree about what happened on this nomination.
    const pledgeRows: V3Activity[] = pledgeActivity.map((p) => ({
      id: `pledge-${p.pledge_id}`,
      type: "pledge",
      actor: { name: p.display_name || "A backer", handle: "", avatar: p.avatar_url ?? "" },
      target: guestName,
      createdAt: p.created_at,
      pledgeAmountCents: Number(p.total_amount_cents) || 0,
    }));
    return [...mapped, ...pledgeRows, ...boostActivities];
  }, [rawActivities, boostList, pledgeActivity, nominee, formattedXHandle]);

  /*
   * THE CHAMPION HUB + PROGRESS BANNER. One open state for both entry points (the rail card
   * and the banner), and one action input, so the banner's checkmarks and the Hub's can never
   * disagree. Every handler below is the one the page's own control for that act already
   * calls: the Hub is a directory of the page's acts, never a second door.
   */
  const [championHubOpen, setChampionHubOpen] = useState(false);
  const openChampionHub = useCallback(
    (surface: ChampionHubSurface) => {
      if (podcast?.id) trackChampionHubOpen(surface, podcast.id);
      setChampionHubOpen(true);
    },
    [podcast?.id],
  );

  const sectionRenders = useCallback(
    (id: string) => resolvedSections.some((s) => s.id === id && s.visible),
    [resolvedSections],
  );
  const championActionInput = useMemo<ChampionActionInput>(
    () => ({
      hasVoted: hasSigned,
      hasComment: !!effectiveSignatureData?.comment,
      hasBoosted: myBoostCents > 0,
      boostAvailable: boostEnabledForPage,
      // This route's hub has no pledge handler, so pledging stays "coming soon" here.
      pledgeAvailable: false,
      cardsAvailable: sectionRenders("share"),
      questionsAvailable: sectionRenders("shape"),
      highlightsAvailable: sectionRenders("voices"),
    }),
    [
      hasSigned,
      effectiveSignatureData?.comment,
      myBoostCents,
      boostEnabledForPage,
      sectionRenders,
    ],
  );

  // The goal is the sign card's own (getFOMOMilestone over the live count), so the Hub, the
  // banner and the card beside them name the same next milestone.
  const championVoteCount = totalSignatures || fallbackSignaturesCount || signerStats?.total_signatures || 0;
  const championMilestone = getFOMOMilestone(championVoteCount);
  const championHubData: ChampionHubData | null =
    podcast && nominee
      ? {
          podcast,
          nomineeIdentifier:
            resolvedNominee.slug || nominee.slug || formattedXHandle?.replace(/^@/, "") || "",
          nomineeSlug: resolvedNominee.slug ?? nominee.slug ?? undefined,
          nomineeXHandle: formattedXHandle?.replace(/^@/, "") || undefined,
          nomineeProfileId: nomineeProfileId || undefined,
          speakerName: generateDisplayName(nominee) || formattedXHandle || "this guest",
          speakerImageUrl: nominee.image_url ?? null,
          speakerFirstName:
            nominee.first_name?.trim() || generateDisplayName(nominee) || formattedXHandle || "this guest",
          inviteCode: effectiveSignatureData?.invite_code || undefined,
          voteCount: championVoteCount,
          voterNumber:
            signerStats?.signature_number || effectiveSignatureData?.signature_number || 0,
          votesSinceYou: hasSigned ? signerStats?.signatures_since ?? 0 : 0,
          viewsFromShares: hasSigned ? signerStats?.views_from_shares ?? 0 : 0,
          nextMilestone: championMilestone,
          votesToMilestone: Math.max(0, championMilestone - championVoteCount),
          boostCents: myBoostCents,
          actionInput: championActionInput,
        }
      : null;

  // The supporters list inside the vote card (both mounts): the rail's sort control and
  // `supporterRows` for it, so no extra read. "See all" scrolls to the Supporters section.
  const recentVotesNode = (
    <RecentVotesList
      rows={supporterRows}
      sort={supporterSort}
      onSortChange={setSupporterSort}
      showBackers={pledgeEnabledForPage}
      totalCount={totalSignatures || fallbackSignaturesCount || 0}
      onSeeAll={() => scrollToSection("supporters", { slow: true })}
    />
  );

  const championHubHandlers: ChampionHubHandlers = {
    onVote: () => {
      if (nominee && podcast) engageQuickVote.trigger({ speaker: nominee, podcast });
    },
    onShare: handleShare,
    onVoice: () => openAddYourVoice(),
    onQuestion: () => scrollToSection("shape", { slow: true }),
    onHighlight: () => scrollToSection("media", { slow: true }),
    onBoost: boostEnabledForPage ? handleOpenBoost : undefined,
    onCard: handleShareCustomTemplate,
  };

  /*
   * THE LANDING WELCOME (Brian, 2026-09-28). One decision per page load, taken once auth and
   * the viewer's own signature have had a moment to arrive, so a returning voter is never
   * greeted as a newcomer. welcomeLogic.ts owns every rule; this block only gathers what they
   * read and hands the modal the page's own handlers (the same ones the Champion Hub uses).
   */
  const welcomeKey = podcast?.id && nomineeCacheKey ? welcomeSeenKey(podcast.id, nomineeCacheKey) : null;
  const [welcomeSource, setWelcomeSource] = useState<WelcomeSource | null>(null);
  // Which design: half of visitors see DJ the Zeitgeist, half the classic, each keeping theirs.
  // ?welcome=2 / ?welcome=1 force one for review. Set when the gate opens, before the modal.
  const [welcomeVariant, setWelcomeVariant] = useState<WelcomeVariant>("classic");
  const [welcomeOpen, setWelcomeOpen] = useState(false);
  const welcomeDecidedRef = useRef(false);
  const welcomeShownRef = useRef(false);
  const welcomeInteractedRef = useRef(false);
  // The URL as the visitor landed on it. The bridge modal strips ?from= right after mount, and
  // the gate must still see that this arrival already opens something.
  const welcomeLandingRef = useRef<{ query: Record<string, string | string[] | undefined>; hash: string } | null>(null);
  const welcomeInviter = useNominationInviter(
    podcast?.id,
    nomineeCacheKey,
    referrerCodeStr,
    !!referrerCodeStr && !hasSigned,
  );
  const welcomeLatestRef = useRef({
    hasSigned,
    isAdmin,
    bridgeOpen: showBridgeModal,
    voteCount: championVoteCount,
    podcastId: podcast?.id ?? "",
    hasInviter: false,
  });
  welcomeLatestRef.current = {
    hasSigned,
    isAdmin,
    bridgeOpen: showBridgeModal,
    voteCount: championVoteCount,
    podcastId: podcast?.id ?? "",
    hasInviter: !!welcomeInviter.data,
  };

  useEffect(() => {
    if (router.isReady && !welcomeLandingRef.current) {
      welcomeLandingRef.current = { query: { ...router.query }, hash: window.location.hash };
    }
  }, [router.isReady, router.query]);

  // Someone who is already clicking or typing is using the page; a modal would interrupt them.
  useEffect(() => {
    const mark = () => {
      welcomeInteractedRef.current = true;
    };
    window.addEventListener("pointerdown", mark, true);
    window.addEventListener("keydown", mark, true);
    return () => {
      window.removeEventListener("pointerdown", mark, true);
      window.removeEventListener("keydown", mark, true);
    };
  }, []);

  useEffect(() => {
    if (welcomeDecidedRef.current || !router.isReady || !isLoaded || !welcomeKey) return;
    const timer = window.setTimeout(() => {
      if (welcomeDecidedRef.current) return;
      welcomeDecidedRef.current = true;
      const landing = welcomeLandingRef.current ?? { query: {}, hash: "" };
      const seen = readSeen(welcomeKey);
      const pending = peekPendingFlow();
      const latest = welcomeLatestRef.current;
      const source = welcomeGate({
        query: landing.query,
        hash: landing.hash,
        hasVoted: latest.hasSigned,
        isAdmin: latest.isAdmin,
        seenBefore: seen.before,
        seenThisSession: seen.session,
        pendingFlow: !!pending && pending.path === window.location.pathname,
      });
      if (!source) return;
      // Never stack on another takeover.
      if (latest.bridgeOpen || isNominateFlowOpen() || document.querySelector("[role=dialog]")) return;
      if (source !== "forced" && welcomeInteractedRef.current) return;
      const design = welcomeVariantFor(landing.query, readWelcomeVariant(), Math.random());
      if (design.remember) storeWelcomeVariant(design.variant);
      setWelcomeVariant(design.variant);
      setWelcomeSource(source);
    }, WELCOME_SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [router.isReady, isLoaded, welcomeKey]);

  // A shared link waits a beat for "Maya invited you", then opens either way.
  const welcomeInviterPending = welcomeInviter.fetchStatus === "fetching";
  useEffect(() => {
    if (!welcomeSource || welcomeShownRef.current || !welcomeKey) return;
    const open = () => {
      if (welcomeShownRef.current) return;
      const latest = welcomeLatestRef.current;
      if (latest.hasSigned && welcomeSource !== "forced") return;
      welcomeShownRef.current = true;
      markSeen(welcomeKey, Date.now());
      setWelcomeOpen(true);
      trackWelcomeView({
        source: welcomeSource,
        stage: welcomeStageFor(latest.voteCount),
        variant: welcomeVariant,
        podcastId: latest.podcastId,
        voteCount: latest.voteCount,
        hasInviter: latest.hasInviter,
      });
    };
    if (welcomeSource === "ref" && welcomeInviterPending) {
      const timer = window.setTimeout(open, WELCOME_INVITER_WAIT_MS);
      return () => window.clearTimeout(timer);
    }
    open();
  }, [welcomeSource, welcomeVariant, welcomeInviterPending, welcomeKey]);

  // A signature that lands late (a slow check for a returning voter) closes it.
  useEffect(() => {
    if (hasSigned && welcomeOpen && welcomeSource !== "forced") setWelcomeOpen(false);
  }, [hasSigned, welcomeOpen, welcomeSource]);

  const welcomeModel = useMemo(() => {
    if (!welcomeSource || !podcast || !nominee || !championHubData) return null;
    return buildWelcome({
      speakerName: championHubData.speakerName,
      speakerFirstName: championHubData.speakerFirstName,
      podcastName: podcast.name,
      voteCount: championVoteCount,
      milestone: championMilestone,
      questionsCount: questionsPagination?.total_count ?? ssrQuestionsCount ?? null,
      topicsCount: topicsPagination?.total_count ?? ssrTopicsCount ?? null,
      askAvailable: sectionRenders("shape"),
      activities: chironActivities,
      pageViews: typeof pageViewsCount === "number" ? pageViewsCount : null,
      inviter: welcomeInviter.data ?? null,
      nowMs: Date.now(),
    });
  }, [
    welcomeSource,
    podcast,
    nominee,
    championHubData,
    sectionRenders,
    championVoteCount,
    championMilestone,
    questionsPagination?.total_count,
    ssrQuestionsCount,
    topicsPagination?.total_count,
    ssrTopicsCount,
    chironActivities,
    pageViewsCount,
    welcomeInviter.data,
  ]);

  // Transform otherNominees into NominationCardData format for "More voices on [podcast]"
  const realMoreVoicesOnPodcast = useMemo(() => {
    if (!podcast || !otherNominees || otherNominees.length === 0) return [];

    return otherNominees
      .slice(0, 3)
      .map((nom): NominationCardData | null => {
        // Slug-first guest URL; null for X-less rows with no slug (drop them
        // rather than emit /podcasts/<slug>/guests/ with an empty segment).
        const href = generateGuestPath(podcast.slug, { slug: nom.nominee?.slug, x_handle: nom.x_handle });
        if (!href) return null;

        const nomineeName = nom.nominee ? generateDisplayName(nom.nominee) : extractNameFromXHandle(nom.x_handle || "");
        // Use getProxiedImageUrl to validate image URLs
        const nomineeImage = getProxiedImageUrl(nom.nominee?.image_url, {
          fallback: "/placeholder-avatar.jpg",
          useProxy: false
        });

        const podcastImage = getProxiedImageUrl(podcast.image_url, {
          fallback: "/placeholder-podcast.jpg",
          useProxy: false
        });

        const speakerHandle = (nom.x_handle || "").replace("@", "");

        return {
          id: `${podcast.id}-${nom.x_handle}`,
          speakerName: nomineeName,
          speakerImage: nomineeImage,
          podcastName: podcast.name,
          podcastImage: podcastImage,
          podcastId: podcast.id,
          speakerHandle: speakerHandle,
          description: `Help bring ${nomineeName} to ${podcast.name}`,
          votes: nom.votes_count || 0,
          href,
        };
      })
      .filter((card): card is NominationCardData => card !== null);
  }, [otherNominees, podcast]);

  // "Where else should {speaker} appear?" — the guest's real other nominations,
  // sourced from crossPodcastVotes (one row per podcast, votes_count for this
  // guest). Excludes the current podcast, sorted most-voted first, top 3. Each
  // card shows that exact (guest × podcast) vote count.
  const realWhereElseShouldAppear = useMemo(() => {
    if (!nominee || !podcast || !crossPodcastVotes || crossPodcastVotes.length === 0) return [];

    const nomineeName = generateDisplayName(nominee);
    // Use getProxiedImageUrl to validate image URLs
    const nomineeImage = getProxiedImageUrl(nominee.image_url, {
      fallback: "/placeholder-avatar.jpg",
      useProxy: false
    });

    const speakerHandle = (formattedXHandle || "").replace("@", "").toLowerCase();

    return crossPodcastVotes
      .filter((nom) => nom.podcast && nom.podcast_id !== podcast.id)
      .sort((a, b) => (b.votes_count ?? 0) - (a.votes_count ?? 0))
      .slice(0, 3)
      .map((nom): NominationCardData => {
        const pod = nom.podcast as PodcastBase;
        // Proxy podcast artwork — these URLs come raw from the RPC and can be
        // untrusted hosts (e.g. files.hubhopper.com) that next/image rejects.
        const podcastImage = getProxiedImageUrl(pod.image_url, {
          fallback: "/placeholder-podcast.jpg",
        });

        return {
          id: `${pod.id}-${formattedXHandle}`,
          speakerName: nomineeName,
          speakerImage: nomineeImage,
          podcastName: pod.name,
          podcastImage: podcastImage,
          podcastId: pod.id,
          speakerHandle: speakerHandle,
          description: `Vote to see ${nomineeName} on ${pod.name}`,
          votes: nom.votes_count ?? 0,
          href: `/podcasts/${pod.slug}/guests/${speakerHandle}`,
        };
      });
  }, [crossPodcastVotes, nominee, formattedXHandle, podcast]);

  // Get nomination creation date from earliest signature
  const nominationCreatedAt = useMemo(() => {
    if (!signatures || signatures.length === 0) return null;

    const sortedSignatures = [...signatures].sort((a, b) =>
      new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
    );

    return sortedSignatures[0].created_at;
  }, [signatures]);

  // Bridge modal derived data
  const bridgeModalVoters = useMemo(() => {
    if (!signatures || signatures.length === 0) return [] as UserIdentity[];
    return signatures
      .filter((s) => s.is_public)
      .slice(0, 5)
      .map<UserIdentity>((s) => ({
        id: s.signer_id ?? undefined,
        first_name: s.first_name || undefined,
        last_name: s.last_name || undefined,
        image_url: s.signer?.avatar_url || undefined,
      }));
  }, [signatures]);

  // Format date as "Month Day, Year"
  const formattedCreationDate = useMemo(() => {
    if (!nominationCreatedAt) return null;
    
    const date = new Date(nominationCreatedAt);
    return date.toLocaleDateString("en-US", {
      month: "long",
      day: "numeric",
      year: "numeric",
    });
  }, [nominationCreatedAt]);

  // Error state
  if (error || !podcast || !nominee || !nominationData) {
    return (
      <>
        <GuestPageSEOHead
          podcast={podcast}
          nominee={nominee}
          seo={seo}
          initialTopics={initialTopics}
          initialQuestions={initialQuestions}
        />
        <GuestErrorState error={error || "Failed to load page"} podcast={podcast} />
      </>
    );
  }

    return (
    <TooltipProvider delayDuration={0}>
      <GuestPageSEOHead
        podcast={podcast}
        nominee={nominee}
        seo={seo}
        currentVoteCount={totalSignatures || fallbackSignaturesCount || 0}
        initialTopics={initialTopics}
        initialQuestions={initialQuestions}
      />
      {/* JSON-LD Structured Data for search engines and LLMs */}
      {podcast && nominee && (
        <GuestSEOHead
          podcast={podcast}
          nominee={nominee}
          canonicalUrl={seo?.canonicalUrl || ""}
          imageUrl={seo?.imageUrl || ""}
          voteCount={totalSignatures || fallbackSignaturesCount || 0}
          topTopics={initialTopics}
          topQuestions={initialQuestions}
          modifiedTime={seo?.modifiedTime}
        />
      )}
      {/* Bridge Modal (from nomination flow) */}
      <BridgeModal
        isOpen={showBridgeModal}
        onClose={() => setShowBridgeModal(false)}
        selectedSpeaker={nominee}
        selectedPodcast={podcast}
        voters={bridgeModalVoters}
        totalVoters={totalSignatures || fallbackSignaturesCount || 0}
        voteCount={totalSignatures || fallbackSignaturesCount || 0}
        questionCount={questionsPagination?.total_count ?? ssrQuestionsCount}
        topicCount={topicsPagination?.total_count ?? ssrTopicsCount}
      />

      {/* Sticky Header - Petition Style (commented out — replaced by V3SectionNav) */}
      {/* <div className={`fixed left-0 right-0 z-50 ...`}>...</div> */}

      {/* Confetti celebration */}
        {showConfetti && (
          <Confetti
            width={windowDimensions.width}
            height={windowDimensions.height}
            recycle={false}
          numberOfPieces={500}
            gravity={0.3}
        />
      )}

      {/* Auth Dialog */}
      <AuthenticationDialog
        open={showAuthDialog}
        onOpenChange={setShowAuthDialog}
        onComplete={handleAuthComplete}
        title={AUTH_DIALOG_CONTENT_FOR_PODCAST.vote.title}
        description={AUTH_DIALOG_CONTENT_FOR_PODCAST.vote.description}
        allowEditEmail={true}
      />

      {/* Widen footer to match this page's max-w-[1440px] grid */}
      {/* Override footer to match page grid: max-w-[1440px] px-6 md:px-10 */}
      <style jsx global>{`
        footer > div.container {
          max-width: 1440px !important;
          padding: 0 1.5rem !important;
        }
        @media (min-width: 768px) {
          footer > div.container {
            padding: 0 2.5rem !important;
          }
        }
      `}</style>

      <div className="min-h-screen">
        {isAdmin && localPageConfig?.hidden && (
          <div className="bg-amber-500/15 border-b border-amber-500/40 px-4 py-2 text-center text-sm text-amber-800 dark:text-amber-300">
            This page is hidden from the public — visitors see a 404. Toggle &quot;Hide this page&quot; off in Manage → Page layout to restore it.
          </div>
        )}
        <NominationSectionNav
          sections={navigationSections}
          activeSection={activeSection}
          onSectionClick={scrollToSection}
          onShare={handleShare}
          isFavorited={isNomFavorited}
          onFavoriteClick={toggleNomFavorite}
          favoriteLoading={nomFavoriteLoading}
          backHref={podcast ? `/podcasts/${podcast.slug}` : "/podcasts"}
          onBoost={boostEnabledForPage ? handleOpenBoost : undefined}
          hasBoosted={myBoostCents > 0}
          // AR-6. Calls the SAME handler `#pledge` reaches through the hash trigger rather
          // than pushing the hash itself: `useEngageHashTrigger` consumes the hash on mount
          // and latches, so a link to `#pledge` from an already-mounted page would change
          // the URL and open nothing.
          onPledge={pledgeCtaReady ? handleOpenPledge : undefined}
          adminEdit={
            isLoaded && isAdmin && podcast && nominee ? (
              <div className="flex items-center gap-1">
                <AdminEditButton
                  context="nomination"
                  podcast={{
                    id: podcast.id,
                    name: podcast.name,
                    slug: podcast.slug,
                    image_url: podcast.image_url,
                  }}
                  speaker={{
                    // The nominee's profiles row id — the identity the admin
                    // seed/manage write path keys on, and the only one an X-less
                    // nominee has.
                    //
                    // `resolvedNominee.id` is the fallback that actually carries the
                    // value: `nominee` is the JSONB from get_podcast_nomination_votes,
                    // which builds no `id` key at all (20260702140000), and
                    // UserIdentity.id being optional means `nominee.id` compiles while
                    // always being undefined. Without the fallback this whole prop is
                    // undefined, which (a) keeps "Seed with AI" hidden for every X-less
                    // nominee and (b) makes nomineeIdentity() take its x_handle branch
                    // for everyone — i.e. the profile-keyed save path never runs.
                    id: nominee.id ?? resolvedNominee.id ?? undefined,
                    x_handle: nominee.x_handle || "",
                    slug: nominee.slug ?? resolvedNominee.slug ?? undefined,
                    first_name: nominee.first_name,
                    last_name: nominee.last_name,
                    image_url: nominee.image_url,
                  }}
                  onSuccess={() => {
                    router.replace(router.asPath);
                  }}
                  onSpeakerPhotoUpdated={(newImageUrl) => {
                    // The `nomination` query is hydrated from SSR with
                    // `enabled: false`, so it never refetches. Patch the
                    // cache directly so `nominee.image_url` reflects the
                    // new photo without a hard refresh. Also append a
                    // cache-busting timestamp to defeat any HTTP cache on
                    // the Supabase storage URL when the file extension
                    // hasn't changed.
                    const bustedUrl = `${newImageUrl}?v=${Date.now()}`;
                    const nomKey = guestPageKeys.nomination(
                      slugStr,
                      nomineeCacheKey,
                    );
                    queryClient.setQueryData<PodcastNomination | null>(
                      nomKey,
                      (old) => {
                        if (!old) return old;
                        const nomineeOld = old.nominee;
                        if (!nomineeOld) return old;
                        return { ...old, nominee: { ...nomineeOld, image_url: bustedUrl } };
                      },
                    );

                  }}
                  onSeedNominationSuccess={() => {
                    mutateSidebarTopics?.();
                    mutateSidebarQuestions?.();
                    mutateNominationUpdates?.();
                    // What People Are Saying renders via NominationEmbeddedMediaSection
                    // (useEmbeddedMedia). The page-level hook exposes a mutate that
                    // refetches /api/v2/embedded-media — the right key, not the legacy
                    // /what-people-are-saying URL.
                    mutateEmbeddedMedia?.();
                    if (podcast?.id && speakerXHandle) {
                      const normalizedHandleForKey = speakerXHandle.replace(/^@/, "");
                      const catalystsKey = `/api/v2/podcasts/${podcast.id}/nominations/${normalizedHandleForKey}/catalysts`;
                      swrMutate(catalystsKey);
                      // Legacy WPAS topic_comments path — keep the mutate so
                      // any consumer still keyed on this URL refreshes too.
                      swrMutate(`/api/v2/podcasts/${podcast.id}/nominations/${normalizedHandleForKey}/what-people-are-saying`);
                      // Embedded media via SWR key predicate — covers any other
                      // useEmbeddedMedia callers on the page (link cards, etc.).
                      swrMutate((key) =>
                        typeof key === "string" &&
                        key.startsWith(`/api/v2/embedded-media`) &&
                        key.includes(`x_handle=${encodeURIComponent(speakerXHandle)}`)
                      );
                      // Nomination metadata (Why This Matters / hook / sources)
                      // uses TanStack useQuery({ enabled: false }) hydrated from
                      // SSR — invalidateQueries won't refetch a disabled query,
                      // so re-fetch manually and patch the cache. The
                      // localWhyThisMatters / localHook / localSources useEffects
                      // mirror the cache, so updating it propagates to the UI.
                      const handleForUrl = encodeURIComponent(normalizedHandleForKey);
                      fetch(`/api/v2/podcasts/${podcast.id}/nominations/${handleForUrl}/metadata`)
                        .then((r) => r.json())
                        .then((res) => {
                          if (res?.success && res.data) {
                            queryClient.setQueryData(
                              guestPageKeys.nominationMetadata(podcast.id, nomineeCacheKey),
                              res.data
                            );
                          }
                        })
                        .catch(() => {});
                      // Activity feed — usePodcastActivity doesn't surface its
                      // mutate, so revalidate any SWR key for this nomination's
                      // activity. Seeded topics/comments show up here.
                      swrMutate((key) =>
                        typeof key === "string" &&
                        key.startsWith(`/api/v2/podcasts/${podcast.id}/activity`) &&
                        key.includes(`speaker_x_handle=${normalizedHandleForKey}`)
                      );
                    }
                  }}
                  variant="ghost"
                  size="sm"
                  iconOnly={true}
                  // h-auto matches V3SectionNav's adminEdit so this row item
                  // is the same 28px height as the other icon buttons in the
                  // sticky nav. The previous h-9 (36px) made the row expand
                  // by 8px on hydrate when isAdmin resolved, which is what
                  // the user perceived as "expand and retract in height".
                  className="shrink-0 p-1.5 rounded-lg text-gray-400 hover:text-gray-900 dark:hover:text-white hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors h-auto"
                  onLayoutEditOpen={() => setShowLayoutModal(true)}
                  onManageSponsorsOpen={() => setManageSponsorsOpen(true)}
                  pageConfig={localPodcastPageConfig}
                  onPageConfigChange={setLocalPodcastPageConfig}
                  onToolHostReady={setAdminToolHost}
                />
                {/* The Admin Hub. Replaces the "Custom share templates N / 9"
                    trigger: the same rows are the Share section's uploads, and the
                    hub writes them through the same admin routes. */}
                <AdminHubMount entity={adminHubEntity} toolHost={adminToolHost} />
              </div>
            ) : undefined
          }
        />

        <Grid width="contained" className="pb-16">
          {/* THE PROGRESS BANNER: what this fan has done here, what happened since they last
              looked, and the one next step. Spans both columns, above the fold. */}
          {championHubData && podcast && (
            <div className="col-span-2 md:col-span-12 lg:col-span-12 pt-6">
              <NominationProgressBanner
                podcastId={podcast.id}
                nomineeKey={championHubData.nomineeIdentifier}
                speakerName={championHubData.speakerName}
                speakerFirstName={championHubData.speakerFirstName}
                speakerImageUrl={nominee?.image_url ?? null}
                podcastName={podcast.name || "this podcast"}
                podcastImageUrl={podcast.image_url ?? null}
                voteCount={championHubData.voteCount}
                voterNumber={championHubData.voterNumber}
                votesSinceYou={championHubData.votesSinceYou}
                votesToMilestone={championHubData.votesToMilestone}
                nextMilestone={championHubData.nextMilestone}
                actionInput={championActionInput}
                activities={chironActivities}
                onVote={championHubHandlers.onVote}
                onVoice={championHubHandlers.onVoice}
                onShare={championHubHandlers.onShare}
                onOpenHub={() => openChampionHub("progress_banner")}
              />
            </div>
          )}
          <div className="col-span-2 md:col-span-12 lg:col-span-12 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_356px] gap-6 md:gap-10 lg:gap-20">
            {/* Main Content */}
            <div className="col-span-1 space-y-16 pt-10">
              {/* Hero + Stats — grouped tightly as one visual unit */}
              <div className="space-y-16">
                {/* Presented-by strip — sits directly above the page title. The
                    negative bottom margin tightens the gap to the title against
                    the surrounding space-y-16; gated on the same "Campaign Made
                    Possible By" layout toggle (open Gold slot in promo mode). */}
                {(sponsorPromoMode ||
                  (isSectionVisible(localPageConfig?.sections, "sponsor", defaultVisibilityFor("sponsor")) &&
                    sponsors.length > 0)) && (
                  <div className="-mb-10">
                    <NominationPresentedByStrip sponsors={sponsors} promo={sponsorPromoMode} />
                  </div>
                )}

                <HeroSection
                  ref={heroRef}
                  nominationData={nominationData}
                  customTitle={localCustomTitle}
                  rotatingTopics={
                    isSectionVisible(localPageConfig?.sections, "topics_carousel", defaultVisibilityFor("topics_carousel"))
                      ? realRotatingTopics
                      : []
                  }
                  rotatingTopicIndex={rotatingTopicIndex}
                  onScrollToShape={() => scrollToSection("shape")}
                  onUpvote={handleHeroUpvote}
                  isAdmin={isAdmin}
                  podcastId={podcast?.id}
                  xHandle={formattedXHandle}
                  nomineeKey={nomineeCacheKey}
                  viewerRefCode={hasSigned ? (effectiveSignatureData?.invite_code ?? null) : null}
                  showSpeakerOverlay={isSectionVisible(
                    localPageConfig?.sections,
                    "hero_speaker_overlay",
                    defaultVisibilityFor("hero_speaker_overlay"),
                  )}
                  hostProfiles={hostProfiles}
                  onCustomTitleSaved={(newTitle) => {
                    setLocalCustomTitle(newTitle);
                  }}
                />

              </div>

              {/* Mobile Petition Sign Form - Show right after stats on mobile/tablet, hidden on desktop */}
              <div className="lg:hidden">
                {podcast?.id && speakerXHandle && (
                  <NominationSignForm
                    podcastId={podcast.id}
                    xHandle={speakerXHandle}
                    speakerName={nominationData?.speaker?.name || "this guest"}
                    podcast={podcast}
                    speaker={nominee ?? undefined}
                    signatureCount={totalSignatures || fallbackSignaturesCount || 0}
                    onSignSuccess={handleSignSuccess}
                    hasSigned={hasSigned}
                    signatureData={effectiveSignatureData}
                    signerStats={signerStats ? {
                      signature_number: signerStats.signature_number,
                      total_signatures: signerStats.total_signatures,
                      signatures_since_you: signerStats.signatures_since,
                      share_views: signerStats.views_from_shares,
                      next_milestone: signerStats.next_milestone,
                      signatures_to_milestone: signerStats.signatures_to_milestone,
                      days_since_signed: 0,
                    } : null}
                    onVoiceClick={handleOpenCommentFlow}
                    onShareClick={() => {
                      if (nominee && podcast)
                        engageRally.trigger({
                          speaker: nominee,
                          podcast,
                          inviteCode: effectiveSignatureData?.invite_code,
                        });
                    }}
                    onShareNominationClick={handleShare}
                    onShapeClick={handleShapeClick}
                    onVoterNumberClick={handleVoterNumberRally}
                    onRecordClick={handleOpenRecordFlow}
                    onWriteClick={handleOpenWriteFlow}
                    onPledge={pledgeCtaReady ? handleOpenPledge : undefined}
                    onBoost={boostEnabledForPage ? handleOpenBoost : undefined}
                    onVote={() => {
                      if (nominee && podcast) engageQuickVote.trigger({ speaker: nominee, podcast });
                    }}
                    isSignedIn={userSignedIn}
                    onQuickVoteWithCredentials={async (creds) => {
                      try {
                        await shallowLoginEmail(creds);
                        // Now signed-in shallow — engageQuickVote.trigger will skip the gate.
                        if (nominee && podcast) engageQuickVote.trigger({ speaker: nominee, podcast });
                      } catch (err) {
                        toast.error("Couldn't sign you in", {
                          description: err instanceof Error ? err.message : "Try again in a moment.",
                        });
                      }
                    }}
                    userFirstName={userInfo?.first_name || ssrUserProfile?.first_name || undefined}
                    userLastName={userInfo?.last_name || ssrUserProfile?.last_name || undefined}
                    userEmail={userInfo?.email || ssrUserProfile?.email || undefined}
                    userImageUrl={userInfo?.image_url || getAvatarImageUrl(ssrUserProfile?.image_url) || undefined}
                    userId={userInfo?.id || ssrUserProfile?.id || undefined}
                    referrerCode={referrerCodeStr}
                    mobileSheetMode
                    recentVotes={recentVotesNode}
                  />
                )}
                {/* NO BOOST RAIL CARD ON MOBILE, deliberately — the sign form's backing row
                    already carries the Boost control, and a stacked card below it was the same
                    act shown twice (BLD-2493). The pledge rail card is absent for the same
                    reason; see below. */}
                {/* NO PLEDGE RAIL CARD ON MOBILE, deliberately.
                    The card exists to put the total and a way in beside the sign form on the
                    DESKTOP rail. Stacked on a phone it is not beside anything -- it lands
                    directly under a sign card that already carries its own Pledge control,
                    and the Pledges section further down states the same total again with the
                    backer board attached. That was the same money said three times in one
                    scroll. The desktop mount is unchanged; see it further down this file. */}
              </div>

              {/* THE ACTIVITY TICKER AND ITS "View all activity" BUTTON.
                  Moved out of the hero group so that ON MOBILE it lands BELOW the sign card
                  rather than above it -- a fan arriving on a phone met a scrolling ticker
                  before the thing the page is asking them to do. It sits here as a sibling of
                  the lg:hidden block rather than being rendered twice behind breakpoints,
                  because a second copy would duplicate ~19,000px of ticker DOM.
                  DESKTOP IS UNCHANGED: the block it now follows renders nothing above lg, and
                  both containers space their children with the same space-y-16, so the gap
                  under the hero is identical to what it was. */}
                {(() => {
                  const showStats = isSectionVisible(localPageConfig?.sections, "stats", defaultVisibilityFor("stats"));
                  const showActivityChiron = isSectionVisible(
                    localPageConfig?.sections,
                    "activity_chiron",
                    defaultVisibilityFor("activity_chiron"),
                  );
                  const feedSpeed = localPageConfig?.activity_feed_speed ?? DEFAULT_ACTIVITY_FEED_SPEED;

                  // THE LIVE BAND: the nomination's own activity on the lit strip the podcast and speaker pages
                  // open with (one component, V3LiveActivityBand). The stats keep their card above it.
                  const band =
                    showActivityChiron && chironActivities.length > 0 ? (
                      // Every vote here is for this page's guest, so the band says "voted" rather than naming them again.
                      <V3LiveActivityBand activities={chironActivities} speed={feedSpeed} hideVoteTarget onAllActivity={() => setActivityModalOpen(true)} />
                    ) : null;

                  if (showStats) {
                    return (
                      <div className="space-y-4">
                        <NominationPulseCard
                          topicsCount={topicsPagination?.total_count ?? ssrTopicsCount}
                          topicsVotes={(realTopicsData ?? initialTopics).reduce((sum, t) => sum + (t.votes_count || 0), 0)}
                          questionsCount={questionsPagination?.total_count ?? ssrQuestionsCount}
                          questionsVotes={(realQuestionsData ?? initialQuestions).reduce((sum, q) => sum + (q.votes_count || 0), 0)}
                          sharesCount={sharesCount}
                          pageViewsCount={pageViewsCount}
                          activities={[]}
                          className="bg-transparent dark:bg-transparent rounded-xl border border-gray-200 dark:border-dld-white/10 shadow-sm dark:shadow-none overflow-hidden"
                        />
                        {band}
                      </div>
                    );
                  }

                  return band;
                })()}

              {/* Main sections are config-driven so admins can reorder or hide
                  them. Hidden sections are hidden for everyone, including
                  admins. */}
              {resolvedSections.map((section) => {
                // In promo mode the sponsor section always renders (it's the pitch).
                if (!section.visible && !(sponsorPromoMode && section.id === "sponsor")) return null;

                // Map each section ID to its navId (sectionRefs and active-section
                // state are keyed by navId, not by admin section.id).
                const refKey: string =
                  section.id === "voices" ? "media" :
                  section.id === "featured_videos" ? "videos" :
                  section.id;

                const domId =
                  section.id === "context"
                    ? "context"
                    : section.id === "catalysts"
                      ? "catalysts"
                      : section.id === "supporters"
                        ? "supporters"
                        : section.id === "pledges"
                          ? "pledges"
                          : undefined;

                // ONE RHYTHM FOR EVERY SECTION. The gap between two sections is the
                // column's space-y-16 and nothing else; each section component supplies
                // its own pt-10 sm:pt-16 hairline below it, so the divider sits centred
                // in a 64/64 gutter instead of the lopsided 120-above/64-below it had.
                //
                // The wrapper used to add pb-8 sm:pb-14 on top of the column gap, which
                // stacked THREE independent spacing layers (wrapper padding + column gap
                // + component padding). Measured at 1440px it left the page with three
                // different gaps -- 64 under the hero furniture, 120 between most
                // sections, 140 above Pledges -- which is the unevenness users reported.
                //
                // It also decided how much dead space a section that renders nothing
                // leaves behind: with the padding gone such a section is a self-collapsing
                // empty block, so its margin collapses with its neighbours' and the void
                // disappears on its own. (Deliberately NOT empty:hidden -- display:none
                // makes offsetParent null, and both scrollToSection and the active-section
                // tracker resolve nav targets through offsetParent, so a hidden section
                // would send its nav pill to the top of the page.)
                const sectionClass =
                  section.id === "context" || section.id === "catalysts" || section.id === "supporters" || section.id === "sponsor" || section.id === "pledges"
                    ? "scroll-mt-[160px]"
                    : undefined;

                let body: React.ReactNode = null;
                switch (section.id) {
                  case "context":
                    if (nominationData) {
                      body = (
                        <NominationContextSection
                          hook={localHook || null}
                          whyThisMatters={localWhyThisMatters}
                          sources={localSources}
                          speakerName={nominationData.speaker.name}
                          episodeCards={
                            <NominationEpisodeCards nominationData={nominationData} />
                          }
                          isAdmin={isAdmin}
                          onEdit={() => setShowContextEditModal(true)}
                          isEditing={isGeneratingWhyThisMatters}
                          onSeedWithAI={
                            isAdmin && podcast?.id && formattedXHandle
                              ? handleSeedWhyThisMatters
                              : undefined
                          }
                          isSeedingWithAI={isGeneratingWhyThisMatters}
                          onPasteFromClaude={
                            isAdmin ? () => setIsPasteFromClaudeOpen(true) : undefined
                          }
                          {...buildSectionTitleHandlers("context", section)}
                        />
                      );
                    }
                    break;
                  case "voices":
                    body = (
                      <NominationEmbeddedMediaSection
                        podcastId={podcast?.id}
                        xHandle={formattedXHandle || undefined}
                        podcast={podcast ?? undefined}
                        media={embeddedMedia}
                        onMediaUpdate={() => mutateEmbeddedMedia()}
                        initialLinks={initialNominationLinks}
                        totalMediaCount={ssrTotalMedia}
                        isLoadingMoreMedia={voicesPage > 1 && isLoadingEmbeddedMedia}
                        onShowAllMedia={() => setVoicesPage((p) => p + 1)}
                        {...buildSectionTitleHandlers("voices", section)}
                      />
                    );
                    break;
                  case "catalysts":
                    if (nominationData && podcastId && nomineeIdentifier) {
                      body = (
                        <NominationCatalystsSection
                          ssrFallback={ssrCatalysts}
                          podcastId={podcastId}
                          // Identifier (slug-first) for API paths — both the
                          // catalysts and rally endpoints resolve it. The REAL
                          // handle goes separately to guestXHandle, which is the
                          // only thing rendered as an @-mention.
                          xHandle={nomineeIdentifier}
                          guestXHandle={resolvedNominee.x_handle}
                          speakerName={nominationData.speaker.name}
                          podcastName={podcast?.name}
                          {...buildSectionTitleHandlers("catalysts", section)}
                        />
                      );
                    }
                    break;
                  case "updates":
                    body = (
                      <NominationUpdatesSection
                        updates={updates}
                        isLoading={isLoadingUpdates}
                        isAdmin={isAdmin}
                        onAddUpdate={() => {
                          setEditingUpdate({ title: "", content: "" });
                          setShowUpdateModal(true);
                        }}
                        onEditUpdate={(update) => {
                          setEditingUpdate({
                            id: update.id,
                            title: update.title,
                            content: update.content,
                          });
                          setShowUpdateModal(true);
                        }}
                        onDeleteUpdate={async (updateId) => {
                          try {
                            await deleteUpdate(updateId);
                            toast.success("Update deleted");
                          } catch (error) {
                            toast.error("Failed to delete update");
                          }
                        }}
                        podcastId={podcast?.id}
                        xHandle={formattedXHandle || undefined}
                        podcastName={podcast?.name}
                        onSeedSuccess={() => mutateNominationUpdates?.()}
                        {...buildSectionTitleHandlers("updates", section)}
                      />
                    );
                    break;
                  case "shape":
                    body = (
                      <ShapeDiscussionSection
                        variant="airy"
                        questions={questions}
                        topics={badgeTopics}
                        prefetchedTopicData={shapeDiscussionTopicData}
                        newQuestion={newQuestion}
                        onNewQuestionChange={setNewQuestion}
                        onAskQuestion={handleAskQuestion}
                        onAskStepComplete={() => setFlowStep(3)}
                        podcastId={podcast?.id}
                        podcastSlug={podcast?.slug}
                        podcastName={podcast?.name}
                        speakerXHandle={formattedXHandle || undefined}
                        speakerProfileId={nomineeProfileId || undefined}
                        hasVotedForGuest={hasSigned}
                        guestName={nominee ? generateDisplayName(nominee) : undefined}
                        onAuthRequired={() => setShowAuthDialog(true)}
                        onAutoVoteForGuest={async () => {
                          if (!hasSigned) scrollToSection("supporters");
                        }}
                        isAdmin={isAdmin}
                        hook={localHook || undefined}
                        whyThisMatters={localWhyThisMatters || undefined}
                        podcastImageUrl={podcast?.image_url}
                        onShareTopic={(topic, type) => {
                          setUniversalShareTopic({
                            items: [{ topicText: topic.title, topicType: type === "question" ? "question" : "statement", topicAction: "upvoted", upvotes: topic.votes_count || 0 }],
                            speakerXHandle: (formattedXHandle || nominee?.x_handle || null)?.replace("@", "") ?? null,
                          });
                          setShowUniversalShare(true);
                        }}
                        // Both of this section's "Suggest a topic or question"
                        // CTAs (the header button and the empty state) funnel
                        // through here, so this one line is the whole call-site
                        // swap onto the new delphi takeover.
                        onSuggestTopic={() => setShowTopicModal(true)}
                        openCreateTrigger={shapeOpenTrigger}
                        taxonomyLikelySatisfied={(nominationMetadata?.tags?.length ?? 0) > 0}
                        {...buildSectionTitleHandlers("shape", section)}
                      />
                    );
                    break;
                  // "saying" section intentionally disabled — redundant with "voices";
                  // will be revisited alongside upcoming AI-seeding fixes.
                  // case "saying":
                  //   if (podcastId && speakerXHandle) {
                  //     body = (
                  //       <NominationWhatPeopleAreSayingSection
                  //         podcastId={podcastId}
                  //         xHandle={speakerXHandle}
                  //         podcastName={podcast?.name}
                  //       />
                  //     );
                  //   }
                  //   break;
                  case "pledges":
                    // Keyed on the nominee's PROFILE ID, not the handle: the boost card's
                    // three mount conditions all require `speakerXHandle`, so an X-less
                    // nominee gets no boost card at all, and both of this section's reads
                    // are profile-id-keyed precisely so it does not inherit that.
                    if (podcast?.id && nomineeProfileId) {
                      body = (
                        <NominationPledgesSection
                          podcastId={podcast.id}
                          nomineeProfileId={nomineeProfileId}
                          nomineeName={nominationData?.speaker.name ?? "this guest"}
                          pledgeEnabled={pledgeEnabledForPage}
                          // Resolved in getServerSideProps, so the subtitle names the
                          // recipient and the cause window paints in the SSR HTML rather
                          // than a beat after hydration.
                          initialBeneficiary={ssrBeneficiary}
                          // The comments-only signature stream the Supporters section's
                          // Comments tab already reads, handed to the money column's recent
                          // activity list so it merges votes-with-comments with pledges
                          // rather than running a third read for the same rows.
                          commentSignatures={commentSignatures}
                          // Every signature, for the EMPTY board's own feed: with no
                          // pledges yet the column shows the votes and comments the
                          // nomination already has rather than paper. Same read the
                          // Supporters section uses, so no third request.
                          voteSignatures={signatures}
                          onOpenPledge={handleOpenPledge}
                          onSeeAllBackers={handleSeeAllBackers}
                          pledgeFlowReady
                          isAdmin={isAdmin}
                          {...buildSectionTitleHandlers("pledges", section)}
                        />
                      );
                    }
                    break;
                  case "supporters":
                    body = (
                      <NominationSupportersSection
                        signatures={signatures}
                        videos={approvedVideos}
                        totalCount={totalSignatures || fallbackSignaturesCount || 0}
                        speakerName={nominationData?.speaker.name || ""}
                        currentUserId={userInfo?.id}
                        isAdmin={isAdmin}
                        boosts={boostList}
                        pledges={sharePledge.board.entries}
                        privateBackerCount={sharePledge.privateBackerCount}
                        // The board's real size, so the Pledging tab can say when it is
                        // showing a slice of it rather than everyone.
                        namedBackerCount={sharePledge.namedBackerCount}
                        focusTab={supportersFocusTab}
                        onToggleFeature={async (signatureId) => {
                          // Mirror the topics/questions feature pattern: flip
                          // text is direction-aware ("Featured" / "Unfeatured")
                          // and the toast fires immediately — the hook handles
                          // the optimistic UI flip + rollback on error.
                          const currentSig =
                            signatures.find((s) => s.id === signatureId) ??
                            featuredSignatures.find((s) => s.id === signatureId) ??
                            commentSignatures.find((s) => s.id === signatureId);
                          const nextFeatured = !currentSig?.is_featured;
                          toast.success(nextFeatured ? "Featured" : "Unfeatured");
                          try {
                            await toggleSignatureFeature(signatureId);
                          } catch (error) {
                            toast.error(nextFeatured ? "Failed to feature" : "Failed to unfeature");
                          }
                        }}
                        onEditComment={handleOpenCommentFlow}
                        onDeleteComment={isAdmin && podcast?.id && (nominee?.x_handle || formattedXHandle) ? async (signatureId) => {
                          try {
                            const accessToken = await getFEAccessToken();
                            const handleForUrl = encodeURIComponent(nominee?.x_handle || formattedXHandle || "");
                            const res = await fetch(
                              `/api/v2/podcasts/${podcast.id}/nominations/${handleForUrl}/signatures/${signatureId}/comment`,
                              {
                                method: "DELETE",
                                headers: {
                                  ...(accessToken && { Authorization: `Bearer ${accessToken}` }),
                                },
                              }
                            );
                            const data = await res.json().catch(() => ({}));
                            if (!res.ok || !data?.success) {
                              throw new Error(data?.message || data?.error || "Failed to delete comment");
                            }
                            toast.success("Comment deleted");
                            mutateSignatures();
                          } catch (error) {
                            console.error("[deleteComment] failed:", error);
                            toast.error(error instanceof Error ? error.message : "Failed to delete comment");
                          }
                        } : undefined}
                        onDeleteSignature={isAdmin && podcast?.id && (nominee?.x_handle || formattedXHandle) ? async (signatureId) => {
                          try {
                            const accessToken = await getFEAccessToken();
                            const handleForUrl = encodeURIComponent(nominee?.x_handle || formattedXHandle || "");
                            const res = await fetch(
                              `/api/v2/podcasts/${podcast.id}/nominations/${handleForUrl}/signatures?signatureId=${signatureId}`,
                              {
                                method: "DELETE",
                                headers: {
                                  ...(accessToken && { Authorization: `Bearer ${accessToken}` }),
                                },
                              }
                            );
                            const data = await res.json().catch(() => ({}));
                            if (!res.ok || !data?.success) {
                              throw new Error(data?.message || data?.error || "Failed to delete signature");
                            }
                            toast.success("Supporter deleted");
                            mutateSignatures();
                          } catch (error) {
                            console.error("[deleteSignature] failed:", error);
                            toast.error(error instanceof Error ? error.message : "Failed to delete signature");
                          }
                        } : undefined}
                        hasMore={hasMoreSignatures}
                        onLoadMore={loadMoreSignatures}
                        isLoading={isLoadingSignatures}
                        commentSignatures={commentSignatures}
                        commentsHasMore={commentsHasMore}
                        onLoadMoreComments={loadMoreComments}
                        isLoadingMoreComments={isLoadingMoreComments}
                        featuredSignatures={featuredSignatures}
                        featuredTotalCount={totalFeaturedSignatures}
                        featuredHasMore={hasMoreFeaturedSignatures}
                        onLoadMoreFeatured={loadMoreFeaturedSignatures}
                        isLoadingFeatured={isLoadingFeaturedSignatures}
                        boostEnabledForPage={boostEnabledForPage}
                        pledgeEnabledForPage={pledgeEnabledForPage}
                        {...buildSectionTitleHandlers("supporters", section)}
                      />
                    );
                    break;
                  case "featured_videos":
                    body = (
                      <NominationFeaturedVideosSection
                        videos={approvedVideos}
                        speaker={nominee}
                        userFirstName={userInfo?.first_name || ssrUserProfile?.first_name || undefined}
                        onAddYourVoice={handleOpenRecordFlow}
                        isAdmin={isAdmin}
                        onToggleVideoFeature={async (videoId) => {
                          // Optimistic toast mirrors the supporters feature toggle;
                          // the hook's mutate() reconciles the actual flag.
                          const target = approvedVideos.find((v) => v.id === videoId);
                          const nextFeatured = !target?.is_featured;
                          toast.success(nextFeatured ? "Featured" : "Unfeatured");
                          try {
                            await toggleVideoFeature(videoId);
                          } catch (error) {
                            toast.error(nextFeatured ? "Failed to feature" : "Failed to unfeature");
                          }
                        }}
                        {...buildSectionTitleHandlers("featured_videos", section)}
                      />
                    );
                    break;
                  case "deep_dive":
                    if (initialNominationLinks && initialNominationLinks.length > 0) {
                      body = (
                        <div className="pt-10 sm:pt-16 border-t border-[#342249]/10 dark:border-white/10">
                          <Card>
                            <CardContent className="p-6">
                              <DeepDiveSection links={initialNominationLinks} />
                            </CardContent>
                          </Card>
                        </div>
                      );
                    }
                    break;
                  case "related":
                    // Nothing to show for this speaker/podcast — skip the whole
                    // wrapping <section> (not just RelatedNominations' own
                    // internal null) so nothing is left in the column where the
                    // section used to be.
                    if (realMoreVoicesOnPodcast.length > 0 || realWhereElseShouldAppear.length > 0) {
                      body = (
                        <RelatedNominations
                          podcastName={nominationData.podcast.name}
                          speakerName={nominationData.speaker.name}
                          moreVoicesOnPodcast={realMoreVoicesOnPodcast}
                          whereElseShouldAppear={realWhereElseShouldAppear}
                          onVoteClick={handleRelatedNominationVote}
                          isVoting={!!relatedVotingId}
                          votingNominationId={relatedVotingId}
                        />
                      );
                    }
                    break;
                  case "share":
                    body = (
                      <NominationShareSection
                        podcast={podcast}
                        speaker={nominee}
                        voteCount={totalSignatures || fallbackSignaturesCount || 0}
                        cardCustomTitle={localCustomTitle}
                        isAdmin={isAdmin}
                        highlight={highlightShareCarousel}
                        sponsors={presentedShareSponsors}
                        sponsoredDefault={sponsoredShareDefault}
                        boostRefCode={boostShareRefCode}
                        boostData={boostShareData}
                        boostedDefault={boostedShareDefault}
                        slideCacheKey={nomineeCacheKey}
                        {...buildSectionTitleHandlers("share", section)}
                      />
                    );
                    break;
                  case "sponsor":
                    if (sponsorPromoMode || sponsors.length > 0) {
                      body = (
                        <NominationSponsorsSection
                          sponsors={sponsors}
                          promo={sponsorPromoMode}
                          {...buildSectionTitleHandlers("sponsor", section)}
                        />
                      );
                    }
                    break;
                }

                if (!body) return null;

                const sectionNode = (
                  <section
                    key={section.id}
                    id={domId}
                    data-section-ref-key={refKey}
                    ref={(el: HTMLElement | null) => { sectionRefs.current[refKey] = el; }}
                    className={sectionClass}
                  >
                    {LAZY_MOUNT_SECTIONS.has(section.id) ? (
                      <LazyMount forceMount={forceMountSections}>{body}</LazyMount>
                    ) : (
                      body
                    )}
                  </section>
                );

                // THE CHAMPION HUB SECTION sits directly above Supporters (Brian). It is not a
                // registry section: no nav pill, no data-section-ref-key, so the section nav and
                // its active-section tracker never see it.
                if (section.id === "supporters" && championHubData) {
                  return (
                    <React.Fragment key={section.id}>
                      <div id="champion-hub" className="scroll-mt-[160px]">
                        <ChampionHubSection data={championHubData} handlers={championHubHandlers} />
                      </div>
                      {sectionNode}
                    </React.Fragment>
                  );
                }
                return sectionNode;
              })}

              {/* Creation Date and Breadcrumbs Section */}
              <div className="pt-8 sm:pt-10 space-y-2">
                {/* Creation Date */}
                {formattedCreationDate && (
                  <Text variant="bodyS" className="text-gray-500 dark:text-gray-400">
                    Nomination created on {formattedCreationDate}
                  </Text>
                )}

                {/* Breadcrumbs */}
                <div className="flex items-center gap-2 text-sm">
                  <Link
                    href="/"
                    className="text-purple-600 dark:text-purple-400 hover:text-purple-700 dark:hover:text-purple-300 transition-colors"
                  >
                    dlogos.xyz
                  </Link>
                  <span className="text-gray-400 dark:text-gray-600">&gt;</span>
                  <Link
                    href={`/podcasts/${nominationData.podcast.slug}`}
                    className="text-purple-600 dark:text-purple-400 hover:text-purple-700 dark:hover:text-purple-300 transition-colors"
                  >
                    {nominationData.podcast.name}
                  </Link>
                  <span className="text-gray-400 dark:text-gray-600">&gt;</span>
                  <Text variant="bodyS" className="text-gray-900 dark:text-white">
                    {nominationData.speaker.name && nominationData.podcast.name
                      ? `Get ${nominationData.speaker.name} on ${nominationData.podcast.name}!`
                      : "Nomination"}
                  </Text>
                </div>
              </div>

              {/* You Might Enjoy Section */}
              <div className="mt-12">
                <div className="h-px bg-gradient-to-r from-transparent via-dld-gold2 to-transparent opacity-80 dark:opacity-50" />
              </div>
              <div className="pt-8">
                <div className="space-y-4">
                  <h2 className="font-author text-[22px] sm:text-[28px] font-[550] text-gray-900 dark:text-white tracking-[-0.015em] leading-[1.15]">
                    You Might Also Enjoy
                  </h2>
                  <div ref={recentVotesSectionRef}>
                    {recentVotesVisible ? (
                      <RecentVotes isHeaderHidden />
                    ) : (
                      <RecentVotesSkeleton />
                    )}
                  </div>
                </div>
              </div>
                      </div>

            {/* Right Sidebar (Desktop) */}
            <aside className="hidden lg:block">
              {/*
                ROOM FOR THE VOTE CARD'S SHADOW. This box scrolls, so it clips paint at its padding
                box, and the card's lift (28px each side, 56px below) and ring were cut to a hard
                edge. The padding gives the paint room; the negative margins, pr-9 (the old pr-1 +
                32px) and the 1px taken out of `top` keep the card exactly where it was. space-y-14
                keeps the next rail card clear of the 56px shadow.
              */}
              <div
                className="sticky -mx-8 -mt-px overflow-y-auto scrollbar-hide pb-24 pl-8 pr-9 pt-px"
                style={{
                  // 47px section nav + 4rem (64px) clears the stuck
                  // V3SectionHeader bar (which sticks at 47px and is up to
                  // ~50-60px tall in its compact state). Was 2.5rem (40px) —
                  // landed the card top inside the stuck bar's bottom edge.
                  top: "calc(47px + 4rem - 1px)",
                  maxHeight: "calc(100vh - 47px - 4rem + 1px)",
                  scrollbarWidth: "none",
                  msOverflowStyle: "none",
                }}
              >
                <div className="space-y-14">
                  {/* Petition Sign Form - Desktop Sidebar */}
                  {podcast?.id && speakerXHandle && (
                    <NominationSignForm
                      recentVotes={recentVotesNode}
                      podcastId={podcast.id}
                      xHandle={speakerXHandle}
                      speakerName={nominationData?.speaker?.name || "this guest"}
                      podcast={podcast}
                      speaker={nominee ?? undefined}
                      signatureCount={totalSignatures || fallbackSignaturesCount || 0}
                      onSignSuccess={handleSignSuccess}
                      hasSigned={hasSigned}
                      signatureData={effectiveSignatureData}
                      signerStats={signerStats ? {
                        signature_number: signerStats.signature_number,
                        total_signatures: signerStats.total_signatures,
                        signatures_since_you: signerStats.signatures_since,
                        share_views: signerStats.views_from_shares,
                        next_milestone: signerStats.next_milestone,
                        signatures_to_milestone: signerStats.signatures_to_milestone,
                        days_since_signed: 0, // Will calculate from signature date
                      } : null}
                      onVoiceClick={handleOpenCommentFlow}
                      onShareClick={() => {
                        if (nominee && podcast)
                          engageRally.trigger({
                            speaker: nominee,
                            podcast,
                            inviteCode: effectiveSignatureData?.invite_code,
                          });
                      }}
                      onShareNominationClick={handleShare}
                      onShapeClick={handleShapeClick}
                      onVoterNumberClick={handleVoterNumberRally}
                      onRecordClick={handleOpenRecordFlow}
                      onWriteClick={handleOpenWriteFlow}
                      onPledge={pledgeCtaReady ? handleOpenPledge : undefined}
                      onBoost={boostEnabledForPage ? handleOpenBoost : undefined}
                      onVote={() => {
                        if (nominee && podcast) engageQuickVote.trigger({ speaker: nominee, podcast });
                      }}
                      isSignedIn={userSignedIn}
                      onQuickVoteWithCredentials={async (creds) => {
                        try {
                          await shallowLoginEmail(creds);
                          // Now signed-in shallow — engageQuickVote.trigger will skip the gate.
                          if (nominee && podcast) engageQuickVote.trigger({ speaker: nominee, podcast });
                        } catch (err) {
                          toast.error("Couldn't sign you in", {
                            description: err instanceof Error ? err.message : "Try again in a moment.",
                          });
                        }
                      }}
                      userFirstName={userInfo?.first_name || ssrUserProfile?.first_name || undefined}
                      userLastName={userInfo?.last_name || ssrUserProfile?.last_name || undefined}
                      userEmail={userInfo?.email || ssrUserProfile?.email || undefined}
                      userImageUrl={userInfo?.image_url || getAvatarImageUrl(ssrUserProfile?.image_url) || undefined}
                      userId={userInfo?.id || ssrUserProfile?.id || undefined}
                      referrerCode={referrerCodeStr}
                    />
                  )}

                  {/* NO BOOST OR PLEDGE CARD ON THE DESKTOP RAIL (Ankit, 2026-08-26 review).
                      The sign card's backing row already offers both acts, and the Pledges
                      section below states the totals with the board attached -- the rail
                      cards were the same money said a third time beside them. The mobile
                      boost mount higher up survives for now (its removal is a separate
                      call; the phone has no rail for the sign card to carry the pair on). */}

                  {/* Champion Hub (was the Rally Toolkit): every way to push this nomination
                      forward, opening the modal below. */}
                  {championHubData && (
                    <ChampionHubCard
                      data={championHubData}
                      onOpen={() => openChampionHub("rail_card")}
                    />
                  )}

              </div>
            </div>
            </aside>
          </div>
        </Grid>

        {/* Mobile Bottom Bar - Commented out, using sticky header instead */}
        {/* <MobileBottomBar
          nominationData={nominationData}
          hasSigned={hasSigned}
          onSign={() => scrollToSection("supporters")}
          onShare={handleShare}
        /> */}


        {/* Engage Quick Vote Modal — opened when the primary Sign Now button is
            clicked for unsigned users. Submits the signature in the background
            and immediately renders the comment step with a thank-you overlay. */}
        {engageQuickVote.modal}

        {/* "Add your voice" on the new nominate flow (cutover on): locked pair,
            comment PUT onto the existing signature, real recording, then the
            new rally step. The engage path in openAddYourVoice serves the flag
            being off. */}
        {podcast && nominee && voiceFlow && (
          <NominateModal
            open
            onClose={() => setVoiceFlow(null)}
            config={{
              intent: ENGAGE_INTENTS.ADD_VOICE,
              initialSpeaker: {
                id: nominee.id || "",
                // resolvedNominee is the authoritative slug-first identity from
                // gSSP; the cached nomination row's slug is the fallback.
                slug: resolvedNominee.slug ?? nominee.slug ?? undefined,
                first_name: nominee.first_name ?? undefined,
                last_name: nominee.last_name ?? undefined,
                x_handle: (formattedXHandle || nominee.x_handle || "").replace("@", ""),
                image_url: nominee.image_url || undefined,
                fields: [],
              },
              initialPodcast: podcast,
            }}
            entry={{ kind: "voice", lockedView: voiceFlow.lockedView }}
            onVoiceSaved={(submittedComment) => {
              // Mirror the old flow's onCommentComplete: reflect the comment
              // locally so the UI updates without waiting for the refetch.
              setDirectUserSignature((prev) =>
                prev ? { ...prev, comment: submittedComment } : prev
              );
              setLocalSignatureData((prev) => {
                if (!prev) return prev;
                const updated = { ...prev, comment: submittedComment };
                try {
                  const signatureDataKey = `nomination_signature_${podcast.id}_${formattedXHandle || nominee.x_handle}`;
                  localStorage.setItem(signatureDataKey, JSON.stringify(updated));
                } catch {
                  // Ignore localStorage errors
                }
                return updated;
              });
              mutateSignatures();
            }}
          />
        )}

        {/*
          THE PAGE'S OWN VOTE, CONTINUING (items 22 + 31), AND THE ORDINAL RALLY (item 29).

          One mount, two entries, because they are the same modal over the same pair and a
          second copy would be a second set of props to keep in step:
           - "voted": the fan just voted in the sign form (or came back from an OAuth
             vote). The flow opens at Comment and walks Comment -> Pledge -> Rally. It
             NEVER casts again — the comment attaches to the signature that exists.
           - "voter-rally": they clicked "You are voter #13", so rally opens with a card
             carrying that number.

          The Pledge step is charted only when the page would offer a pledge at all
          (`pledgeCtaReady`: the show takes pledges and the cutover flag is on), and
          `resolveEntry` drops it again for a pairing that cannot carry one.
        */}
        {podcast && nominee && flowContinuation && (
          <NominateModal
            open
            onClose={() => setFlowContinuation(null)}
            config={{
              intent: ENGAGE_INTENTS.ADD_VOICE,
              initialSpeaker: {
                id: nominee.id || "",
                slug: resolvedNominee.slug ?? nominee.slug ?? undefined,
                first_name: nominee.first_name ?? undefined,
                last_name: nominee.last_name ?? undefined,
                x_handle: (formattedXHandle || nominee.x_handle || "").replace("@", ""),
                image_url: nominee.image_url || undefined,
                fields: [],
              },
              initialPodcast: podcast,
            }}
            entry={
              flowContinuation.kind === "voted"
                ? { kind: "voted", pledge: pledgeCtaReady }
                : {
                    kind: "rally",
                    inviteCode: effectiveSignatureData?.invite_code ?? null,
                    voterNumber: flowContinuation.voterNumber,
                  }
            }
            /* The same local mirror the engage mount threads, or the "you pledged $X"
               strip stays dead for every pledge made through this door. */
            recordLocalPledge={(entry) =>
              writeLocalPledge(entry.podcastId, entry.nomineeProfileId, entry.amountCents)
            }
            onVoiceSaved={(submittedComment) => {
              setDirectUserSignature((prev) =>
                prev ? { ...prev, comment: submittedComment } : prev
              );
              setLocalSignatureData((prev) => {
                if (!prev) return prev;
                const updated = { ...prev, comment: submittedComment };
                try {
                  const signatureDataKey = `nomination_signature_${podcast.id}_${formattedXHandle || nominee.x_handle}`;
                  localStorage.setItem(signatureDataKey, JSON.stringify(updated));
                } catch {
                  // Ignore localStorage errors
                }
                return updated;
              });
              mutateSignatures();
            }}
          />
        )}

        {/* handleOpenBoost / handleOpenPledge / handleTakeNextStep (rally) all
            open through this one local instance — the same shape every other
            simple caller in the app now uses in place of the old shared
            EngageProvider context. */}
        {engageGlobal.modal}

        {/* Topics & Questions — the delphi takeover this page's "Suggest a
            topic or question" CTAs open. Identity is threaded exactly as it is
            to ShapeDiscussionSection, so an X-less nominee is attributed by
            profile id rather than by a slug the topics API would reject. */}
        <DelphiTopicModal
          open={showTopicModal}
          onClose={() => setShowTopicModal(false)}
          podcastId={podcast?.id}
          speakerXHandle={formattedXHandle || undefined}
          speakerProfileId={nomineeProfileId || undefined}
          guestName={nominee ? generateDisplayName(nominee) : undefined}
          onAuthRequired={() => setShowAuthDialog(true)}
        />

        {/* Universal Share Modal — also hosts the "Add your voice" flow when
            `commentMode` is on (re-themed vote step, no stepper). */}
        {podcast && (
          <UniversalShare
            isOpen={showUniversalShare}
            onClose={() => {
              setShowUniversalShare(false);
              setUniversalShareVoteResult(null);
              setUniversalShareNominee(undefined);
              setUniversalShareTopic(undefined);
              setUniversalShareCommentMode(false);
              refetchSharesCount();
              try { localStorage.removeItem("dlogos_pending_shape_modal"); } catch { /* ignore */ }
            }}
            podcast={podcast}
            onAuthRequired={() => setShowAuthDialog(true)}
            inviteCode={effectiveSignatureData?.invite_code}
            signerStats={signerStats}
            initialStep="shape"
            initialVoteResult={universalShareVoteResult ?? undefined}
            shareNominee={universalShareNominee}
            shareTopic={universalShareTopic}
            commentMode={universalShareCommentMode}
            commentContext={
              universalShareCommentMode && nominee && effectiveSignatureData?.id
                ? {
                    signatureId: effectiveSignatureData.id,
                    speakerName: generateDisplayName(nominee),
                    initialComment: effectiveSignatureData.comment,
                  }
                : undefined
            }
            onCommentComplete={(submittedComment) => {
              toast.success("Thanks for sharing your voice!");

              // Update local state with the new comment so the UI reflects
              // the edit without waiting for the signatures refetch.
              if (submittedComment !== undefined && nominee && podcast) {
                setDirectUserSignature(prev =>
                  prev ? { ...prev, comment: submittedComment } : null
                );
                setLocalSignatureData(prev => {
                  if (prev) {
                    const updated = { ...prev, comment: submittedComment };
                    try {
                      const signatureDataKey = `nomination_signature_${podcast.id}_${formattedXHandle || nominee.x_handle}`;
                      localStorage.setItem(signatureDataKey, JSON.stringify(updated));
                    } catch {
                      // Ignore localStorage errors
                    }
                    return updated;
                  }
                  return null;
                });
              }

              mutateSignatures(); // Refresh to show updated comment
            }}
          />
        )}


        {/* Admin: Update Edit Modal */}
        <Dialog open={showUpdateModal} onOpenChange={setShowUpdateModal}>
          <DialogContent className="sm:max-w-[500px]">
            <DialogHeader>
              <DialogTitle>
                {editingUpdate?.id ? "Edit Update" : "Post Update"}
              </DialogTitle>
              <DialogDescription>
                Share news or progress updates with your supporters.
              </DialogDescription>
            </DialogHeader>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!editingUpdate) return;
                try {
                  if (editingUpdate.id) {
                    await editUpdate({
                      id: editingUpdate.id,
                      title: editingUpdate.title,
                      content: editingUpdate.content,
                    });
                    toast.success("Update saved");
                  } else {
                    await createUpdate({
                      title: editingUpdate.title,
                      content: editingUpdate.content,
                    });
                    toast.success("Update posted");
                  }
                  setShowUpdateModal(false);
                  setEditingUpdate(null);
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : "Failed to save update");
                }
              }}
              className="space-y-4 pt-4"
            >
              <div className="space-y-2">
                <Label htmlFor="update-title">Title *</Label>
                <Input
                  id="update-title"
                  value={editingUpdate?.title || ""}
                  onChange={(e) =>
                    setEditingUpdate((prev) =>
                      prev ? { ...prev, title: e.target.value } : null
                    )
                  }
                  placeholder="e.g., We hit 100 signatures!"
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="update-content">Content *</Label>
                <Textarea
                  id="update-content"
                  value={editingUpdate?.content || ""}
                  onChange={(e) =>
                    setEditingUpdate((prev) =>
                      prev ? { ...prev, content: e.target.value } : null
                    )
                  }
                  placeholder="Share the news with your supporters..."
                  className="min-h-[150px]"
                  required
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setShowUpdateModal(false);
                    setEditingUpdate(null);
                  }}
                >
                  Cancel
                </Button>
                <Button type="submit">
                  {editingUpdate?.id ? "Save Changes" : "Post Update"}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>

        {/* Admin: Edit nomination context (hook + why this matters + sources) */}
        {isAdmin && podcast?.id && formattedXHandle && (
          <NominationContextEditModal
            open={showContextEditModal}
            onOpenChange={setShowContextEditModal}
            podcastId={podcast.id}
            xHandle={formattedXHandle}
            initialHook={localHook}
            initialWhyThisMatters={localWhyThisMatters}
            initialSources={localSources as NominationContextSource[]}
            isRegenerating={isGeneratingWhyThisMatters}
            onSaved={(payload) => {
              setLocalHook(payload.hook);
              setLocalWhyThisMatters(payload.why_this_matters);
              setLocalSources(payload.sources);
            }}
          />
        )}

        {/* Admin: Paste from Claude (why this matters) */}
        {isAdmin && podcast?.id && formattedXHandle && nominationData && (
          <PasteFromClaudeModal
            open={isPasteFromClaudeOpen}
            onOpenChange={setIsPasteFromClaudeOpen}
            podcastId={podcast.id}
            xHandle={formattedXHandle}
            nomineeName={nominationData.speaker.name ?? ""}
            podcastName={podcast.name ?? ""}
            onSaved={({ whyThisMatters, sources }) => {
              setLocalWhyThisMatters(whyThisMatters);
              setLocalSources(sources);
            }}
          />
        )}

        {/* Admin: Reorder / toggle nomination page sections */}
        {isAdmin && podcast?.id && formattedXHandle && (
          <EditNominationLayoutModal
            open={showLayoutModal}
            onOpenChange={setShowLayoutModal}
            podcastId={podcast.id}
            xHandle={formattedXHandle}
            initialConfig={localPageConfig}
            onSaved={(config) => setLocalPageConfig(config)}
          />
        )}

        {/* Admin: Manage sponsors */}
        {isAdmin && podcast?.id && sponsorHandle && (
          <ManageSponsorsModal
            open={manageSponsorsOpen}
            onOpenChange={setManageSponsorsOpen}
            podcastId={podcast.id}
            xHandle={sponsorHandle}
          />
        )}

        {podcast?.id && (
          <ActivityModal
            open={activityModalOpen}
            onClose={() => setActivityModalOpen(false)}
            podcastId={podcast.id}
            podcastName={podcast.name}
            guestName={nominee ? generateDisplayName(nominee) : (formattedXHandle || undefined)}
            boostActivities={boostActivities}
            pledgeActivities={pledgeActivities}
          />
        )}

        {championHubData && (
          <ChampionHubModal
            open={championHubOpen}
            onOpenChange={setChampionHubOpen}
            data={championHubData}
            handlers={championHubHandlers}
          />
        )}

        {welcomeModel && welcomeSource && championHubData && (
          <NominationWelcomeModal
            open={welcomeOpen}
            onOpenChange={setWelcomeOpen}
            model={welcomeModel}
            speakerName={championHubData.speakerName}
            podcastName={podcast.name}
            speakerImageUrl={nominee.image_url ?? null}
            podcastImageUrl={podcast.image_url ?? null}
            inviter={welcomeInviter.data ?? null}
            variant={welcomeVariant}
            onVote={championHubHandlers.onVote}
            onAsk={() => scrollToSection("shape", { slow: true })}
            onVoice={championHubHandlers.onVoice}
            onShare={championHubHandlers.onShare}
            onAction={(action) =>
              trackWelcomeAction({
                action,
                source: welcomeSource,
                stage: welcomeModel.stage,
                variant: welcomeVariant,
                podcastId: podcast.id,
              })
            }
          />
        )}
      </div>
    </TooltipProvider>
  );
}
