"use client";

import { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/router";
import { GetServerSideProps } from "next";
import Head from "next/head";
import Image from "next/image";
import Link from "next/link";
import { PodcastImage } from "@/components/ui/PodcastImage";
import { Button } from "@/components/ui/button";
import { Button as ButtonAtom } from "@/components/ui/atoms/button/Button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Avatar as AvatarAtom } from "@/components/ui/atoms/avatars/Avatar";
import { Text } from "@/components/ui/atoms/typography/Text";
import { Icon } from "@/components/ui/atoms/icons/Icon";
import { Copy, CheckCircle2, ChevronLeft, Loader2 } from "lucide-react";
import { BlinkerArrow } from "@/components/ui/atoms/blinker-arrow/BlinkerArrow";
import { toast } from "@/components/ui/use-toast";
import { useShare, type SharePlatform } from "@/hooks/useShare";
import { Podcast } from "@/interfaces/podcast";
import { getProxiedImageUrl } from "@/utils/imageProxy";
import { PODCAST_HOSTS_EMBED } from "@/lib/podcast/hosts";
import {
  formatTwitterHandle,
  isValidTwitterHandle,
  generateDisplayName,
  generateGuestPath,
  extractNameFromXHandle,
  transformDbToPodcast,
  getInitials,
  sanitizeForSerialization,
  getAvatarImageUrl,
  cn,
} from "@/utils/utils";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { resolveNomineeIdentifier } from "@/services/nomineeProfileService";
import { UserIdentity } from "@/interfaces/petition";
import { useShareTemplate } from "@/legacy/pages-router/share-images/hooks/useShareTemplate";
import { ShareImagePreview } from "@/components/share/ShareImagePreview";
import { SHARE_TONES, SHARE_TONE_IDS } from "@/lib/share-templates/config";
import type { ShareToneId } from "@/lib/share-templates/types";
import { getPodcastShareTag } from "@/components/podcast/v3/universal-share/shareMessageUtils";

interface SharePageProps {
  podcast: Podcast | null;
  guest: UserIdentity | null;
  votesCount: number | null;
  error: string | null;
}

interface RouteParams {
  slug: string;
  xHandle: string;
}

function validateRouteParams(params: any): RouteParams | null {
  const { slug, xHandle } = params || {};

  if (!slug || !xHandle) {
    return null;
  }

  const slugStr = Array.isArray(slug) ? slug[0] : slug;
  const xHandleStr = Array.isArray(xHandle) ? xHandle[0] : xHandle;

  if (!slugStr || !xHandleStr) {
    return null;
  }

  return { slug: slugStr, xHandle: xHandleStr };
}

function createErrorProps(error: string): SharePageProps {
  return {
    podcast: null,
    guest: null,
    votesCount: null,
    error,
  };
}

export const getServerSideProps: GetServerSideProps<SharePageProps> = async (
  context,
) => {
  const routeParams = validateRouteParams(context.params);
  if (!routeParams) {
    return {
      props: createErrorProps("Missing required parameters"),
    };
  }

  const { slug, xHandle: rawIdentifier } = routeParams;
  const { query } = context;

  // ── Phase 7: slug-canonical routing ────────────────────────────────────────
  const resolvedProfile = await resolveNomineeIdentifier(rawIdentifier);
  if (!resolvedProfile) {
    return { props: createErrorProps("Guest not found") };
  }

  const paramLower = rawIdentifier.toLowerCase();
  if (paramLower !== resolvedProfile.slug) {
    const passthrough = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) {
      if (k === "slug" || k === "xHandle") continue;
      if (Array.isArray(v)) { passthrough.set(k, v[0]); } else if (v) { passthrough.set(k, v); }
    }
    const qs = passthrough.toString();
    const destination = `/podcasts/${slug}/guests/${resolvedProfile.slug}/share${qs ? `?${qs}` : ""}`;
    return { redirect: { destination, permanent: true } };
  }

  const formattedHandle = resolvedProfile.x_handle;
  // ───────────────────────────────────────────────────────────────────────────

  try {
    const supabase = createBackendSupabaseClient();

    // Get podcast data
    const { data: podcastData, error: podcastError } = await supabase
      .from("podcasts")
      .select(`id, name, slug, description, image_url, ${PODCAST_HOSTS_EMBED}`)
      .eq("slug", slug)
      .single();

    if (podcastError || !podcastData) {
      return {
        props: createErrorProps("Podcast not found"),
      };
    }

    const podcast: Podcast = {
      ...transformDbToPodcast(podcastData),
      image_url: getProxiedImageUrl(podcastData.image_url),
    };

    // Get vote count — use handle-based RPC when available, else count FK rows.
    let votesCount: number | null = null;
    if (formattedHandle) {
      const { data: rpcCount, error: votesCountError } = await supabase
        .rpc("get_podcast_nomination_votes_count", {
          p_podcast_id: podcastData.id,
          p_x_handle: formattedHandle,
        });
      if (votesCountError || rpcCount === 0) {
        return {
          props: {
            podcast: sanitizeForSerialization(podcast),
            guest: null,
            votesCount: null,
            error: votesCountError ? votesCountError.message : "Votes count rpc function call failed",
          },
        };
      }
      votesCount = rpcCount;
    } else {
      const { count } = await supabase
        .from("nomination_signatures")
        .select("id", { count: "exact", head: true })
        .eq("podcast_id", podcastData.id)
        .eq("nominee_profile_id", resolvedProfile.id);
      if (!count || count === 0) {
        return {
          props: { podcast: sanitizeForSerialization(podcast), guest: null, votesCount: null, error: "Guest nomination not found" },
        };
      }
      votesCount = count;
    }

    const guest: UserIdentity = {
      first_name: resolvedProfile.first_name || undefined,
      last_name: resolvedProfile.last_name || undefined,
      x_handle: resolvedProfile.x_handle ?? undefined,
      // Thread slug so client-side URL building (share/comment/next-step links)
      // is slug-first and works for X-less nominees (no x_handle).
      slug: resolvedProfile.slug,
      bio: resolvedProfile.bio || undefined,
      image_url: resolvedProfile.image_url || undefined,
    };

    // Sanitize objects to replace undefined with null for JSON serialization
    const sanitizedPodcast = sanitizeForSerialization(podcast);
    const sanitizedGuest = sanitizeForSerialization(guest);

    return {
      props: {
        podcast: sanitizedPodcast,
        guest: sanitizedGuest,
        votesCount: votesCount || 0,
        error: null,
      },
    };
  } catch (error) {
    console.error("Error in getServerSideProps:", error);
    return {
      props: createErrorProps("Failed to load data"),
    };
  }
};

export default function PodcastVoteSharePage({
  podcast,
  guest,
  votesCount,
  error,
}: SharePageProps) {
  const router = useRouter();
  const [animatedVotes, setAnimatedVotes] = useState(votesCount || 0);
  const [activeCarouselIndex, setActiveCarouselIndex] = useState(0);

  // Animate vote count when page loads
  useEffect(() => {
    if (votesCount && votesCount > 0) {
      const startValue = Math.max(0, votesCount - 1);
      const endValue = votesCount;
      const duration = 1500; // 1.5 seconds
      const startTime = Date.now();

      setAnimatedVotes(startValue);

      const animateCount = () => {
        const elapsed = Date.now() - startTime;
        const progress = Math.min(elapsed / duration, 1);

        // Easing function for smooth animation
        const easeOutQuad = 1 - (1 - progress) * (1 - progress);

        const currentValue = Math.floor(
          startValue + (endValue - startValue) * easeOutQuad,
        );
        setAnimatedVotes(currentValue);

        if (progress < 1) {
          requestAnimationFrame(animateCount);
        }
      };

      const timer = setTimeout(() => {
        requestAnimationFrame(animateCount);
      }, 300);

      return () => clearTimeout(timer);
    }
  }, [votesCount]);

  const displayName = guest ? generateDisplayName(guest) : "";
  const guestXHandle = guest?.x_handle || "";
  const guestPath = podcast
    ? generateGuestPath(podcast.slug, { slug: guest?.slug, x_handle: guest?.x_handle }) || ""
    : "";

  const baseShareUrl =
    typeof window !== "undefined" && guestPath
      ? `${window.location.origin}${guestPath}`
      : guestPath;

  const shareHook = useShareTemplate({
    templateId: "guest_share",
    context: {
      templateId: "guest_share",
      podcastSlug: podcast?.slug || "",
      xHandle: guestXHandle,
      podcastName: podcast?.name || "",
      guestName: displayName,
      guestImageUrl: guest?.image_url || undefined,
      podcastImageUrl: podcast?.image_url || undefined,
      voteCount: votesCount || 0,
      toneId: "casual",
    },
    baseShareUrl,
  });

  const shareMessages = useMemo((): Record<ShareToneId, string> => {
    const url = shareHook.shareUrl || baseShareUrl;
    const rawHandle = guestXHandle.replace("@", "");
    const podcastName = podcast?.name || "";
    const podcastTag = podcast ? getPodcastShareTag(podcast) : podcastName;
    return {
      casual: `Just voted for ${rawHandle ? `@${rawHandle}` : displayName} to appear on ${podcastTag}! 🗳️\n\nJoin me in nominating your favorite guests: ${url}\n\nWho else should be on ${podcastName}? Tag @dlogosxyz + their X handle below 👇`,
      thoughtful: `Imagine @${displayName} diving deep on ${podcastTag}. I voted to make it happen—who else wants to hear this conversation? ${url}\n\nWant to vote for another guest? Tag @dlogosxyz + their X handle below 👇`,
      rally: `Showing my support for ${displayName} on ${podcastTag}. I just voted—join us and make your voice heard: ${url}\n\nTag @dlogosxyz + your nominee's X handle below 👇`,
      hype: `🔥 VOTED! ${rawHandle ? `@${rawHandle}` : displayName} needs to be on ${podcastTag}! This conversation would be LIT 🚀\n\nWho's with me? Cast your vote: ${url} 💥\n\nTag @dlogosxyz + drop the X handles of your picks below 👇`,
      default: `Vote to get ${rawHandle ? `@${rawHandle}` : displayName} on ${podcastTag}! ${url}`,
    };
  }, [displayName, guestXHandle, podcast?.name, podcast?.hosts, shareHook.shareUrl, baseShareUrl]);

  // The currently selected/edited message, stripped of the embedded URL — the
  // chokepoint appends `url` itself per platform.
  const shareUrlValue = shareHook.shareUrl || baseShareUrl;
  const selectedMessageText = useMemo(() => {
    const raw = shareMessages[shareHook.currentTone] || "";
    return shareUrlValue ? raw.split(shareUrlValue).join("").replace(/[ \t]+\n/g, "\n").trim() : raw.trim();
  }, [shareMessages, shareHook.currentTone, shareUrlValue]);

  const { share, copied } = useShare({
    target: {
      kind: "guest",
      podcastId: podcast?.id ?? "unknown",
      nomineeSlug: guest?.slug ?? undefined,
      nomineeXHandle: guestXHandle || "@unknown",
      podcastName: podcast?.name ?? undefined,
      podcastSlug: podcast?.slug ?? undefined,
      nomineeProfileId: guest?.id ?? undefined,
      nomineeName: displayName || undefined,
      voteCount: votesCount ?? undefined,
    },
    surface: "vote_share_page",
    url: shareUrlValue,
    text: selectedMessageText,
  });

  const carouselMessages = useMemo(
    () => [
      {
        parts: [
          { text: "Help ", highlight: false },
          { text: displayName, highlight: true },
          { text: " reach ", highlight: false },
          { text: "1,000 votes", highlight: true },
          { text: " by sharing with your network.", highlight: false },
        ],
      },
      {
        parts: [
          {
            text: "Your vote could be the tipping point. Share to amplify the signal.",
            highlight: false,
          },
        ],
      },
      {
        parts: [
          { text: "Join the movement: ", highlight: false },
          { text: `${votesCount || 0} supporters`, highlight: true },
          { text: " and counting.", highlight: false },
        ],
      },
    ],
    [displayName, votesCount],
  );

  // Auto-rotate carousel
  useEffect(() => {
    const interval = setInterval(() => {
      setActiveCarouselIndex((prev) => (prev + 1) % carouselMessages.length);
    }, 4000); // Rotate every 4 seconds

    return () => clearInterval(interval);
  }, [carouselMessages.length]);

  // Handle error states
  if (error || !podcast || !guest) {
    return (
      <div className="max-w-3xl mx-auto text-center py-16 px-4">
        <div className="bg-card/80 backdrop-blur-xl rounded-xl border border-dld-white/10 p-8 shadow-lg">
          <h2 className="text-2xl font-bold text-red-500 dark:text-red-400 mb-4">
            {error || "Failed to load share page"}
          </h2>
          <p className="text-muted-foreground mb-6">
            There was an error loading this page.
          </p>
          <Button
            onClick={() => router.push("/podcasts")}
            className="bg-gradient-to-r from-dld-violet to-dld-violetLight hover:from-dld-violet/90 hover:to-dld-violetLight/90 text-white shadow-md hover:shadow-lg transition-all duration-200"
          >
            Back to Podcasts
          </Button>
        </div>
      </div>
    );
  }

  const selectedTemplate = {
    tone: shareHook.currentTone,
    message: shareMessages[shareHook.currentTone] || "",
  };

  // Map this page's human-readable platform labels to the canonical SharePlatform.
  const PLATFORM_CODE: Record<string, SharePlatform> = {
    X: "x",
    WhatsApp: "whatsapp",
    Telegram: "telegram",
    Messenger: "messenger",
    Facebook: "facebook",
    LinkedIn: "linkedin",
  };

  // Perform the share (open the intent / copy) AND fire share_v1:guest_share AND
  // write the nomination_shares row — all via the chokepoint. The rich metadata
  // rides along as the `extra` event props.
  const captureShareSuccess = (params: {
    platform: string;
    messageText?: string;
  }) => {
    const defaultText = selectedTemplate.message;
    const usedText = params.messageText ?? defaultText;
    const hasCustomMessage = usedText.trim() !== defaultText.trim();

    void share(PLATFORM_CODE[params.platform] ?? "native", {
      nomination_url: shareHook.shareUrl,
      message_tone: shareHook.currentTone,
      message_length: usedText.length,
      has_custom_message: hasCustomMessage,
      share_method: "platform_url",
      is_default_tone: shareHook.currentTone === "casual",
    });
  };

  const handleTwitterShare = (updatedText?: string) => {
    captureShareSuccess({ platform: "X", messageText: updatedText });
  };

  const copyLinkToClipboard = () => {
    toast({
      title: "Link copied!",
      description: "Nomination link copied to clipboard",
    });

    void share("copy_link", {
      nomination_url: shareHook.shareUrl,
      copy_method: "copy_button",
      template_param: shareHook.templateParam,
    });
  };

  // SEO data
  const baseUrl =
    process.env.NEXT_PUBLIC_SITE_URL ||
    process.env.NEXT_PUBLIC_BASE_URL ||
    "https://dlogos.xyz";
  const pageTitle = `Vote recorded for ${displayName} on ${podcast.name}! | dLogos`;
  const pageDescription = `I just voted for ${displayName} to appear on ${podcast.name}! Join ${animatedVotes.toLocaleString()} supporters who want to see this dialogue happen.`;

  return (
    <>
      <Head>
        <title>{pageTitle}</title>
        <meta name="title" content={pageTitle} />
        <meta name="description" content={pageDescription} />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>

      <div className="max-w-4xl mx-auto px-4 py-6">
        {/* Back Button */}
        <Button
          variant="ghost"
          size="sm"
          onClick={() => router.back()}
          className="flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors mb-6"
        >
          <ChevronLeft className="h-4 w-4" />
          Back
        </Button>

        {/* Progress Steps */}
        <div className="flex items-center justify-center gap-1 md:gap-4 mb-8">
          {/* Step 1 - Vote */}
          <button
            onClick={() => router.push(guestPath || `/podcasts/${podcast.slug}`)}
            className="flex items-center gap-2 cursor-pointer hover:opacity-100 transition-opacity"
          >
            <div className="w-8 h-8 rounded-full flex items-center justify-center shadow-md bg-dld-violet dark:bg-dld-violet text-white">
              <CheckCircle2 className="h-4 w-4" />
            </div>
            <span className="text-sm hidden lg:inline text-dld-violet dark:text-dld-violetLight">
              Vote
            </span>
          </button>
          <hr className="w-12 md:w-24 border-t-2 border-dld-violet dark:border-dld-violet" />

          {/* Step 2 - Comment */}
          <button
            onClick={() => router.push(`${guestPath}/comment`)}
            className="flex items-center gap-2 cursor-pointer hover:opacity-100 transition-opacity"
          >
            <div className="w-8 h-8 rounded-full flex items-center justify-center shadow-md bg-dld-violet dark:bg-dld-violet text-white">
              <CheckCircle2 className="h-4 w-4" />
            </div>
            <span className="text-sm hidden lg:inline text-dld-violet dark:text-dld-violetLight">
              Comment
            </span>
          </button>
          <hr className="w-12 md:w-24 border-t-2 border-dld-violet dark:border-dld-violet" />

          {/* Step 3 - Share (current) */}
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-full flex items-center justify-center border-2 border-dld-violet dark:border-dld-violet text-dld-violet dark:text-dld-violetLight shadow-md">
              <span className="text-sm font-semibold">3</span>
            </div>
            <span className="text-sm hidden lg:inline font-semibold text-dld-violet dark:text-dld-violetLight">
              Share
            </span>
          </div>
        </div>

        {/* Main heading */}
        <div className="text-center mb-8">
          <Text variant="h2" className="text-foreground mb-3">
            Rally more support!
          </Text>
          <Text variant="bodyM" className="text-muted-foreground max-w-xl mx-auto">
            Sharing your vote is the most impactful way to spread the word and increase the chances this dialogue happens.
          </Text>
        </div>

        {/* Nomination preview - Horizontal layout: Speaker (left) - BlinkerArrow - Podcast (right) */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-4 sm:gap-6 mb-10">
          {/* Speaker Card */}
          <div className="w-full sm:w-auto sm:flex-1 max-w-xs bg-gradient-to-br from-yellow-50 via-white to-orange-50 dark:from-yellow-900/10 dark:via-[#0e0b16] dark:to-orange-900/10 rounded-xl p-5 border-2 border-yellow-300 dark:border-yellow-700">
            <div className="flex flex-col items-center text-center">
              <div className="relative mb-3">
                <div className="absolute -inset-1 bg-gradient-to-r from-yellow-400 via-yellow-500 to-orange-500 rounded-full blur-md opacity-50" />
                <AvatarAtom
                  src={getAvatarImageUrl(guest?.image_url || "") || "/images/fallback.png"}
                  alt={displayName}
                  size="size-[72px]"
                  variant="circle"
                  className="relative ring-2 ring-yellow-500"
                />
              </div>
              <Text variant="captionS" className="text-yellow-600 dark:text-yellow-400 uppercase tracking-wide mb-1">
                Dream Guest
              </Text>
              <Text variant="h5" className="text-foreground truncate max-w-full">
                {displayName}
              </Text>
              {guestXHandle && (
                <Text variant="bodyS" className="text-muted-foreground truncate max-w-full">
                  {guestXHandle}
                </Text>
              )}
              <div className="flex items-center gap-1.5 bg-yellow-100 dark:bg-yellow-900/30 px-3 py-1 rounded-full mt-2">
                <Icon variant="usersVote" className="w-4 h-4 text-yellow-600 dark:text-yellow-400" />
                <Text variant="h6" className="text-yellow-600 dark:text-yellow-400">
                  {animatedVotes}
                </Text>
              </div>
            </div>
          </div>

          {/* BlinkerArrow */}
          <div className="flex items-center justify-center py-2 sm:py-0">
            <BlinkerArrow size="lg" duration={2000} className="rotate-90 sm:rotate-0" />
          </div>

          {/* Podcast Card */}
          <div className="w-full sm:w-auto sm:flex-1 max-w-xs bg-gradient-to-br from-purple-50 via-white to-indigo-50 dark:from-dld-violet/5 dark:via-[#0e0b16] dark:to-dld-violetLight/5 rounded-xl p-5 border-2 border-dld-violet/30 dark:border-dld-violet/30">
            <div className="flex flex-col items-center text-center">
              <div className="relative mb-3">
                <div className="absolute -inset-1 rounded-xl blur-md opacity-50" style={{ background: "linear-gradient(135deg, #a78bfa, #7c3aed, #6d28d9)" }} />
                <div className="relative w-[72px] h-[72px] rounded-xl overflow-hidden ring-2 ring-dld-violet">
                  <Image
                    src={podcast.image_url || "/images/fallback.png"}
                    alt={podcast.name}
                    fill
                    className="object-cover"
                  />
                </div>
              </div>
              <Text variant="captionS" className="text-dld-violet dark:text-dld-violetLight uppercase tracking-wide mb-1">
                Podcast
              </Text>
              <Text variant="h5" className="text-foreground truncate max-w-full">
                {podcast.name}
              </Text>
            </div>
          </div>
        </div>

        {/* Style Selector & Share Preview */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-10">
          {/* Left Column - Tone Selector */}
          <div className="space-y-4">
            <Text variant="h6" className="text-foreground text-center mb-4">
              Choose your voice
            </Text>
            <div className="flex flex-col gap-3">
              {SHARE_TONE_IDS.map((toneId) => {
                const tone = SHARE_TONES[toneId];
                const isSelected = toneId === shareHook.currentTone;
                return (
                  <button
                    key={toneId}
                    type="button"
                    onClick={() => shareHook.setTone(toneId)}
                    className={cn(
                      "rounded-xl border-2 font-medium text-sm transition-all duration-200 flex items-center justify-center gap-2 py-4",
                      isSelected
                        ? "bg-dld-violet border-dld-violet text-white shadow-lg"
                        : "bg-white dark:bg-dld-white/[0.03] border-dld-violet/20 dark:border-dld-violet/20 text-dld-violet dark:text-dld-violetLight hover:border-dld-violet/40 hover:bg-dld-violet/5 dark:hover:bg-dld-violet/10"
                    )}
                  >
                    <span>{tone.emoji}</span>
                    <span>{tone.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right Column - Share Card Preview */}
          <div className="flex flex-col gap-3">
            <Text variant="h6" className="text-foreground text-center">
              Social preview
            </Text>
            <ShareImagePreview
              podcastSlug={podcast.slug}
              xHandle={guestXHandle}
              generationData={{
                guestName: displayName,
                podcastName: podcast.name,
                voteCount: votesCount || 0,
                guestImageUrl: guest.image_url || undefined,
                podcastImageUrl: podcast.image_url || undefined,
              }}
              selectedTone={shareHook.currentTone}
            />
            {shareHook.isGenerating && (
              <div className="flex items-center justify-center gap-2 text-muted-foreground text-xs">
                <Loader2 className="h-3 w-3 animate-spin" />
                Generating share image…
              </div>
            )}
          </div>
        </div>

        {/* Social Share Section */}
        <div className="bg-card/80 backdrop-blur-xl rounded-xl border-2 border-dld-violet/40 dark:border-dld-violet/40 shadow-lg p-6 sm:p-8 mb-10">
          <Text variant="h4" className="text-foreground text-center mb-2">
            Share your vote to spark the next wave!
          </Text>
          
          {/* Carousel Text */}
          <div className="mb-6">
            <div className="text-center py-4 min-h-[80px] flex items-center justify-center">
              <Text variant="bodyM">
                {carouselMessages[activeCarouselIndex].parts.map(
                  (part, index) => (
                    <span
                      key={index}
                      className={part.highlight ? "text-dld-violet dark:text-dld-violetLight font-semibold" : "text-foreground"}
                    >
                      {part.text}
                    </span>
                  ),
                )}
              </Text>
            </div>
            
            {/* Carousel Indicators */}
            <div className="flex justify-center gap-2">
              {carouselMessages.map((_, index) => (
                <button
                  key={index}
                  onClick={() => setActiveCarouselIndex(index)}
                  className={cn(
                    "h-2 rounded-full transition-all duration-200",
                    index === activeCarouselIndex
                      ? "w-8 bg-dld-violet dark:bg-dld-violetLight"
                      : "w-2 bg-gray-300 dark:bg-gray-600 hover:bg-gray-400 dark:hover:bg-gray-500"
                  )}
                  aria-label={`Go to message ${index + 1}`}
                />
              ))}
            </div>
          </div>

          {/* Social Sharing Buttons */}
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-3 mb-6">
            {/* X/Twitter */}
            <Button
              variant="outline"
              className="flex flex-col items-center justify-center gap-2 p-4 h-auto hover:bg-muted/50 transition-all duration-200"
              onClick={() => {
                shareHook.triggerSharePrewarm();
                handleTwitterShare();
              }}
            >
              <Icon variant="x" className="w-6 h-6" />
              <span className="text-xs font-medium">X</span>
            </Button>

            {/* WhatsApp */}
            <Button
              variant="outline"
              className="flex flex-col items-center justify-center gap-2 p-4 h-auto hover:bg-muted/50 transition-all duration-200"
              onClick={() => {
                shareHook.triggerSharePrewarm();
                captureShareSuccess({ platform: "WhatsApp", messageText: selectedTemplate.message });
              }}
            >
              <Icon variant="whatsapp" className="w-6 h-6 text-green-500" />
              <span className="text-xs font-medium">WhatsApp</span>
            </Button>

            {/* Telegram */}
            <Button
              variant="outline"
              className="flex flex-col items-center justify-center gap-2 p-4 h-auto hover:bg-muted/50 transition-all duration-200"
              onClick={() => {
                shareHook.triggerSharePrewarm();
                captureShareSuccess({ platform: "Telegram", messageText: selectedTemplate.message });
              }}
            >
              <Icon variant="telegram" className="w-6 h-6 text-blue-500" />
              <span className="text-xs font-medium">Telegram</span>
            </Button>

            {/* Messenger */}
            <Button
              variant="outline"
              className="flex flex-col items-center justify-center gap-2 p-4 h-auto hover:bg-muted/50 transition-all duration-200"
              onClick={() => {
                shareHook.triggerSharePrewarm();
                captureShareSuccess({ platform: "Messenger", messageText: selectedTemplate.message });
              }}
            >
              <Icon variant="messenger" className="w-6 h-6 text-blue-500" />
              <span className="text-xs font-medium">Messenger</span>
            </Button>

            {/* Facebook */}
            <Button
              variant="outline"
              className="flex flex-col items-center justify-center gap-2 p-4 h-auto hover:bg-muted/50 transition-all duration-200"
              onClick={() => {
                shareHook.triggerSharePrewarm();
                captureShareSuccess({ platform: "Facebook", messageText: selectedTemplate.message });
              }}
            >
              <Icon variant="facebook" className="w-6 h-6 text-blue-600" />
              <span className="text-xs font-medium">Facebook</span>
            </Button>

            {/* LinkedIn */}
            <Button
              variant="outline"
              className="flex flex-col items-center justify-center gap-2 p-4 h-auto hover:bg-muted/50 transition-all duration-200"
              onClick={() => {
                shareHook.triggerSharePrewarm();
                captureShareSuccess({ platform: "LinkedIn", messageText: selectedTemplate.message });
              }}
            >
              <Icon variant="linkedin" className="w-6 h-6 text-blue-700" />
              <span className="text-xs font-medium">LinkedIn</span>
            </Button>
          </div>

          {/* Copy Link Button */}
          <div className="flex justify-center">
            <Button
              variant="outline"
              size="sm"
              className="flex items-center justify-center gap-2"
              onClick={copyLinkToClipboard}
            >
              {copied ? (
                <>
                  <CheckCircle2 className="h-4 w-4" />
                  Copied!
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" />
                  Copy unique link
                </>
              )}
            </Button>
          </div>
        </div>

        {/* Continue Button */}
        <div className="flex justify-center">
          <ButtonAtom
            variant="primary"
            size="lg"
            onClick={() => router.push(`${guestPath}/next-step`)}
          >
            <Icon variant="arrowRight" className="w-5 h-5" />
            Continue
          </ButtonAtom>
        </div>
      </div>
    </>
  );
}
