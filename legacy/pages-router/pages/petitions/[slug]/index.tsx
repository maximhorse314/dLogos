import { useEffect, useState, useRef, createRef, useCallback } from "react";
import React from "react";
import Link from "next/link";
import { useRouter, useParams } from "next/navigation";
import { useRouter as useNextRouter } from "next/router";
import useSWR from "swr";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ExpandableDescription } from "@/components/petition/ExpandableDescription";
import { SpeakerCard, SpeakerCardHandle } from "@/components/petition/SpeakerCard";
import { StickyHeader } from "@/components/petition/StickyHeader";
import { ReloadIcon } from "@radix-ui/react-icons";
import { InfoIcon, EyeOff, ExternalLink } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { PetitionSignaturesTable } from "@/components/petition/PetitionSignaturesTable";
import { FeaturedCommentsTable } from "@/components/petition/FeaturedCommentsTable";
import { toast } from "@/components/ui/use-toast";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useSignatureData } from "@/hooks/useSignatureData";
import { useAuthState } from "@/hooks/useAuthState";
import useSWRMutation from "swr/mutation";
import { ShareDialog } from "@/components/ShareDialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import SharePetitionButtons from "@/components/SharePetitionButtons";
import { frontendAuthService } from "@/services/frontendAuthService";
import Head from "next/head";
import { loadPetitionBySlug, loadPetitions, loadPetitionById } from "@/lib/load-petitions";
import { RecentSignersCarousel } from "@/components/petition/RecentSignersCarousel";
import { ScheduledEvent } from "@/components/petition/ScheduledEvent";
import { ensureAbsoluteUrl, getPetitionUrl } from "@/utils/url-helpers";
import { formatCurrency } from "@/utils/utils";
import { RightPanel } from "@/components/panel/RightPanel";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import NavigationBar from "@/components/petition/NavigationBar";
import { SignPetitionCard } from "@/components/petition/SignPetitionCard";
import { KeyAmplifiers } from "@/components/petition/KeyAmplifiers";
import { ChevronRight } from "lucide-react";
import { MediaGrid } from "@/components/petition/MediaGrid";
import { CrowdsourceMedia, CrowdsourceMediaHandle } from "@/components/petition/CrowdsourceMedia";
import { HighlightTweet } from "@/components/HighlightTweet";
import { SharePetitionBanner } from "@/components/petition/SharePetitionBanner";
import { TopContributorsBanner } from "@/components/petition/TopContributorsBanner";
import { captureEvent } from "@/utils/analytics";
import TopContentCarousel from "@/components/TopContentCarousel";
import { getFEAccessToken } from "@/utils/auth";
import { GetStaticProps, GetStaticPaths } from "next";
import { validate as validateUUID } from "uuid";

// Legacy petition interfaces
import type {
  Petition,
  PetitionSignature,
} from "@/interfaces/petition";
import { AuthenticationDialog } from "@/components/auth/AuthenticationDialog";
import { createBackendSupabaseClient } from "@/services/backendAuthService";

// Campaign imports
import { Button as ShadcnButton } from "@/components/ui/button";
import { Button as AtomButton } from "@/components/ui/atoms/button/Button";
import { CardContent } from "@/components/ui/card";
import { ExternalLink as LinkIcon, PenLine, Pencil, Check, X, Loader2, Share2, Radio, UserPlus } from "lucide-react";
import { Share1Icon } from "@radix-ui/react-icons";
import { AnimatePresence, motion } from "framer-motion";
import { toast as sonnerToast } from "sonner";
import { useCampaign } from "@/hooks/useCampaignData";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { CampaignHero } from "@/components/campaign/CampaignHero";
import { CampaignActivityCarousel } from "@/components/campaign/CampaignActivityCarousel";
import { CampaignMediaSection } from "@/components/campaign/CampaignMediaSection";
import { CampaignVoicesSection } from "@/components/campaign/CampaignVoicesSection";
import { CampaignSignForm } from "@/components/campaign/CampaignSignForm";
import { CampaignInlineShare } from "@/components/campaign/CampaignInlineShare";
import { ChipInModal } from "@/components/campaign/ChipInModal";
import { CampaignVoiceModal } from "@/components/campaign/CampaignVoiceModal";
import { CampaignSpreadModal } from "@/components/campaign/CampaignSpreadModal";
import { CampaignSpreadSection } from "@/components/campaign/CampaignSpreadSection";
import { CampaignUpdatesSection } from "@/components/campaign/CampaignUpdatesSection";
import { CampaignCatalystsSection } from "@/components/campaign/CampaignCatalystsSection";
import { CampaignThankYouOverlay } from "@/components/campaign/CampaignThankYouOverlay";
import { CampaignShareModal } from "@/components/campaign/CampaignShareModal";
import { CampaignFinalShareModal } from "@/components/campaign/CampaignFinalShareModal";
import { CampaignStickyHeader } from "@/components/campaign/CampaignStickyHeader";
import { CampaignInlineCTA } from "@/components/campaign/CampaignInlineCTA";
import { AddSignaturesForCampaign } from "@/components/admin/AddSignaturesForCampaign";
import type {
  CampaignWithCounts,
  CampaignFlowStep,
  CreateCampaignSignatureResponse,
  CampaignSourceLink,
} from "@/interfaces/campaign";

// Legacy petition UUID that should use old code
const LEGACY_PETITION_UUID = "241514b3-13fe-45af-911e-b8a12c93fe3b";

// Custom utility class for hiding scrollbars while maintaining functionality
const noScrollbarStyle = `
  /* Hide scrollbar for Chrome, Safari and Opera */
  .no-scrollbar::-webkit-scrollbar {
    display: none;
  }

  /* Hide scrollbar for IE, Edge and Firefox */
  .no-scrollbar {
    -ms-overflow-style: none;  /* IE and Edge */
    scrollbar-width: none;  /* Firefox */
  }
`;

const textShadowStyle = `
  .text-shadow {
    text-shadow: 0px 2px 4px rgba(0, 0, 0, 0.5);
  }

  .text-shadow-sm {
    text-shadow: 0px 1px 2px rgba(0, 0, 0, 0.5);
  }
`;

// ============================================================================
// CAMPAIGN UI COMPONENTS AND HELPERS
// ============================================================================

// SEO Head component for campaigns
function CampaignSEOHead({
  campaign,
  slug,
}: {
  campaign: CampaignWithCounts | null;
  slug: string;
}) {
  const title = campaign
    ? `${campaign.title} | dLogos`
    : "Petition | dLogos";
  const description = campaign?.hook || "Join the movement.";
  const url = `https://dlogos.xyz/petitions/${slug}`;
  // Use SEO image if set, otherwise fall back to hero image, then default
  const imageUrl = campaign?.seo_image_url || campaign?.hero_image_url || "https://dlogos.xyz/renee_seo.png";

  return (
    <Head>
      <title>{title}</title>
      <meta name="description" content={description} />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <link rel="canonical" href={url} />

      {/* Open Graph */}
      <meta property="og:type" content="website" />
      <meta property="og:url" content={url} />
      <meta property="og:title" content={title} />
      <meta property="og:description" content={description} />
      <meta property="og:image" content={imageUrl} />
      <meta property="og:image:url" content={imageUrl} />
      <meta property="og:image:secure_url" content={imageUrl} />
      <meta property="og:image:width" content="1200" />
      <meta property="og:image:height" content="630" />
      <meta property="og:image:alt" content={title} />
      <meta property="og:image:type" content="image/png" />
      <meta property="og:site_name" content="dLogos" />

      {/* Twitter - MUST use name attribute, not property */}
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:url" content={url} />
      <meta name="twitter:title" content={title} />
      <meta name="twitter:description" content={description} />
      <meta name="twitter:image" content={imageUrl} />
      <meta name="twitter:site" content="@dlogosxyz" />

      {/* No robots meta on purpose: campaigns are indexable (Varand's call,
          2026-08) and sitemap-campaigns.xml submits them. A hardcoded noindex
          here used to keep every campaign out of Google. */}
      <meta name="theme-color" content="#826bff" />
    </Head>
  );
}

// Format helpers for GoFundMe stats
function formatAmount(amount: number): string {
  if (amount >= 1000000) return `$${(amount / 1000000).toFixed(1)}M+`;
  if (amount >= 1000) return `$${Math.round(amount / 1000)}K+`;
  return `$${amount.toLocaleString()}`;
}

function formatDonors(count: number): string {
  if (count >= 1000) return `${(count / 1000).toFixed(1)}K`;
  return count.toLocaleString();
}

// GoFundMe CTA Section - Apple-inspired design
function GoFundMeSection({
  gofundmeUrl,
  amountRaised,
  donorCount,
}: {
  gofundmeUrl: string;
  amountRaised?: number;
  donorCount?: number;
}) {
  return (
    <section className="py-12">
      <div className="rounded-2xl border border-emerald-600/40 bg-gradient-to-b from-emerald-950/20 to-transparent p-8 sm:p-10">
        <div className="flex flex-col items-center text-center max-w-xl mx-auto">
          <h3 className="font-author text-xl sm:text-2xl font-semibold text-white tracking-tight mb-3">
            Support Renee&apos;s Family
          </h3>

          {/* GoFundMe Stats */}
          {amountRaised && amountRaised > 0 && (
            <div className="mb-4">
              <p className="font-author text-2xl sm:text-3xl font-bold text-emerald-400">
                {formatAmount(amountRaised)} raised
              </p>
              {donorCount && donorCount > 0 && (
                <p className="font-dm-sans text-gray-400 text-sm mt-1">
                  by {formatDonors(donorCount)} donors
                </p>
              )}
            </div>
          )}

          <p className="font-dm-sans text-gray-400 text-base sm:text-lg leading-relaxed mb-6">
            Your generosity makes a real difference. All donations go directly to
            Renee&apos;s family through their verified GoFundMe campaign.
          </p>
          <button
            onClick={() => window.open(gofundmeUrl, "_blank", "noopener,noreferrer")}
            className="inline-flex items-center justify-center gap-2.5 px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-base transition-colors duration-200"
          >
            <ExternalLink className="w-4 h-4" />
            Donate on GoFundMe
          </button>
        </div>
      </div>
    </section>
  );
}

// Context Section with collapsible "Why This Matters" subsection
function ContextSection({
  hook,
  description,
  sources,
  campaignSlug,
  isAdmin,
  onUpdate,
}: {
  hook: string;
  description?: string;
  sources?: CampaignSourceLink[];
  campaignSlug: string;
  isAdmin: boolean;
  onUpdate?: (newDescription: string) => void;
}) {
  const [isExpanded, setIsExpanded] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editText, setEditText] = useState(description || "");
  const [isSaving, setIsSaving] = useState(false);

  // Sync editText when description changes (e.g., after save)
  useEffect(() => {
    if (!isEditing) {
      setEditText(description || "");
    }
  }, [description, isEditing]);

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const response = await fetch(`/api/v2/campaigns/${campaignSlug}/metadata`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          description: editText,
        }),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || result.error || "Failed to update");
      }

      sonnerToast.success("Why This Matters updated successfully");
      setIsEditing(false);

      if (onUpdate) {
        onUpdate(editText);
      }
    } catch (error) {
      console.error("Error updating description:", error);
      sonnerToast.error(error instanceof Error ? error.message : "Failed to update");
    } finally {
      setIsSaving(false);
    }
  };

  const handleCancel = () => {
    setEditText(description || "");
    setIsEditing(false);
  };

  // Check if we have description content to show
  const hasDescription = description && description.trim().length > 0;
  const hasSources = sources && sources.length > 0;
  const sortedSources = hasSources
    ? [...sources].sort((a, b) => a.index - b.index)
    : [];

  return (
    <section className="space-y-4">
      {/* Main header */}
      <h2 className="font-author text-3xl sm:text-4xl font-semibold text-gray-900 dark:text-white tracking-tight">
        The Context
      </h2>

      {/* Hook paragraph */}
      <p className="text-base sm:text-lg text-gray-600 dark:text-gray-400 leading-relaxed">
        {hook}
      </p>

      {/* Read more / Show less button */}
      {(hasDescription || isAdmin) && (
        <ShadcnButton
          variant="link"
          size="sm"
          onClick={() => setIsExpanded(!isExpanded)}
          className="text-purple-600 dark:text-purple-400 hover:text-purple-700 dark:hover:text-purple-300 p-0 h-auto font-medium"
        >
          {isExpanded ? "Show less" : "Read more"}
        </ShadcnButton>
      )}

      {/* Collapsible "Why This Matters" subsection */}
      {isExpanded && (
        <div className="pt-4 space-y-4 border-t border-gray-200 dark:border-gray-800">
          {/* Subsection header with admin edit */}
          <div className="flex items-center justify-between">
            <h3 className="font-author text-xl sm:text-2xl font-semibold text-gray-900 dark:text-white tracking-tight">
              Why This Matters
            </h3>
            {isAdmin && !isEditing && (
              <ShadcnButton
                variant="ghost"
                size="sm"
                onClick={() => setIsEditing(true)}
                className="gap-2 text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200"
              >
                <Pencil className="w-4 h-4" />
                Edit
              </ShadcnButton>
            )}
          </div>

          {isEditing ? (
            <div className="space-y-3">
              <Textarea
                value={editText}
                onChange={(e) => setEditText(e.target.value)}
                className="min-h-[200px] resize-y"
                placeholder="Enter why this matters... (HTML supported)"
              />
              <div className="flex gap-2">
                <ShadcnButton
                  onClick={handleSave}
                  disabled={isSaving || !editText.trim()}
                  size="sm"
                  className="gap-2"
                >
                  {isSaving ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Saving...
                    </>
                  ) : (
                    <>
                      <Check className="w-4 h-4" />
                      Save
                    </>
                  )}
                </ShadcnButton>
                <ShadcnButton
                  onClick={handleCancel}
                  disabled={isSaving}
                  variant="outline"
                  size="sm"
                  className="gap-2"
                >
                  <X className="w-4 h-4" />
                  Cancel
                </ShadcnButton>
              </div>
            </div>
          ) : hasDescription ? (
            <div className="space-y-4">
              <div className="prose prose-gray dark:prose-invert max-w-none whitespace-pre-line">
                <div dangerouslySetInnerHTML={{ __html: description }} />
              </div>

              {/* Sources */}
              {hasSources && (
                <div className="pt-4 border-t border-gray-200 dark:border-gray-800">
                  <h4 className="font-author text-sm font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wide mb-3">
                    Sources
                  </h4>
                  <ul className="space-y-1.5">
                    {sortedSources.map((source) => (
                      <li key={source.id} className="flex items-start gap-2 text-sm">
                        <span className="text-gray-400 dark:text-gray-500 mt-1">•</span>
                        <a
                          href={source.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-purple-600 dark:text-purple-400 hover:text-purple-700 dark:hover:text-purple-300 hover:underline"
                        >
                          {source.title}
                          {source.source && (
                            <span className="text-gray-500 dark:text-gray-500 ml-1">
                              ({source.source})
                            </span>
                          )}
                        </a>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          ) : (
            <p className="text-gray-500 dark:text-gray-400 italic">
              No additional context added yet.
            </p>
          )}
        </div>
      )}
    </section>
  );
}

// Session storage keys for persisting flow state across auth re-renders
const FLOW_STORAGE_KEY = "campaignFlowState";

interface FlowStorageState {
  flowStep: CampaignFlowStep | null;
  signatureData: CreateCampaignSignatureResponse | null;
  firstName: string;
  slug: string;
}

function saveFlowState(state: FlowStorageState) {
  if (typeof window !== "undefined") {
    sessionStorage.setItem(FLOW_STORAGE_KEY, JSON.stringify(state));
  }
}

function loadFlowState(slug: string): FlowStorageState | null {
  if (typeof window === "undefined") return null;
  try {
    const stored = sessionStorage.getItem(FLOW_STORAGE_KEY);
    if (!stored) return null;
    const state = JSON.parse(stored) as FlowStorageState;
    // Only restore if same campaign
    if (state.slug !== slug) return null;
    return state;
  } catch {
    return null;
  }
}

function clearFlowState() {
  if (typeof window !== "undefined") {
    sessionStorage.removeItem(FLOW_STORAGE_KEY);
  }
}

// localStorage for persistent signature data (survives page refreshes/email clicks)
const SIGNATURE_STORAGE_PREFIX = "campaignSignature_";

interface StoredSignatureData {
  signatureId: string;
  inviteCode: string;
  firstName: string;
  campaignTitle?: string;
  signatureCount?: number;
}

function saveSignatureToStorage(slug: string, data: StoredSignatureData) {
  if (typeof window !== "undefined") {
    localStorage.setItem(`${SIGNATURE_STORAGE_PREFIX}${slug}`, JSON.stringify(data));

    // Also save in format for sidebar (campaign_signature_{slug})
    localStorage.setItem(
      `campaign_signature_${slug}`,
      JSON.stringify({
        id: data.signatureId,
        invite_code: data.inviteCode,
        first_name: data.firstName,
        campaign_title: data.campaignTitle,
        signature_count: data.signatureCount,
        created_at: new Date().toISOString(),
      })
    );

    // Dispatch event for sidebar to update
    window.dispatchEvent(new CustomEvent("campaignSigned"));
  }
}

function loadSignatureFromStorage(slug: string): StoredSignatureData | null {
  if (typeof window === "undefined") return null;
  try {
    const stored = localStorage.getItem(`${SIGNATURE_STORAGE_PREFIX}${slug}`);
    if (!stored) return null;
    return JSON.parse(stored) as StoredSignatureData;
  } catch {
    return null;
  }
}

// ============================================================================
// CAMPAIGN PAGE COMPONENT
// ============================================================================

interface CampaignPageProps {
  initialCampaign: CampaignWithCounts;
  slug: string;
}

function CampaignPageView({ initialCampaign, slug }: CampaignPageProps) {
  const router = useNextRouter();

  // Auth state - only show signed state if user is logged in
  const { userSignedIn } = useAuthState();

  // Admin check
  const { isAdmin } = useIsAdmin();

  // Campaign data with SWR for real-time updates
  const { campaign, mutate } = useCampaign(slug);
  const campaignData = campaign || initialCampaign;

  // Track if we've handled the action param (to prevent re-triggering)
  const actionHandledRef = useRef(false);

  // Modal flow state - always initialize to null to avoid hydration mismatch
  const [flowStep, setFlowStepInternal] = useState<CampaignFlowStep | null>(null);
  const [signatureData, setSignatureDataInternal] = useState<CreateCampaignSignatureResponse | null>(null);
  const [firstName, setFirstNameInternal] = useState("");

  // Thank you overlay state
  const [showThankYou, setShowThankYou] = useState(false);
  const [showMobileShareModal, setShowMobileShareModal] = useState(false);

  // Sticky header visibility state
  const [showStickyHeader, setShowStickyHeader] = useState(false);

  // Mobile sticky footer visibility state
  const [showMobileFooter, setShowMobileFooter] = useState(false);

  // Admin add signatures modal state
  const [addSignaturesOpen, setAddSignaturesOpen] = useState(false);

  // Wrapped setters that also persist to sessionStorage
  const setFlowStep = useCallback((step: CampaignFlowStep | null) => {
    setFlowStepInternal(step);
    if (step === null) {
      clearFlowState();
    } else {
      setSignatureDataInternal((sig) => {
        setFirstNameInternal((name) => {
          saveFlowState({ flowStep: step, signatureData: sig, firstName: name, slug });
          return name;
        });
        return sig;
      });
    }
  }, [slug]);

  const setSignatureData = useCallback((sig: CreateCampaignSignatureResponse | null) => {
    setSignatureDataInternal(sig);
    if (sig) {
      setFlowStepInternal((step) => {
        setFirstNameInternal((name) => {
          saveFlowState({ flowStep: step, signatureData: sig, firstName: name, slug });
          return name;
        });
        return step;
      });
    }
  }, [slug]);

  const setFirstName = useCallback((name: string) => {
    setFirstNameInternal(name);
    setFlowStepInternal((step) => {
      setSignatureDataInternal((sig) => {
        if (step) {
          saveFlowState({ flowStep: step, signatureData: sig, firstName: name, slug });
        }
        return sig;
      });
      return step;
    });
  }, [slug]);

  // Ref for scroll to sign form
  const signFormRef = useRef<HTMLDivElement>(null);
  const desktopSignFormRef = useRef<HTMLDivElement>(null);
  const voicesSectionRef = useRef<HTMLElement>(null);
  const catalystsSectionRef = useRef<HTMLDivElement>(null);

  // Stored signature ID for returning visitors (from localStorage)
  const [storedSignatureId, setStoredSignatureId] = useState<string | undefined>();

  // Restore flow state from sessionStorage on mount (handles auth re-renders)
  useEffect(() => {
    const stored = loadFlowState(slug);
    if (stored && stored.flowStep) {
      setFlowStepInternal(stored.flowStep);
      setSignatureDataInternal(stored.signatureData);
      setFirstNameInternal(stored.firstName);
    }

    // Also load signature from localStorage for returning visitors
    const storedSig = loadSignatureFromStorage(slug);
    if (storedSig?.signatureId) {
      setStoredSignatureId(storedSig.signatureId);
    }
  }, [slug]);

  const handleSignClick = useCallback(() => {
    // Check if we're on desktop (lg breakpoint = 1024px)
    const isDesktop = window.innerWidth >= 1024;
    const targetRef = isDesktop ? desktopSignFormRef : signFormRef;

    targetRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    // Focus the first name input within the correct form container after scroll completes
    setTimeout(() => {
      const firstNameInput = targetRef.current?.querySelector("#firstName") as HTMLInputElement;
      firstNameInput?.focus();
    }, 500);
  }, []);

  const handleCatalystsClick = useCallback(() => {
    catalystsSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  // Scroll listener for sticky header visibility
  useEffect(() => {
    const appShellMain = document.querySelector("[data-app-shell-main]");
    const appScrollContainer = document.getElementById("app-scroll-container");

    const handleScroll = () => {
      const scrollY = appShellMain?.scrollTop || appScrollContainer?.scrollTop || window.scrollY;
      setShowStickyHeader(scrollY > 300 && !flowStep);
    };

    handleScroll();

    window.addEventListener("scroll", handleScroll, { passive: true });
    appShellMain?.addEventListener("scroll", handleScroll, { passive: true });
    appScrollContainer?.addEventListener("scroll", handleScroll, { passive: true });

    return () => {
      window.removeEventListener("scroll", handleScroll);
      appShellMain?.removeEventListener("scroll", handleScroll);
      appScrollContainer?.removeEventListener("scroll", handleScroll);
    };
  }, [flowStep]);

  // Intersection observer for mobile sign form - show footer when scrolled past
  useEffect(() => {
    // Only run on mobile (lg breakpoint = 1024px)
    if (typeof window === "undefined") return;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          // Show mobile footer when sign form is NOT visible (scrolled past)
          // Hide footer when sign form IS visible (scrolled back up)
          setShowMobileFooter(!entry.isIntersecting);
        });
      },
      {
        // Use a small threshold so it triggers when the form is mostly out of view
        threshold: 0,
        // Add some margin to trigger slightly before/after the element
        rootMargin: "0px",
      }
    );

    const signFormElement = signFormRef.current;
    if (signFormElement) {
      observer.observe(signFormElement);
    }

    return () => {
      if (signFormElement) {
        observer.unobserve(signFormElement);
      }
    };
  }, []);

  const handleSignSuccess = useCallback(
    (signature: CreateCampaignSignatureResponse) => {
      setSignatureData(signature);
      setFirstName(signature.first_name || "Supporter");
      setShowThankYou(true);
      mutate();

      saveSignatureToStorage(slug, {
        signatureId: signature.id,
        inviteCode: signature.invite_code || "",
        firstName: signature.first_name || "Supporter",
        campaignTitle: campaignData?.title,
        signatureCount: campaignData?.signature_count,
      });

      captureEvent("campaign_v1:sign_success", {
        campaign_slug: slug,
        signature_id: signature.id,
      });
    },
    [slug, mutate, setSignatureData, setFirstName, campaignData]
  );

  const handleThankYouComplete = useCallback(() => {
    setShowThankYou(false);
    setFlowStep("share");
  }, [setFlowStep]);

  // Handle ?action=voice deep link (from email CTA)
  useEffect(() => {
    if (actionHandledRef.current) return;
    if (!router.isReady) return;

    const action = router.query.action;
    if (action !== "voice") return;

    actionHandledRef.current = true;

    const storedSignature = loadSignatureFromStorage(slug);

    if (storedSignature) {
      setSignatureDataInternal({
        id: storedSignature.signatureId,
        campaign_id: "",
        display_name: "",
        is_public: true,
        invite_code: storedSignature.inviteCode,
        first_name: storedSignature.firstName,
      } as CreateCampaignSignatureResponse);
      setFirstNameInternal(storedSignature.firstName);
      setFlowStepInternal("voice");

      captureEvent("campaign_v1:voice_deeplink", {
        campaign_slug: slug,
        signature_id: storedSignature.signatureId,
      });

      router.replace(`/petitions/${slug}`, undefined, { shallow: true });
    } else {
      setTimeout(() => {
        signFormRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 100);

      router.replace(`/petitions/${slug}`, undefined, { shallow: true });
    }
  }, [router.isReady, router.query.action, slug, router]);

  // Lock body scroll when any flow modal is active
  useEffect(() => {
    if (flowStep) {
      const scrollY = window.scrollY;
      const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
      document.body.style.position = "fixed";
      document.body.style.top = `-${scrollY}px`;
      document.body.style.width = "100%";
      document.body.style.paddingRight = `${scrollbarWidth}px`;
      document.body.style.overflow = "hidden";

      return () => {
        document.body.style.position = "";
        document.body.style.top = "";
        document.body.style.width = "";
        document.body.style.paddingRight = "";
        document.body.style.overflow = "";
        window.scrollTo(0, scrollY);
      };
    }
  }, [flowStep]);

  const handleChipInNext = useCallback(() => {
    setFlowStep("voice");
  }, [setFlowStep]);

  // Voice is now last - completes the flow
  const handleVoiceComplete = useCallback(() => {
    clearFlowState();
    setFlowStepInternal(null);
    setSignatureDataInternal(null);
  }, []);

  const handleVoiceBack = useCallback(() => {
    setFlowStep("spread");
  }, [setFlowStep]);

  const handleSpreadBack = useCallback(() => {
    setFlowStep("share");
  }, [setFlowStep]);

  // Spread completes → go to Voice (final step)
  const handleSpreadComplete = useCallback(() => {
    setFlowStep("voice");
  }, [setFlowStep]);

  // Share is first modal after signing - back exits the flow
  const handleShareBack = useCallback(() => {
    clearFlowState();
    setFlowStepInternal(null);
  }, []);

  // Share completes → go to Spread
  const handleShareComplete = useCallback(() => {
    setFlowStep("spread");
  }, [setFlowStep]);

  const handleModalClose = useCallback(() => {
    clearFlowState();
    setFlowStepInternal(null);
  }, []);

  const handleStepClick = useCallback((step: CampaignFlowStep) => {
    if (step === "chip-in" || step === "voice" || step === "spread" || step === "share") {
      setFlowStep(step);
    }
  }, [setFlowStep]);

  const handleVoiceFromCard = useCallback(() => {
    const storedSig = loadSignatureFromStorage(slug);
    if (storedSig) {
      setSignatureDataInternal({
        id: storedSig.signatureId,
        campaign_id: "",
        display_name: "",
        is_public: true,
        invite_code: storedSig.inviteCode,
        first_name: storedSig.firstName,
      } as CreateCampaignSignatureResponse);
      setFirstNameInternal(storedSig.firstName);
    }
    setFlowStep("voice");
  }, [slug, setFlowStep]);

  const handleSpreadFromCard = useCallback(() => {
    const storedSig = loadSignatureFromStorage(slug);
    if (storedSig) {
      setSignatureDataInternal({
        id: storedSig.signatureId,
        campaign_id: "",
        display_name: "",
        is_public: true,
        invite_code: storedSig.inviteCode,
        first_name: storedSig.firstName,
      } as CreateCampaignSignatureResponse);
      setFirstNameInternal(storedSig.firstName);
    }
    setFlowStep("spread");
  }, [slug, setFlowStep]);

  // Stored signature for returning visitors
  const [storedSignature, setStoredSignature] = useState<StoredSignatureData | null>(null);

  useEffect(() => {
    const stored = loadSignatureFromStorage(slug);
    if (stored) {
      setStoredSignature(stored);
    }
  }, [slug]);

  // Derived state: has user signed this campaign?
  const hasSigned = userSignedIn && (!!signatureData || !!storedSignature);
  const signedSignatureData = signatureData
    ? { id: signatureData.id, invite_code: signatureData.invite_code || "", first_name: signatureData.first_name || "" }
    : storedSignature
      ? { id: storedSignature.signatureId, invite_code: storedSignature.inviteCode, first_name: storedSignature.firstName }
      : null;

  if (!campaignData) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <h1 className="font-author text-2xl font-bold text-gray-900 dark:text-white mb-4">
            Petition not found
          </h1>
          <Link href="/" className="text-purple-600 hover:underline">
            Go back home
          </Link>
        </div>
      </div>
    );
  }

  return (
    <>
      <CampaignSEOHead campaign={campaignData} slug={slug} />

      {/* Sticky Header - appears on scroll */}
      <CampaignStickyHeader
        campaignTitle={campaignData.title}
        signatureCount={campaignData.signature_count}
        isVisible={showStickyHeader}
        onShareClick={() => setShowMobileShareModal(true)}
        onSignClick={handleSignClick}
      />

      <div className="min-h-screen bg-white dark:bg-gray-950">
        {/* Main Layout Container */}
        <div className="max-w-6xl mx-auto px-4 py-8 lg:py-12">
          {/* Title - Full Width at Top */}
          <div className="flex items-start justify-between gap-4 mb-8">
            <h1 className="font-author text-3xl sm:text-4xl lg:text-5xl font-bold text-gray-900 dark:text-white leading-tight">
              {campaignData.title}
            </h1>
            {isAdmin && (
              <button
                onClick={() => setAddSignaturesOpen(true)}
                className="flex-shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white bg-gray-100 dark:bg-gray-800 hover:bg-gray-200 dark:hover:bg-gray-700 rounded-lg transition-colors"
              >
                <UserPlus className="w-3.5 h-3.5" />
                Add Signatures
              </button>
            )}
          </div>

          {/* Two Column Layout */}
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-8">
            {/* Left Column - All Content */}
            <div className="lg:col-span-3 space-y-16">
              {/* Hero Photo */}
              <CampaignHero campaign={campaignData} />

              {/* Activity Carousel - Recent Signers */}
              <CampaignActivityCarousel campaignSlug={slug} />

              {/* The Context with collapsible "Why This Matters" */}
              {campaignData.hook && (
                <ContextSection
                  hook={campaignData.hook}
                  description={campaignData.description}
                  sources={campaignData.sources}
                  campaignSlug={slug}
                  isAdmin={isAdmin}
                  onUpdate={(newDescription) => {
                    mutate(
                      { campaign: { ...campaignData, description: newDescription } },
                      false
                    );
                  }}
                />
              )}

              {/* Mobile-only Sign Form */}
              <div className="lg:hidden space-y-4" ref={signFormRef}>
                <div className="space-y-1">
                  <h2 className="font-author text-2xl font-semibold text-gray-900 dark:text-white tracking-tight">
                    Demand More Conversation
                  </h2>
                  <p className="text-sm text-gray-500 dark:text-gray-400">
                    Add your name, then vote for the shows and voices that should cover this topic.
                  </p>
                </div>
                <CampaignSignForm
                  campaignSlug={slug}
                  campaignTitle={campaignData.title}
                  signatureCount={campaignData.signature_count}
                  onSignSuccess={handleSignSuccess}
                  hasSigned={hasSigned}
                  signatureData={signedSignatureData}
                  gofundmeUrl={campaignData.gofundme_url}
                  gofundmeAmountRaised={campaignData.gofundme_amount_raised}
                  gofundmeDonorCount={campaignData.gofundme_donor_count}
                  onVoiceClick={handleVoiceFromCard}
                  onSpreadClick={handleSpreadFromCard}
                  onShareClick={() => setShowMobileShareModal(true)}
                  onCatalystsClick={handleCatalystsClick}
                />
                <CampaignInlineShare
                  campaignSlug={slug}
                  campaignTitle={campaignData.title}
                  inviteCode={signedSignatureData?.invite_code}
                />
              </div>

              {/* Spread the Conversation - Speakers & Podcasts with voting */}
              <CampaignSpreadSection
                campaignSlug={slug}
                campaignTitle={campaignData.title}
                signatureId={signatureData?.id || storedSignatureId}
                onSignClick={handleSignClick}
                inviteCode={signatureData?.invite_code}
              />

              {/* Curated Media (tweets/videos from public figures) */}
              <CampaignMediaSection
                campaignSlug={slug}
                media={campaignData.media}
                onMediaUpdate={() => mutate()}
              />

              {/* Key Catalysts Section */}
              <div ref={catalystsSectionRef}>
                <CampaignCatalystsSection campaignSlug={slug} />
              </div>

              {/* Community Voices (videos + comments table) */}
              <CampaignVoicesSection
                ref={voicesSectionRef}
                campaignSlug={slug}
              />

              {/* Inline CTA after Voices */}
              <CampaignInlineCTA
                hasSigned={hasSigned}
                onSignClick={handleSignClick}
                onSpreadClick={handleSpreadFromCard}
              />
            </div>

            {/* Right Column - Desktop only */}
            <div className="hidden lg:block lg:col-span-2">
              <div ref={desktopSignFormRef} className="lg:sticky lg:top-8 space-y-5">
                <div className="space-y-1">
                  <h2 className="font-author text-2xl font-semibold text-gray-900 dark:text-white tracking-tight">
                    Demand More Conversation
                  </h2>
                  <p className="text-sm text-gray-500 dark:text-gray-400">
                    Add your name, then vote for the shows and voices that should cover this topic.
                  </p>
                </div>
                <CampaignSignForm
                  campaignSlug={slug}
                  campaignTitle={campaignData.title}
                  signatureCount={campaignData.signature_count}
                  onSignSuccess={handleSignSuccess}
                  hasSigned={hasSigned}
                  signatureData={signedSignatureData}
                  gofundmeUrl={campaignData.gofundme_url}
                  gofundmeAmountRaised={campaignData.gofundme_amount_raised}
                  gofundmeDonorCount={campaignData.gofundme_donor_count}
                  onVoiceClick={handleVoiceFromCard}
                  onSpreadClick={handleSpreadFromCard}
                  onShareClick={() => setShowMobileShareModal(true)}
                  onCatalystsClick={handleCatalystsClick}
                />

                {/* Inline Share Buttons */}
                <CampaignInlineShare
                  campaignSlug={slug}
                  campaignTitle={campaignData.title}
                  inviteCode={signedSignatureData?.invite_code}
                />
              </div>
            </div>
          </div>

          {/* Footer: Creation Date and Breadcrumbs */}
          <div className="mt-24 pt-12 border-t border-gray-200 dark:border-gray-800 space-y-4">
            <p className="text-sm text-gray-500 dark:text-gray-400">
              Petition created on January 9th, 2026
            </p>
            <div className="flex items-center gap-2 text-sm">
              <Link
                href="/"
                className="text-purple-600 dark:text-purple-400 hover:text-purple-700 dark:hover:text-purple-300 transition-colors"
              >
                dlogos.xyz
              </Link>
              <span className="text-gray-400 dark:text-gray-600">&gt;</span>
              <span className="text-gray-900 dark:text-white font-medium">
                {campaignData.title}
              </span>
            </div>
          </div>
        </div>

        {/* Mobile Floating CTA - only visible after scrolling past sign form */}
        <div className={`fixed bottom-0 left-0 right-0 p-4 bg-white/95 dark:bg-gray-900/95 backdrop-blur-sm border-t border-gray-200 dark:border-gray-800 lg:hidden z-40 transition-transform duration-300 ${showMobileFooter ? "translate-y-0" : "translate-y-full"}`}>
          {hasSigned ? (
            <div className="flex gap-3">
              <AtomButton
                onClick={handleSpreadFromCard}
                variant="primary"
                size="lg"
                className="flex-1 h-14"
              >
                <Radio className="w-5 h-5 mr-2" />
                Drive More Dialogue
              </AtomButton>
              <ShadcnButton
                onClick={() => setShowMobileShareModal(true)}
                size="lg"
                variant="outline"
                className="h-14 w-14 rounded-xl border-gray-300 dark:border-gray-700"
              >
                <Share2 className="w-5 h-5" />
              </ShadcnButton>
            </div>
          ) : (
            <div className="space-y-1.5">
              <ShadcnButton
                onClick={handleSignClick}
                size="lg"
                className="w-full bg-gradient-to-r from-yellow-400 via-yellow-500 to-yellow-500 hover:from-yellow-500 hover:via-yellow-600 hover:to-yellow-600 text-gray-900 font-bold text-lg h-14 rounded-xl shadow-lg"
              >
                <PenLine className="w-5 h-5 mr-2" />
                Demand More Conversation
              </ShadcnButton>
              <p className="text-[11px] text-gray-500 dark:text-gray-400 text-center">
                Join {campaignData.signature_count.toLocaleString()} demanding accountability
              </p>
            </div>
          )}
        </div>

        {/* Spacer for mobile floating CTA */}
        <div className="h-24 lg:hidden" />
      </div>

      {/* Thank You Overlay - appears after signing */}
      <CampaignThankYouOverlay
        isOpen={showThankYou}
        onComplete={handleThankYouComplete}
        firstName={firstName}
      />

      {/* Flow Modals Container */}
      {flowStep && (
        <div className="fixed inset-0 z-50 bg-white dark:bg-gray-950">
          <AnimatePresence mode="wait">
            {flowStep === "voice" && (
              <motion.div
                key="voice"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.15 }}
                className="h-full"
              >
                <CampaignVoiceModal
                  isOpen={true}
                  onClose={handleModalClose}
                  onBack={handleVoiceBack}
                  onComplete={handleVoiceComplete}
                  onStepClick={handleStepClick}
                  firstName={firstName}
                  campaignTitle={campaignData.title}
                  campaignSlug={slug}
                  signatureId={signatureData?.id}
                  supporterCount={campaignData.signature_count}
                  heroImageUrl={campaignData.hero_image_url}
                />
              </motion.div>
            )}

            {flowStep === "spread" && (
              <motion.div
                key="spread"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.15 }}
                className="h-full"
              >
                <CampaignSpreadModal
                  isOpen={true}
                  onClose={handleModalClose}
                  onBack={handleSpreadBack}
                  onComplete={handleSpreadComplete}
                  onStepClick={handleStepClick}
                  campaignTitle={campaignData.title}
                  campaignSlug={slug}
                  supporterCount={campaignData.signature_count}
                  signatureId={signatureData?.id}
                  inviteCode={signatureData?.invite_code}
                  heroImageUrl={campaignData.hero_image_url}
                  spreadHeadline={campaignData.spread_headline}
                  spreadContext={campaignData.spread_context}
                  spreadCta={campaignData.spread_cta}
                  shareMessages={campaignData.share_messages}
                />
              </motion.div>
            )}

            {flowStep === "share" && (
              <motion.div
                key="share"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.15 }}
                className="h-full"
              >
                <CampaignFinalShareModal
                  isOpen={true}
                  onClose={handleModalClose}
                  onBack={handleShareBack}
                  onComplete={handleShareComplete}
                  onStepClick={handleStepClick}
                  campaignTitle={campaignData.title}
                  campaignSlug={slug}
                  supporterCount={campaignData.signature_count}
                  heroImageUrl={campaignData.hero_image_url}
                  inviteCode={signatureData?.invite_code}
                  seoImageUrl={campaignData.seo_image_url}
                  shareHeadline={campaignData.spread_headline}
                  shareContext={campaignData.spread_context}
                  shareMessages={campaignData.share_messages}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}

      {/* Mobile Share Modal */}
      <CampaignShareModal
        isOpen={showMobileShareModal}
        onClose={() => setShowMobileShareModal(false)}
        campaignSlug={slug}
        campaignTitle={campaignData.title}
      />

      {/* Admin Add Signatures Modal */}
      {isAdmin && (
        <AddSignaturesForCampaign
          open={addSignaturesOpen}
          onOpenChange={setAddSignaturesOpen}
          campaignSlug={slug}
          campaignTitle={campaignData.title}
          onSuccess={() => mutate()}
        />
      )}

    </>
  );
}

// ============================================================================
// LEGACY PETITION PAGE COMPONENT (imported from old code)
// ============================================================================

// This is a simplified version - the full legacy petition code would go here
// For now, we'll redirect legacy petitions to load by ID
function LegacyPetitionPageView({ petition, suggestedPetitions, initialUrl }: {
  petition: Petition;
  suggestedPetitions: Petition[];
  initialUrl: string;
}) {
  // Import the full legacy petition page dynamically if needed
  // For now, we'll show a placeholder that redirects
  const router = useNextRouter();

  useEffect(() => {
    // The legacy petition should be viewable at this URL
    // The component would contain the full legacy petition UI
  }, []);

  // Render the legacy petition UI (simplified for this file)
  // In production, this would be the full LegacyPetitionPage component
  return (
    <div className="max-w-3xl mx-auto p-8">
      <h1 className="text-3xl font-bold mb-4">{petition.title}</h1>
      <p className="text-gray-600 mb-8">{petition.description}</p>
      <p className="text-sm text-gray-500">
        This is a legacy petition. Full UI pending migration.
      </p>
    </div>
  );
}

// ============================================================================
// MAIN PAGE COMPONENT - HANDLES BOTH LEGACY AND NEW PETITIONS
// ============================================================================

interface PageProps {
  // Campaign data (for new petitions)
  initialCampaign?: CampaignWithCounts | null;
  // Legacy petition data
  petition?: Petition | null;
  suggestedPetitions?: Petition[];
  initialUrl?: string;
  // Common
  slug: string;
  isLegacy: boolean;
}

export default function PetitionPage(props: PageProps) {
  const { isLegacy, slug } = props;

  // Render legacy petition UI
  if (isLegacy && props.petition) {
    return (
      <LegacyPetitionPageView
        petition={props.petition}
        suggestedPetitions={props.suggestedPetitions || []}
        initialUrl={props.initialUrl || ""}
      />
    );
  }

  // Render new campaign UI
  if (!isLegacy && props.initialCampaign) {
    return (
      <CampaignPageView
        initialCampaign={props.initialCampaign}
        slug={slug}
      />
    );
  }

  // Not found state
  return (
    <div className="min-h-screen flex items-center justify-center">
      <div className="text-center">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white mb-4">
          Petition not found
        </h1>
        <Link href="/" className="text-purple-600 hover:underline">
          Go back home
        </Link>
      </div>
    </div>
  );
}

// ============================================================================
// STATIC GENERATION
// ============================================================================

export const getStaticPaths: GetStaticPaths = async () => {
  const supabase = createBackendSupabaseClient();

  // Get campaign slugs
  const { data: campaigns } = await supabase
    .from("campaigns")
    .select("slug")
    .eq("status", "active")
    .is("deleted_at", null);

  const campaignPaths = (campaigns || [])
    .filter(c => c.slug)
    .map(c => ({ params: { slug: c.slug } }));

  // Add legacy petition UUID path
  const legacyPaths = [
    { params: { slug: LEGACY_PETITION_UUID } }
  ];

  return {
    paths: [...campaignPaths, ...legacyPaths],
    fallback: "blocking",
  };
};

export const getStaticProps: GetStaticProps<PageProps> = async ({ params }) => {
  const slug = params?.slug as string;

  if (!slug) {
    return { notFound: true };
  }

  const supabase = createBackendSupabaseClient();

  // Check if this is the legacy petition UUID
  if (slug === LEGACY_PETITION_UUID) {
    try {
      const petition = await loadPetitionById(slug);

      if (!petition) {
        return { notFound: true };
      }

      const petitions = await loadPetitions();
      const suggestedPetitions = (petitions || [])
        .filter((p: Petition) => p && p.slug && p.slug !== slug)
        .slice(0, 8);

      const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_BASE_URL || "https://dlogos.xyz";
      const canonicalUrl = `${baseUrl}/petitions/${petition.slug || slug}`;

      return {
        props: {
          petition,
          suggestedPetitions,
          initialUrl: canonicalUrl,
          slug,
          isLegacy: true,
        },
        revalidate: 60,
      };
    } catch (error) {
      console.error("Error loading legacy petition:", error);
      return { notFound: true };
    }
  }

  // Try to load as a campaign (new system)
  const { data, error } = await supabase.rpc("get_campaign_with_counts", {
    p_slug: slug,
  });

  if (error) {
    console.error("[getStaticProps] Error fetching campaign:", error);
    return { notFound: true };
  }

  if (!data || data.length === 0) {
    console.warn("[getStaticProps] No campaign found for slug:", slug);
    return { notFound: true };
  }

  const campaign = data[0] as CampaignWithCounts;

  return {
    props: {
      initialCampaign: campaign,
      slug,
      isLegacy: false,
    },
    revalidate: 60,
  };
};
