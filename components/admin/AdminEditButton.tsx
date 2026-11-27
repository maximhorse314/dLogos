"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import dynamic from "next/dynamic";
import { Pencil, UserPlus, FileVideo, Users, FileText, Upload, LucideIcon, Link2, LayoutGrid, Sprout, DollarSign, Zap, Podcast, Crown, Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { DropdownMenuContentProps } from "@radix-ui/react-dropdown-menu";
import { PodcastEmbeddedMediaManager } from "@/components/podcast/PodcastEmbeddedMediaManager";
import { AddVotesForNomination } from "@/components/admin/AddVotesForNomination";
import { AddVoterFromTweetDialog } from "@/components/podcast/AddVoterFromTweetDialog";
import { AddVoterFromCSVDialog } from "@/components/podcast/AddVoterFromCSVDialog";
import { BulkNominationsTool } from "@/components/admin/BulkNominationsTool";
import { EditPageLayoutModal } from "@/components/podcast/v2/EditPageLayoutModal";
import { SeedPageModal } from "@/components/admin/SeedPageModal/SeedPageModal";
import type { SeedPageSuccessData } from "@/components/admin/SeedPageModal/SeedPageModal";
import { ReplaceSpeakerPhotoModal } from "@/components/nomination/ReplaceSpeakerPhotoModal";
import { SetHostsPodcastModal } from "@/components/admin/SetHostsPodcastModal";
import {
  Dialog,
  DialogContent,
} from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import type { PodcastBase, PodcastPageConfig } from "@/interfaces/podcast";
import { useAccessToken } from "@/hooks/useAccessToken";
import { boostEnabledFor } from "@/lib/nomination/boostEnabled";
import type { Profile } from "@/interfaces/petition";
import { availableAdminTools, type AdminToolId } from "@/components/admin/adminEditTools";
import type { HubToolHost } from "@/components/admin/hub/types";
import { setViewAsFan, VIEW_AS_FAN_COPY } from "@/lib/admin/viewAsFan";

// Nomination page-level "Seed with AI" is the FIRST production trial of the new
// unified SeedingModal (components/admin/seeding). Lazy-loaded — it's
// a heavy full-screen flow we only mount on open. The legacy SeedNominationModal
// it replaces here is retired at this entry point (see docs/features/seeding/playbook.md "Seeding modal
// rollout"); it still backs NominationSeedingSection, so it is not deleted yet.
const SeedingModal = dynamic(
  () => import("@/components/admin/seeding/SeedingModal").then((m) => m.SeedingModal),
  { ssr: false },
);

// ManageModal — full-screen nomination manage flow (Phase D). Lazy-loaded;
// unmount-on-close is REQUIRED so the fresh-on-open metadata fetch fires on
// each open (no open prop — conditional mount controls visibility).
const ManageModal = dynamic(
  () => import("@/components/admin/manage/ManageModal/ManageModal").then((m) => m.ManageModal),
  { ssr: false, loading: () => null },
);

export type PodcastInfo = Pick<PodcastBase, "id" | "name" | "slug" | "image_url" | "description"> & {
  feed_url?: string | null;
  // Carried through so the podcast Seed/Manage modal context can fill
  // {{podcast_description}} in copy-prompt and seed the host/category fields.
  host?: string | null;
  host_x_handle?: string | null;
  categories?: string[] | null;
  social_links?: Array<{ name: string; url: string }> | null;
};

// `x_handle` is always PRESENT but may be EMPTY: an X-less nominee has no handle.
// `id` (the profiles row id) is the canonical nominee identity and the only one
// that works for those nominees — prefer it for anything identity-shaped. It is
// optional because of the legacy "handle with no profiles row" nominee
// (ResolvedNominee.id is nullable).
export type SpeakerInfo = Pick<Profile, "first_name" | "last_name" | "image_url"> & {
  id?: string;
  x_handle: string;
  /** Canonical identity for anything storage-keyed (share images) — every
   *  profile has one, unlike x_handle. Optional because older call sites may
   *  not have threaded it through yet. */
  slug?: string | null;
};

type PageContext = "podcast" | "nomination" | "speaker";

interface AdminEditButtonProps {
  context: PageContext;
  // Context data
  podcast?: PodcastInfo;
  speaker?: SpeakerInfo; // Partial speaker info (for nomination context)
  speakerProfile?: Profile; // Full Profile object (for speaker context from KOLProfileView)
  onSuccess?: () => void;
  // UI customization
  className?: string;
  variant?: "default" | "outline" | "ghost" | "secondary" | "destructive" | "link";
  size?: "default" | "sm" | "lg";
  iconOnly?: boolean; // Show only icon, no label
  icon?: LucideIcon; // Custom icon (defaults to Pencil)
  label?: string; // Custom label (defaults to "Admin Tools")
  align?: DropdownMenuContentProps["align"]; // Dropdown alignment (defaults to "end")
  // Tool visibility overrides (optional - if not provided, uses context defaults)
  showBulkNominations?: boolean;
  showAddVoterFromCSV?: boolean;
  showAddVoterFromTweet?: boolean;
  showEmbedMedia?: boolean;
  showAddVotes?: boolean;
  // Callback for embed media success
  onEmbedMediaSuccess?: () => void;
  // Podcast-page-specific layout editing (podcast context only)
  pageConfig?: PodcastPageConfig | null;
  pageVariant?: string;
  onLayoutSaved?: (config: PodcastPageConfig) => void;
  // Podcast-page-specific seed action
  onSeedPage?: () => void;
  seedPageLabel?: string;
  // Seed with AI callback (centralized SeedPageModal)
  onSeedSuccess?: (data: SeedPageSuccessData) => void;
  // Called when page config changes (e.g. after seed save) so parent can sync state
  onPageConfigChange?: (config: PodcastPageConfig | null) => void;
  // Podcast categories for priority tagging in AI seed
  podcastCategories?: string[];
  // Nomination page-level seed action. Presence of this prop gates the
  // "Seed with AI" item AND now opens the new unified SeedingModal (it no
  // longer fires this callback — the new modal reloads on save). Kept as the
  // seedability signal; see the SeedingModal render block below.
  onSeedNominationSuccess?: () => void;
  // Called after a successful "Replace photo" upload, with the new
  // public image URL. Use this to patch any cached nominee/speaker data so the
  // page reflects the new image without a hard refresh.
  onSpeakerPhotoUpdated?: (newImageUrl: string) => void;
  // Nomination-context callbacks. Modal state owned by the page; the
  // dropdown only fires the open intent.
  onManageHostsOpen?: () => void;
  onLayoutEditOpen?: () => void;
  onManageSponsorsOpen?: () => void;
  /**
   * The Admin Hub's Tools section drives THIS component's modals rather than
   * mounting its own (spec §9). Called with a host describing what this pencil
   * can open right now, and with null when it unmounts.
   *
   * MUST BE STABLE (useCallback / a setState identity) — it is an effect
   * dependency, and a fresh literal each render would re-register forever.
   */
  onToolHostReady?: (host: HubToolHost | null) => void;
}

export function AdminEditButton({
  context,
  podcast,
  speaker,
  speakerProfile,
  onSuccess,
  className = "",
  variant = "outline",
  size = "default",
  iconOnly = false,
  icon: Icon = Pencil,
  label = "Admin Tools",
  align = "end",
  showBulkNominations: overrideShowBulkNominations,
  showAddVoterFromCSV: overrideShowAddVoterFromCSV,
  showAddVoterFromTweet: overrideShowAddVoterFromTweet,
  showEmbedMedia: overrideShowEmbedMedia,
  showAddVotes: overrideShowAddVotes,
  onEmbedMediaSuccess,
  pageConfig,
  pageVariant,
  onLayoutSaved,
  onSeedPage,
  seedPageLabel = "Seed the page",
  onSeedSuccess,
  onSeedNominationSuccess,
  onSpeakerPhotoUpdated,
  onPageConfigChange,
  podcastCategories,
  onManageHostsOpen,
  onLayoutEditOpen,
  onManageSponsorsOpen,
  onToolHostReady,
}: AdminEditButtonProps) {
  const { accessToken } = useAccessToken();
  const pledgeEnabled = pageConfig?.pledge_enabled ?? false;
  // Through the page's own resolver: a switch showing "off" above a page that is taking
  // boosts is a control describing somebody else's screen.
  const boostEnabled = boostEnabledFor(pageConfig);

  const [togglingPledge, setTogglingPledge] = useState(false);
  const [togglingBoost, setTogglingBoost] = useState(false);

  const handleTogglePledge = async () => {
    if (!podcast || !accessToken || togglingPledge) return;
    const newVal = !pledgeEnabled;
    const config: PodcastPageConfig = { ...(pageConfig ?? {} as PodcastPageConfig), pledge_enabled: newVal };
    setTogglingPledge(true);
    try {
      const res = await fetch(`/api/v2/admin/podcasts?id=${podcast.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({ page_config: config }),
      });
      if (res.ok) {
        onPageConfigChange?.(config);
        onLayoutSaved?.(config);
        toast.success(newVal ? "Pledges enabled" : "Pledges disabled");
      } else {
        toast.error("Failed to update pledge setting");
      }
    } catch {
      toast.error("Failed to update pledge setting");
    } finally {
      setTogglingPledge(false);
    }
  };

  const handleToggleBoost = async () => {
    if (!podcast || !accessToken || togglingBoost) return;
    const newVal = !boostEnabled;
    const config: PodcastPageConfig = { ...(pageConfig ?? {} as PodcastPageConfig), boost_enabled: newVal };
    setTogglingBoost(true);
    try {
      const res = await fetch(`/api/v2/admin/podcasts?id=${podcast.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({ page_config: config }),
      });
      if (res.ok) {
        onPageConfigChange?.(config);
        onLayoutSaved?.(config);
        toast.success(newVal ? "Boosting enabled" : "Boosting disabled");
      } else {
        toast.error("Failed to update boost setting");
      }
    } catch {
      toast.error("Failed to update boost setting");
    } finally {
      setTogglingBoost(false);
    }
  };

  // Modal states
  const [seedModalOpen, setSeedModalOpen] = useState(false);
  const [seedNominationOpen, setSeedNominationOpen] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);
  // Podcast-surface unified Seed/Manage modals (content seeding: description,
  // categories, host & socials). Distinct from the legacy SeedPageModal (page
  // layout/nominees) above.
  const [seedPodcastOpen, setSeedPodcastOpen] = useState(false);
  const [managePodcastOpen, setManagePodcastOpen] = useState(false);
  // Speaker-surface unified Seed/Manage modals (content seeding: bio, socials,
  // "what people are saying", page layout).
  const [seedSpeakerOpen, setSeedSpeakerOpen] = useState(false);
  const [manageSpeakerOpen, setManageSpeakerOpen] = useState(false);
  const [embedMediaModalOpen, setEmbedMediaModalOpen] = useState(false);
  const [deepDiveLinksModalOpen, setDeepDiveLinksModalOpen] = useState(false);
  const [addVotesModalOpen, setAddVotesModalOpen] = useState(false);
  const [addVoterFromTweetModalOpen, setAddVoterFromTweetModalOpen] = useState(false);
  const [addVoterFromCSVModalOpen, setAddVoterFromCSVModalOpen] = useState(false);
  const [bulkNominationsModalOpen, setBulkNominationsModalOpen] = useState(false);
  const [editLayoutModalOpen, setEditLayoutModalOpen] = useState(false);
  const [replacePhotoOpen, setReplacePhotoOpen] = useState(false);
  const [setHostsPodcastOpen, setSetHostsPodcastOpen] = useState(false);

  const handleSuccess = () => {
    if (onSuccess) {
      onSuccess();
    }
  };

  // Auto-open the seed modal when arriving from the Seeding Tracker via
  // `?admin_seed=<key>`. The 3-dot menu in the tracker links here; once the
  // modal opens we strip the param so refreshes don't re-trigger.
  // The modal opens during render (state adjusted from the query, once); stripping
  // the param is a side effect, so it runs after commit.
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [autoOpened, setAutoOpened] = useState(false);
  const seedParam = searchParams?.get("admin_seed");
  if (!autoOpened && typeof seedParam === "string" && seedParam.length > 0) {
    if (context === "nomination" && onSeedNominationSuccess && podcast && (speaker?.id || speaker?.x_handle)) {
      setAutoOpened(true);
      setSeedNominationOpen(true);
    } else if (onSeedSuccess && podcast) {
      setAutoOpened(true);
      setSeedModalOpen(true);
    }
  }
  const strippedRef = useRef(false);
  useEffect(() => {
    if (!autoOpened || strippedRef.current) return;
    strippedRef.current = true;
    const rest = new URLSearchParams(searchParams?.toString());
    rest.delete("admin_seed");
    const query = rest.toString();
    const base = pathname ?? window.location.pathname;
    router.replace(query ? `${base}?${query}` : base, { scroll: false });
  }, [autoOpened, router, pathname, searchParams]);

  // Determine which tools to show based on context
  const getToolsForContext = () => {
    switch (context) {
      case "podcast":
        return {
          showBulkNominations: true,
          showAddVoterFromCSV: true,
          showAddVoterFromTweet: true,
          showEmbedMedia: true,
          showAddVotes: false,
        };
      case "nomination":
        return {
          showBulkNominations: false,
          showAddVoterFromCSV: false,
          showAddVoterFromTweet: false,
          showEmbedMedia: true,
          showAddVotes: true,
        };
      case "speaker":
        return {
          showBulkNominations: true,
          showAddVoterFromCSV: false,
          showAddVoterFromTweet: false,
          showEmbedMedia: true,
          showAddVotes: false,
        };
      default:
        return {
          showBulkNominations: false,
          showAddVoterFromCSV: false,
          showAddVoterFromTweet: false,
          showEmbedMedia: false,
          showAddVotes: false,
        };
    }
  };

  const contextTools = getToolsForContext();

  // Apply overrides if provided, otherwise use context defaults
  const tools = {
    showBulkNominations: overrideShowBulkNominations ?? contextTools.showBulkNominations,
    showAddVoterFromCSV: overrideShowAddVoterFromCSV ?? contextTools.showAddVoterFromCSV,
    showAddVoterFromTweet: overrideShowAddVoterFromTweet ?? contextTools.showAddVoterFromTweet,
    showEmbedMedia: overrideShowEmbedMedia ?? contextTools.showEmbedMedia,
    showAddVotes: overrideShowAddVotes ?? contextTools.showAddVotes,
  };

  // Edit Layout is shown on podcast pages when podcast data is available
  const showEditLayout = context === "podcast" && !!podcast;

  // Nomination-context: show layout-edit and manage-hosts dropdown items
  // when the page provides the corresponding callback.
  const showNominationLayoutEdit = context === "nomination" && !!onLayoutEditOpen;
  const showManageHosts = context === "nomination" && !!onManageHostsOpen && !!podcast;
  const showManageSponsors = context === "nomination" && !!onManageSponsorsOpen && !!podcast;
  // Speaker-surface unified Seed/Manage: needs the full profile row (id for the
  // write/match key, x_handle for the "What People Are Saying" media rows).
  const showSpeakerSeeding = context === "speaker" && !!speakerProfile?.id && !!speakerProfile?.x_handle;

  // ── The Admin Hub's Tools section (spec §9) ─────────────────────────────────
  // The hub re-homes these items; it does NOT re-mount their modals. It is handed
  // a host and asks this component to open its own, so there is one Seed modal on
  // the page and one set of gates deciding whether it may open at all.
  //
  // Availability is `availableAdminTools` over the SAME expressions the dropdown
  // items render under — a hub button for an item this pencil is hiding would open
  // a modal the page deliberately withheld (on a nomination, Manage needs a
  // nominee its reads can name — see `canManageNomination`).
  // ONE derivation, three readers: the availability gate below, the dropdown
  // item, and the modal (which needs the identifier itself, not just whether
  // there is one). Slug preferred — it works for an X-less speaker too; the
  // handle is the fallback for the rare row with no slug.
  const replacePhotoIdentifier =
    context === "nomination"
      ? speaker?.slug || speaker?.x_handle
      : context === "speaker"
        ? speakerProfile?.slug || speakerProfile?.x_handle
        : undefined;
  const showReplacePhoto = !!replacePhotoIdentifier;
  // Nomination Manage reads each section by the nominee's slug (or profile id), else
  // its handle (registry/nomination/_shared.ts) — never with nothing to name them by.
  const canManageNomination = !!(speaker?.x_handle || (speaker?.id && speaker?.slug));
  const toolIds = availableAdminTools({
    context,
    hasPodcast: !!podcast,
    hasSpeakerIdentity: !!(speaker?.id || speaker?.x_handle),
    hasNomineeLookup: canManageNomination,
    hasPhotoTarget: showReplacePhoto,
    hasSpeakerSeeding: showSpeakerSeeding,
    hasHostsPodcastTarget: !!speakerProfile?.x_handle,
    seedNomination: !!onSeedNominationSuccess,
    legacySeed: !!onSeedSuccess && !!podcast && context !== "podcast",
    layoutEdit: showNominationLayoutEdit,
    manageHosts: showManageHosts,
    manageSponsors: showManageSponsors,
    embedMedia: tools.showEmbedMedia,
    addVotes: tools.showAddVotes && !!podcast && !!(speaker || speakerProfile),
    addVoterCSV: tools.showAddVoterFromCSV,
    addVoterTweet: tools.showAddVoterFromTweet,
    bulkNominations: tools.showBulkNominations,
  });

  // Latest-closure ref: the host object stays referentially stable (so the page's
  // effect does not re-register on every render) while `open` still sees this
  // render's gates and setters.
  const openToolRef = useRef<(id: string) => boolean>(() => false);
  useEffect(() => {
    openToolRef.current = (id: string) => {
      if (!toolIds.includes(id as AdminToolId)) return false;
      switch (id as AdminToolId) {
        case "seed":
          if (context === "podcast") setSeedPodcastOpen(true);
          else if (context === "speaker" && showSpeakerSeeding) setSeedSpeakerOpen(true);
          else if (context === "nomination" && onSeedNominationSuccess) setSeedNominationOpen(true);
          // The legacy SeedPageModal, still wired by a non-podcast caller.
          else setSeedModalOpen(true);
          return true;
        case "manage":
          if (context === "podcast") setManagePodcastOpen(true);
          else if (context === "speaker") setManageSpeakerOpen(true);
          else setManageOpen(true);
          return true;
        case "layout":
          onLayoutEditOpen?.();
          return true;
        case "embed-media":
          setEmbedMediaModalOpen(true);
          return true;
        case "deep-dive":
          setDeepDiveLinksModalOpen(true);
          return true;
        case "hosts":
          onManageHostsOpen?.();
          return true;
        case "sponsors":
          onManageSponsorsOpen?.();
          return true;
        case "replace-photo":
          setReplacePhotoOpen(true);
          return true;
        case "hosts-podcast":
          setSetHostsPodcastOpen(true);
          return true;
        case "add-votes":
          setAddVotesModalOpen(true);
          return true;
        case "add-csv":
          setAddVoterFromCSVModalOpen(true);
          return true;
        case "add-tweet":
          setAddVoterFromTweetModalOpen(true);
          return true;
        case "bulk-create":
          setBulkNominationsModalOpen(true);
          return true;
      }
    };
  });

  // "seed" / "manage" are excluded: the Hub no longer asks this pencil to open
  // them (SeedSection/ManageSection are Hub-native rail sections now — see
  // components/admin/hub/sections/seedManageContext.ts). This component's own
  // dropdown items below still open them directly; only the Hub-facing host stops
  // listing them.
  const toolsKey = toolIds.filter((id) => id !== "seed" && id !== "manage").join(",");
  const toolHost = useMemo<HubToolHost>(
    () => ({
      available: toolsKey ? toolsKey.split(",") : [],
      open: (id) => openToolRef.current(id),
    }),
    [toolsKey],
  );
  useEffect(() => {
    if (!onToolHostReady) return;
    onToolHostReady(toolHost);
    return () => onToolHostReady(null);
  }, [toolHost, onToolHostReady]);

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant={variant}
            size={size}
            className={className}
          >
            <Icon className={`h-4 w-4 ${iconOnly ? "" : "mr-2"}`} />
            {!iconOnly && label}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align={align} className="w-56">
          {/* Edit Layout (podcast): REMOVED — the new unified "Manage" modal owns the
              page-layout card now (see "Manage" below). */}

          {/* Customize Layout (nomination context — modal owned by the page) */}
          {showNominationLayoutEdit && (
            <DropdownMenuItem
              onClick={() => onLayoutEditOpen?.()}
              className="cursor-pointer"
            >
              <LayoutGrid className="mr-2 h-4 w-4" />
              Customize Layout
            </DropdownMenuItem>
          )}

          {/* Manage Hosts (nomination context — modal owned by the page) */}
          {showManageHosts && (
            <DropdownMenuItem
              onClick={() => onManageHostsOpen?.()}
              className="cursor-pointer"
            >
              <Users className="mr-2 h-4 w-4" />
              Manage Hosts
            </DropdownMenuItem>
          )}

          {/* Manage Sponsors (nomination context — modal owned by the page) */}
          {showManageSponsors && (
            <DropdownMenuItem
              onClick={() => onManageSponsorsOpen?.()}
              className="cursor-pointer"
            >
              <Crown className="mr-2 h-4 w-4" />
              Manage Sponsors
            </DropdownMenuItem>
          )}

          {/* Enable Pledges toggle (podcast page only) */}
          {showEditLayout && podcast && (
            <div
              className="flex items-center justify-between px-2 py-1.5 cursor-pointer hover:bg-accent rounded-sm"
              onClick={(e) => { e.preventDefault(); handleTogglePledge(); }}
            >
              <div className="flex items-center">
                <DollarSign className="mr-2 h-4 w-4" />
                <span className="text-sm">Enable Pledges</span>
              </div>
              <Switch
                checked={pledgeEnabled}
                disabled={togglingPledge}
                onCheckedChange={() => handleTogglePledge()}
                onClick={(e) => e.stopPropagation()}
                className="ml-2 scale-75"
              />
            </div>
          )}

          {/* Enable Boosting toggle — BLD-2138. Shown on both podcast and
              nomination admin dropdowns since boost_enabled lives on the
              podcast but the widget only renders on guest pages. */}
          {(context === "podcast" || context === "nomination") && podcast && (
            <div
              className="flex items-center justify-between px-2 py-1.5 cursor-pointer hover:bg-accent rounded-sm"
              onClick={(e) => { e.preventDefault(); handleToggleBoost(); }}
            >
              <div className="flex items-center">
                <Zap className="mr-2 h-4 w-4" />
                <span className="text-sm">Enable Boosting</span>
              </div>
              <Switch
                checked={boostEnabled}
                disabled={togglingBoost}
                onCheckedChange={() => handleToggleBoost()}
                onClick={(e) => e.stopPropagation()}
                className="ml-2 scale-75"
              />
            </div>
          )}

          {/* Seed the page (podcast page only) */}
          {onSeedPage && (
            <DropdownMenuItem
              onClick={onSeedPage}
              className="cursor-pointer"
            >
              <Sprout className="mr-2 h-4 w-4" />
              {seedPageLabel}
            </DropdownMenuItem>
          )}

          {/* Legacy "Seed with AI" (SeedPageModal: page layout/nominees) REMOVED for
              non-nomination surfaces — the podcast page uses the unified Seed/Manage
              modals below. Kept only where a non-podcast caller still wires it. */}
          {onSeedSuccess && podcast && context !== "podcast" && (
            <DropdownMenuItem
              onClick={() => setSeedModalOpen(true)}
              className="cursor-pointer"
            >
              <Sprout className="mr-2 h-4 w-4" />
              Seed with AI
            </DropdownMenuItem>
          )}

          {/* Seed with AI — podcast page, unified SeedingModal (description,
              categories, host & socials, similar, topics, clips, deep dives). */}
          {context === "podcast" && podcast && (
            <DropdownMenuItem
              onClick={() => setSeedPodcastOpen(true)}
              className="cursor-pointer"
            >
              <Sprout className="mr-2 h-4 w-4" />
              Seed with AI
            </DropdownMenuItem>
          )}

          {/* Manage — podcast page, unified ManageModal (content + page layout). */}
          {context === "podcast" && podcast && (
            <DropdownMenuItem
              onClick={() => setManagePodcastOpen(true)}
              className="cursor-pointer"
            >
              <LayoutGrid className="mr-2 h-4 w-4" />
              Manage
            </DropdownMenuItem>
          )}

          {/* Seed with AI (nomination context only).
              Gated on a nominee IDENTITY (profile id OR handle), not the handle
              alone, so an X-less nominee can be seeded. The seeding flow is
              Configure → Generate → Review and never reads existing rows, so it
              is safe for them; Manage page (below) is NOT — see its comment. */}
          {context === "nomination" && onSeedNominationSuccess && podcast && (speaker?.id || speaker?.x_handle) && (
            <DropdownMenuItem
              onClick={() => setSeedNominationOpen(true)}
              className="cursor-pointer"
            >
              <Sprout className="mr-2 h-4 w-4" />
              Seed with AI
            </DropdownMenuItem>
          )}

          {/* Manage page (nomination context only). */}
          {context === "nomination" && onSeedNominationSuccess && podcast && canManageNomination && (
            <DropdownMenuItem
              onClick={() => setManageOpen(true)}
              className="cursor-pointer"
            >
              <LayoutGrid className="mr-2 h-4 w-4" />
              Manage page
            </DropdownMenuItem>
          )}

          {/* Seed with AI — speaker page, unified SeedingModal (bio, socials,
              "what people are saying"). */}
          {showSpeakerSeeding && (
            <DropdownMenuItem
              onClick={() => setSeedSpeakerOpen(true)}
              className="cursor-pointer"
            >
              <Sprout className="mr-2 h-4 w-4" />
              Seed with AI
            </DropdownMenuItem>
          )}

          {/* Manage page — speaker page, unified ManageModal (content + page layout). */}
          {showSpeakerSeeding && (
            <DropdownMenuItem
              onClick={() => setManageSpeakerOpen(true)}
              className="cursor-pointer"
            >
              <LayoutGrid className="mr-2 h-4 w-4" />
              Manage page
            </DropdownMenuItem>
          )}

          {/* Separator after page-level actions */}
          {(showEditLayout || showNominationLayoutEdit || showManageHosts || showManageSponsors || onSeedPage || onSeedSuccess || (context === "nomination" && onSeedNominationSuccess && podcast && (speaker?.id || speaker?.x_handle)) || showSpeakerSeeding) && <DropdownMenuSeparator />}

          {/* Bulk Nominations */}
          {tools.showBulkNominations && (
            <DropdownMenuItem
              onClick={() => setBulkNominationsModalOpen(true)}
              className="cursor-pointer"
            >
              <Users className="mr-2 h-4 w-4" />
              <div className="flex flex-col">
                <span>Bulk Create Nominations</span>
                <span className="text-xs text-muted-foreground">
                  {context === "podcast" ? "Select speakers" : "Select podcasts"}
                </span>
              </div>
            </DropdownMenuItem>
          )}

          {/* Add Votes (nomination only) */}
          {tools.showAddVotes && podcast && (speaker || speakerProfile) && (
            <DropdownMenuItem
              onClick={() => setAddVotesModalOpen(true)}
              className="cursor-pointer"
            >
              <UserPlus className="mr-2 h-4 w-4" />
              Add Votes
            </DropdownMenuItem>
          )}

          {/* Separator before voter tools */}
          {(tools.showAddVoterFromCSV || tools.showAddVoterFromTweet) && (
            <DropdownMenuSeparator />
          )}

          {/* Add Voters from CSV (podcast only) */}
          {tools.showAddVoterFromCSV && (
            <DropdownMenuItem
              onClick={() => setAddVoterFromCSVModalOpen(true)}
              className="cursor-pointer"
            >
              <FileText className="mr-2 h-4 w-4" />
              Add Voters from CSV
            </DropdownMenuItem>
          )}

          {/* Add Voters from Tweet (podcast only) */}
          {tools.showAddVoterFromTweet && (
            <DropdownMenuItem
              onClick={() => setAddVoterFromTweetModalOpen(true)}
              className="cursor-pointer"
            >
              <Upload className="mr-2 h-4 w-4" />
              Add Voters from Tweet
            </DropdownMenuItem>
          )}

          {/* Separator before embed media */}
          {tools.showEmbedMedia && (
            <DropdownMenuSeparator />
          )}

          {/* Embed Media — hidden on podcast (the unified Manage modal owns clips /
              community highlights there). Still available on nomination/speaker. */}
          {tools.showEmbedMedia && context !== "podcast" && (
            <DropdownMenuItem
              onClick={() => setEmbedMediaModalOpen(true)}
              className="cursor-pointer"
            >
              <FileVideo className="mr-2 h-4 w-4" />
              <div className="flex flex-col">
                <span>Embed Media</span>
                <span className="text-xs text-muted-foreground">
                  {context === "nomination" && "Nomination page"}
                  {context === "speaker" && "Speaker page"}
                </span>
              </div>
            </DropdownMenuItem>
          )}

          {/* Deep Dive Links — hidden on podcast (the unified Manage modal owns deep
              dives there). Still available on nomination/speaker. */}
          {tools.showEmbedMedia && context !== "podcast" && (
            <DropdownMenuItem
              onClick={() => setDeepDiveLinksModalOpen(true)}
              className="cursor-pointer"
            >
              <Link2 className="mr-2 h-4 w-4" />
              <div className="flex flex-col">
                <span>Deep Dive Links</span>
                <span className="text-xs text-muted-foreground">
                  {context === "nomination" && "Nomination page"}
                  {context === "speaker" && "Speaker page"}
                </span>
              </div>
            </DropdownMenuItem>
          )}

          {/* Replace Photo (nomination or speaker context) */}
          {showReplacePhoto && (
            <DropdownMenuItem
              onClick={() => setReplacePhotoOpen(true)}
              className="cursor-pointer"
            >
              <Upload className="mr-2 h-4 w-4" />
              Replace photo
            </DropdownMenuItem>
          )}

          {/* Set Hosts Podcast (speaker context only) */}
          {context === "speaker" && speakerProfile?.x_handle && (
            <DropdownMenuItem
              onClick={() => setSetHostsPodcastOpen(true)}
              className="cursor-pointer"
            >
              <Podcast className="mr-2 h-4 w-4" />
              Set hosts podcast
            </DropdownMenuItem>
          )}

          {/* See the page as a fan does: every admin control hides until the
              admin leaves the mode from the banner at the top. */}
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => setViewAsFan(true)} className="cursor-pointer">
            <Eye className="mr-2 h-4 w-4" />
            {VIEW_AS_FAN_COPY.enter}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {/* Modals */}

      {/* Edit Layout Modal (podcast page only) */}
      {showEditLayout && podcast && (
        <EditPageLayoutModal
          open={editLayoutModalOpen}
          onOpenChange={setEditLayoutModalOpen}
          podcast={{ ...podcast, page_config: pageConfig }}
          pageVariant={pageVariant}
          onSuccess={(config) => {
            onLayoutSaved?.(config);
          }}
        />
      )}

      {/* Embed Media Modal */}
      {tools.showEmbedMedia && (
        <PodcastEmbeddedMediaManager
          open={embedMediaModalOpen}
          onOpenChange={(open) => {
            const wasOpen = embedMediaModalOpen;
            setEmbedMediaModalOpen(open);
            if (!open && wasOpen && onEmbedMediaSuccess) {
              onEmbedMediaSuccess();
            }
          }}
          initialMode="add"
          podcast={podcast}
          speaker={speaker || (speakerProfile ? {
            x_handle: speakerProfile.x_handle || "",
            first_name: speakerProfile.first_name,
            last_name: speakerProfile.last_name,
            image_url: speakerProfile.image_url,
          } : undefined)}
          assetType="media"
        />
      )}

      {/* Deep Dive Links Modal */}
      {tools.showEmbedMedia && (
        <PodcastEmbeddedMediaManager
          open={deepDiveLinksModalOpen}
          onOpenChange={(open) => {
            const wasOpen = deepDiveLinksModalOpen;
            setDeepDiveLinksModalOpen(open);
            if (!open && wasOpen && onEmbedMediaSuccess) {
              onEmbedMediaSuccess();
            }
          }}
          initialMode="add"
          podcast={podcast}
          speaker={speaker || (speakerProfile ? {
            x_handle: speakerProfile.x_handle || "",
            first_name: speakerProfile.first_name,
            last_name: speakerProfile.last_name,
            image_url: speakerProfile.image_url,
          } : undefined)}
          assetType="link"
        />
      )}

      {/* Add Votes Modal */}
      {tools.showAddVotes && podcast && (speaker || speakerProfile) && (
        <AddVotesForNomination
          open={addVotesModalOpen}
          onOpenChange={setAddVotesModalOpen}
          podcast={podcast}
          speaker={speaker || (speakerProfile ? {
            x_handle: speakerProfile.x_handle || "",
            first_name: speakerProfile.first_name,
            last_name: speakerProfile.last_name,
            image_url: speakerProfile.image_url,
          } : undefined)!}
          onSuccess={handleSuccess}
        />
      )}

      {/* Add Voter from Tweet Modal */}
      {tools.showAddVoterFromTweet && (
        <AddVoterFromTweetDialog
          open={addVoterFromTweetModalOpen}
          onOpenChange={setAddVoterFromTweetModalOpen}
          podcast={context === "podcast" && podcast ? {
            id: podcast.id,
            name: podcast.name,
            slug: podcast.slug,
            image_url: podcast.image_url,
          } : undefined}
        />
      )}

      {/* Add Voter from CSV Modal */}
      {tools.showAddVoterFromCSV && (
        <AddVoterFromCSVDialog
          open={addVoterFromCSVModalOpen}
          onOpenChange={setAddVoterFromCSVModalOpen}
        />
      )}

      {/* Bulk Nominations Modal */}
      {tools.showBulkNominations && (
        <Dialog open={bulkNominationsModalOpen} onOpenChange={setBulkNominationsModalOpen}>
          <DialogContent
            className="max-w-4xl max-h-[90vh] overflow-y-auto p-0 border-0"
            onOpenAutoFocus={(e) => e.preventDefault()}
          >
            <BulkNominationsTool
              preselectedPodcast={context === "podcast" && podcast ? {
                id: podcast.id,
                name: podcast.name,
                slug: podcast.slug,
                image_url: podcast.image_url,
              } : undefined}
              preselectedSpeaker={
                context === "speaker" && speakerProfile && speakerProfile.x_handle ? {
                  id: speakerProfile.id,
                  first_name: speakerProfile.first_name,
                  last_name: speakerProfile.last_name,
                  image_url: speakerProfile.image_url,
                  x_handle: speakerProfile.x_handle,
                } : undefined
              }
            />
          </DialogContent>
        </Dialog>
      )}

      {/* Seed Page Modal */}
      {onSeedSuccess && podcast && (
        <SeedPageModal
          open={seedModalOpen}
          onOpenChange={setSeedModalOpen}
          podcastId={podcast.id}
          podcastName={podcast.name}
          feedUrl={podcast.feed_url}
          currentPageConfig={pageConfig ?? null}
          podcastCategories={podcastCategories}
          onSuccess={(data) => {
            onSeedSuccess(data);
            onPageConfigChange?.(data.config);
            setSeedModalOpen(false);
          }}
        />
      )}

      {/* Seed with AI — nomination page-level entry.
          TRANSITIONAL (Phase 6 → 7): this single entry point now opens the new
          unified SeedingModal so we can validate it against real data in
          production before rolling it out everywhere. The legacy
          SeedNominationModal is retired HERE only — NominationSeedingSection
          still uses it. The new modal owns its own state (useSeedingFlow) and
          reloads the page on save, so there is no onSuccess callback; mount it
          only while open. Gating is unchanged (onSeedNominationSuccess still
          signals "this nomination is seedable"), so menu visibility is the same. */}
      {context === "nomination" && onSeedNominationSuccess && podcast && (speaker?.id || speaker?.x_handle) && seedNominationOpen && (
        <SeedingModal
          surface="nomination"
          context={{
            podcast_id: podcast.id,
            podcast_name: podcast.name,
            // profile_id is the write/identity key (the only one that works for an
            // X-less nominee); x_handle rides along for prompt hydration, where ""
            // reads as "this nominee has no X account".
            profile_id: speaker.id,
            x_handle: speaker.x_handle,
            nominee_name: [speaker.first_name, speaker.last_name].filter(Boolean).join(" ") || undefined,
          }}
          onOpenChange={setSeedNominationOpen}
        />
      )}

      {/* Manage page — nomination page-level entry (Phase D).
          Unmount-on-close is REQUIRED: ManageModal fetches fresh page_config on
          mount, so conditional mount (not an open prop) ensures the next open
          always sees up-to-date data. */}
      {context === "nomination" && onSeedNominationSuccess && podcast && speaker && canManageNomination && manageOpen && (
        <ManageModal
          context={{
            podcast_id: podcast.id,
            podcast_name: podcast.name,
            // The profile id keys the save; the slug (or id) keys the section reads.
            profile_id: speaker.id,
            profile_slug: speaker.slug ?? undefined,
            x_handle: speaker.x_handle,
            nominee_name: [speaker.first_name, speaker.last_name].filter(Boolean).join(" ") || undefined,
          }}
          onClose={() => setManageOpen(false)}
        />
      )}

      {/* Seed Content (AI) — podcast page entry (unified SeedingModal,
          surface="podcast"). Content sections write single-row UPDATEs to the
          podcasts table; no nominee, so x_handle is omitted. Mount only while
          open; the modal owns its own state and reloads on save. */}
      {context === "podcast" && podcast && seedPodcastOpen && (
        <SeedingModal
          surface="podcast"
          context={{
            podcast_id: podcast.id,
            podcast_name: podcast.name,
            podcast_slug: podcast.slug,
            podcast_description: podcast.description ?? null,
          }}
          onOpenChange={setSeedPodcastOpen}
        />
      )}

      {/* Manage Content — podcast page entry (unified ManageModal). Unmount-on-close
          so each open re-fetches fresh podcast content via the sections' loadRows. */}
      {context === "podcast" && podcast && managePodcastOpen && (
        <ManageModal
          surface="podcast"
          context={{
            podcast_id: podcast.id,
            podcast_name: podcast.name,
            podcast_slug: podcast.slug,
            podcast_description: podcast.description ?? null,
          }}
          onClose={() => setManagePodcastOpen(false)}
        />
      )}

      {/* Seed Content (AI) — speaker page entry (unified SeedingModal,
          surface="speaker"). Bio/socials write single-row UPDATEs to profiles;
          "what people are saying" writes podcast_embedded_media rows (podcast_id
          NULL). Mount only while open; the modal owns its own state and reloads
          on save. */}
      {showSpeakerSeeding && speakerProfile && seedSpeakerOpen && (
        <SeedingModal
          surface="speaker"
          context={{
            profile_id: speakerProfile.id,
            profile_slug: speakerProfile.slug ?? undefined,
            speaker_name: [speakerProfile.first_name, speakerProfile.last_name].filter(Boolean).join(" ") || undefined,
            x_handle: speakerProfile.x_handle,
          }}
          onOpenChange={setSeedSpeakerOpen}
        />
      )}

      {/* Manage Content — speaker page entry (unified ManageModal). Unmount-on-close
          so each open re-fetches fresh profile content via the sections' loadRows. */}
      {showSpeakerSeeding && speakerProfile && manageSpeakerOpen && (
        <ManageModal
          surface="speaker"
          context={{
            profile_id: speakerProfile.id,
            profile_slug: speakerProfile.slug ?? undefined,
            speaker_name: [speakerProfile.first_name, speakerProfile.last_name].filter(Boolean).join(" ") || undefined,
            x_handle: speakerProfile.x_handle,
          }}
          onClose={() => setManageSpeakerOpen(false)}
        />
      )}

      {/* Replace Speaker Photo Modal (nomination or speaker context) */}
      {(() => {
        if (!replacePhotoIdentifier) return null;
        return (
          <ReplaceSpeakerPhotoModal
            open={replacePhotoOpen}
            onOpenChange={setReplacePhotoOpen}
            identifier={replacePhotoIdentifier}
            onUploaded={(newImageUrl) => {
              onSpeakerPhotoUpdated?.(newImageUrl);
              onSuccess?.();
            }}
          />
        );
      })()}

      {/* Set Hosts Podcast Modal (speaker context only) */}
      {context === "speaker" && speakerProfile?.x_handle && (
        <SetHostsPodcastModal
          open={setHostsPodcastOpen}
          onOpenChange={setSetHostsPodcastOpen}
          xHandle={speakerProfile.x_handle}
          currentHostedPodcasts={speakerProfile.hosted_podcasts}
          onSaved={() => onSuccess?.()}
        />
      )}
    </>
  );
}
