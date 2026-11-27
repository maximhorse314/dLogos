import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/router";
import Head from "next/head";
import useSWR, { useSWRConfig } from "swr";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import Link from "next/link";
import { ArrowLeft, Users, Star, Building, Loader2, Share2 } from "lucide-react";
import { UniversalShare } from "@/components/podcast/v3/universal-share";
import { ProfileLayout } from "@/components/profile/ProfileLayout";
import type { ActivityData } from "@/interfaces/profile";
import { Profile } from "@/interfaces/petition";
import { PodcastNomination, PodcastEmbeddedMedia } from "@/interfaces/podcast";
import { generateDisplayName, getAvatarImageUrl, isKOLProfile, isDLogosEmail, getHighResTwitterAvatar } from "@/utils/utils";
import { GetStaticProps, GetStaticPaths } from "next";
import { loadProfileWithActivity } from "@/lib/load-profiles";
import { createBackendSupabaseClient, createBackendServiceRoleClient } from "@/services/backendAuthService";
import { getSpeakerShareImageUrl } from "@/lib/share-templates/storage";
import { overridesFromPageConfig } from "@/lib/share-templates/readOverrides";
import { resolveSeoDefaultVariant } from "@/legacy/pages-router/share-images/lib/share-templates/resolveDefaultVariant";
import { usePodcastNominationVotesCount } from "@/hooks/usePodcastNominationVotesCount";
import { usePodcastNominations } from "@/hooks/usePodcastNominations";
import { trackSpeakerVisit } from "@/utils/recentlyVisited";
import { useAuthState } from "@/hooks/useAuthState";
import { AdminEditButton } from "@/components/admin/AdminEditButton";
import { profileUrlAbsolute } from "@/lib/seo/profileUrl";
import { JsonLdScript } from "@/lib/seo/JsonLdScript";
import { buildPersonProfileJsonLd } from "@/lib/seo/jsonld";
import { SITE_URL } from "@/lib/seo";
import { resolveFirstReachableImageUrl } from "@/lib/seo/resolveOgImageUrl";

// Reusable SEO Head component for profile pages
function ProfileSEOHead({
  profile,
  totalPodcastsCount,
  totalVotesCount,
  podNominations,
  username,
  initialUrl,
  resolvedOgImage,
}: {
  profile?: Profile;
  totalPledgeAmount?: number;
  totalPodcastsCount?: number;
  totalVotesCount?: number;
  podNominations?: PodcastNomination[];
  username?: string | string[];
  initialUrl?: string;
  resolvedOgImage?: string;
}) {
  const baseUrl = initialUrl
    ? new URL(initialUrl).origin
    : (typeof window !== "undefined"
        ? window.location.origin
        : (process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_BASE_URL || "https://dlogos.xyz"));

  if (!profile) {
    const pageUrl = username
      ? profileUrlAbsolute(String(username))
      : (initialUrl || baseUrl);
    const pageTitle = "dLogos | Profile";
    const pageDescription = "View profile on dLogos. See activity, votes, and more!";
    const pageImage = resolvedOgImage || `${baseUrl}/logo_meta.jpg`;

    return (
      <Head>
        <title>{pageTitle}</title>
        <meta name="title" content={pageTitle} />
        <meta name="description" content={pageDescription} />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="canonical" href={pageUrl} key="canonical" />

        <meta property="og:type" content="profile" />
        <meta property="og:url" content={pageUrl} />
        <meta property="og:title" content={pageTitle} />
        <meta property="og:description" content={pageDescription} />
        <meta property="og:image" content={pageImage} />
        <meta property="og:image:width" content="1200" />
        <meta property="og:image:height" content="630" />
        <meta property="og:image:alt" content="dLogos profile" />
        <meta property="og:site_name" content="dLogos" />
        <meta property="og:locale" content="en_US" />

        <meta property="twitter:card" content="summary_large_image" />
        <meta property="twitter:url" content={pageUrl} />
        <meta property="twitter:title" content={pageTitle} />
        <meta property="twitter:description" content={pageDescription} />
        <meta property="twitter:image" content={pageImage} />
        <meta property="twitter:image:alt" content="dLogos profile" />
        <meta property="twitter:site" content="@dLogosxyz" />
        <meta property="twitter:creator" content="@dLogosxyz" />
      </Head>
    );
  }

  const isKOL = isKOLProfile(profile);
  const profileName = generateDisplayName(profile);

  let pageTitle: string;
  let pageDescription: string;
  let pageKeywords: string;

  if (isKOL) {
    pageTitle = `dLogos | Vote for ${profileName}`;
    const bioText = profile.bio ? profile.bio.substring(0, 150) : "";
    pageDescription = profile.bio
      ? `Vote for ${profileName} on your favorite podcasts! ${bioText}${bioText.length >= 150 ? "..." : ""} Currently nominated for ${totalPodcastsCount} podcast${totalPodcastsCount === 1 ? "" : "s"} with ${totalVotesCount} vote${totalVotesCount === 1 ? "" : "s"} from fans.`
      : `Vote for ${profileName} on your favorite podcasts! See their podcast nominations and help get them booked on the shows you love. ${totalPodcastsCount} nomination${totalPodcastsCount === 1 ? "" : "s"}, ${totalVotesCount} vote${totalVotesCount === 1 ? "" : "s"}.`;
    const topPodcasts = podNominations?.slice(0, 5).map((n: PodcastNomination) => n.podcast?.name).filter(Boolean).join(", ") || "";
    pageKeywords = `${profileName}, vote ${profileName}, ${profileName} podcast, ${profileName} podcast guest, nominate ${profileName}, ${profileName} nominations, podcast voting, podcast guest voting, ${profile.x_handle || ""}, ${topPodcasts}`;
  } else {
    pageTitle = `dLogos | ${profileName}`;
    pageDescription = profile.bio
      ? `${profileName} on dLogos. ${profile.bio.substring(0, 200)}${profile.bio.length > 200 ? "..." : ""}`
      : `View ${profileName}'s profile on dLogos. See their activity, votes, and more!`;
    pageKeywords = `${profileName}, dLogos profile, ${profile.x_handle || ""}`;
  }

  const pageUrl = profileUrlAbsolute(profile.username || profile.x_handle || (username ? String(username) : null));
  // Prefer server-resolved OG image (reachability-verified), fall back to
  // the client-side candidate chain for loading / error / non-ISR states.
  const pageImage = resolvedOgImage
    || (profile.x_handle ? getSpeakerShareImageUrl(profile.x_handle, "sd") : null)
    || (profile.image_url
      ? getHighResTwitterAvatar(profile.image_url.startsWith("http") ? profile.image_url : `${baseUrl}${profile.image_url}`)
      : `${baseUrl}/logo_meta.jpg`);

  return (
    <Head>
      {/* Primary Meta Tags */}
      <title>{pageTitle}</title>
      <meta name="title" content={pageTitle} />
      <meta name="description" content={pageDescription} />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <link rel="canonical" href={pageUrl} key="canonical" />

      {/* Enhanced SEO Keywords */}
      <meta 
        name="keywords" 
        content={pageKeywords} 
      />

      {/* Open Graph / Facebook */}
      <meta property="og:type" content="profile" />
      <meta property="og:url" content={pageUrl} />
      <meta property="og:title" content={pageTitle} />
      <meta property="og:description" content={pageDescription} />
      <meta property="og:image" content={pageImage} />
      <meta property="og:image:secure_url" content={pageImage} />
      <meta property="og:image:width" content="1200" />
      <meta property="og:image:height" content="630" />
      <meta property="og:image:alt" content={isKOL ? `${profileName} - Vote for podcast appearances` : `${profileName} on dLogos`} />
      <meta property="og:site_name" content="dLogos" />
      <meta property="og:locale" content="en_US" />
      {profile.first_name && <meta property="profile:first_name" content={profile.first_name} />}
      {profile.last_name && <meta property="profile:last_name" content={profile.last_name} />}
      {profile.x_handle && <meta property="profile:username" content={profile.x_handle} />}

      {/* Twitter */}
      <meta property="twitter:card" content="summary_large_image" />
      <meta property="twitter:url" content={pageUrl} />
      <meta property="twitter:title" content={pageTitle} />
      <meta property="twitter:description" content={pageDescription} />
      <meta property="twitter:image" content={pageImage} />
      <meta property="twitter:image:alt" content={isKOL ? `Vote for ${profileName} on podcasts` : `${profileName}'s profile on dLogos`} />
      <meta property="twitter:site" content="@dLogosxyz" />
      <meta property="twitter:creator" content={profile.x_handle || "@dLogosxyz"} />

      {/* Enhanced SEO Meta Tags */}
      <meta name="robots" content="index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1" />
      <meta name="googlebot" content="index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1" />
      <meta name="bingbot" content="index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1" />
      <meta name="language" content="English" />
      <meta name="author" content={profileName} />
      <meta name="publisher" content="dLogos" />
      <meta name="copyright" content="dLogos" />
      <meta name="rating" content="general" />
      <meta name="distribution" content="global" />
      <meta name="revisit-after" content="7 days" />

      {/* Mobile App Meta Tags */}
      <meta name="mobile-web-app-capable" content="yes" />
      <meta name="apple-mobile-web-app-capable" content="yes" />
      <meta name="apple-mobile-web-app-title" content={isKOL ? `Vote for ${profileName}` : `${profileName} on dLogos`} />
      <meta name="application-name" content="dLogos" />

      {/* Theme Colors */}
      <meta name="theme-color" content="#6d28d9" />
      <meta name="msapplication-TileColor" content="#6d28d9" />

      <link rel="apple-touch-icon" href="/favicon.png" />
      <link rel="icon" href="/favicon.png" sizes="any" />

      {/*
        JSON-LD structured data (Person + ProfilePage) is emitted by the
        `<JsonLdScript graph={buildPersonProfileJsonLd(...)} />` block rendered
        alongside this component in the page body. The legacy inline blocks
        that used to live here were removed in favor of the centralized,
        XSS-safe (escapeForScriptTag) builder.
      */}
    </Head>
  );
}

// SWR fetcher function for profile data
const profileFetcher = async (url: string): Promise<Profile> => {
  const response = await fetch(url);
  const result = await response.json();

  if (!response.ok) {
    throw new Error(result.message || result.error || `HTTP ${response.status}`);
  }

  if (!result.success) {
    throw new Error(result.message || result.error || "Failed to fetch profile data");
  }

  return result.data;
};

// SWR fetcher function for activity data
const activityFetcher = async (url: string): Promise<ActivityData> => {
  const response = await fetch(url);
  const result = await response.json();

  if (!response.ok) {
    throw new Error(result.error || `HTTP ${response.status}`);
  }

  if (!result.success) {
    throw new Error(result.error || "Failed to fetch activity data");
  }

  return result.data;
};

export default function ProfileDetailPage({
  initialProfile,
  initialTotalPodcastsCount,
  initialTotalVotesCount,
  initialPodNominations,
  initialUrl,
  initialProfileMedia = [],
  initialProfileLinks = [],
  resolvedOgImage,
}: {
  initialProfile?: Profile;
  initialTotalPodcastsCount?: number;
  initialTotalVotesCount?: number;
  initialPodNominations?: PodcastNomination[];
  initialUrl?: string;
  initialProfileMedia?: PodcastEmbeddedMedia[];
  initialProfileLinks?: PodcastEmbeddedMedia[];
  resolvedOgImage?: string;
}) {
  const router = useRouter();
  const { username } = router.query;
  const { mutate } = useSWRConfig();
  const { userSignedIn, userInfo } = useAuthState();
  const [showSpeakerShare, setShowSpeakerShare] = useState(false);

  // Use SWR for data fetching with proper key handling and SSR fallback
  const shouldFetch = username && typeof username === "string";

  // Fetch profile data via SWR (background revalidation)
  const {
    data: swrProfileData,
    error: profileError,
    isLoading: isProfileLoading
  } = useSWR(
    shouldFetch ? `/api/v2/profiles/${encodeURIComponent(username)}` : null,
    profileFetcher,
    {
      fallbackData: initialProfile,
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
      dedupingInterval: 300000,
      focusThrottleInterval: 300000,
      errorRetryCount: 2,
      errorRetryInterval: 2000,
    }
  );

  // SWR's fallbackData is only read once — it doesn't update when getStaticProps
  // delivers new initialProfile on client-side navigation. So if SWR still holds
  // the previous speaker's data, prefer initialProfile (which always matches the
  // current URL because getStaticProps just ran).
  const normalizedUsername = shouldFetch ? (username as string).toLowerCase().replace(/^@/, "") : "";
  const swrMatchesCurrent = swrProfileData && (
    swrProfileData.username?.toLowerCase().replace(/^@/, "") === normalizedUsername ||
    swrProfileData.x_handle?.toLowerCase().replace(/^@/, "") === normalizedUsername
  );
  const profileData = swrMatchesCurrent ? swrProfileData : (initialProfile ?? swrProfileData);

  // DEBUG: trace profile data flow during navigation
  if (process.env.NODE_ENV === "development") {
    console.log("[PROFILE NAV]", {
      urlUsername: username,
      normalizedUsername,
      initialProfile: initialProfile ? `${initialProfile.username} / ${initialProfile.x_handle}` : "null",
      swrData: swrProfileData ? `${swrProfileData.username} / ${swrProfileData.x_handle}` : "null",
      swrMatchesCurrent,
      swrLoading: isProfileLoading,
      finalProfile: profileData ? `${profileData.username} / ${profileData.x_handle}` : "null",
      source: swrMatchesCurrent ? "SWR" : (initialProfile ? "initialProfile (getStaticProps)" : "swrFallback"),
    });
  }

  // Fetch podcast counts using the hook (only if profile has x_handle)
  const { count: totalPodcastsCount } = usePodcastNominationVotesCount({
    x_handle: profileData?.x_handle,
    distinct_voter: false,
    fallbackVotesCount: initialTotalPodcastsCount || 0,
  });

  // Fetch votes count using the hook
  const { count: totalVotesCount } = usePodcastNominationVotesCount({
    x_handle: profileData?.x_handle,
    fallbackVotesCount: initialTotalVotesCount || 0,
  });

  // Fetch top 5 podcast nominations for this x_handle
  const { nominations: fetchedPodNominations, isLoading: isNominationsLoading } = usePodcastNominations({
    xHandle: profileData?.x_handle,
    groupByVoter: false,
    limitNominations: 5,
    includePodcast: true,
    includeNominee: false,
    includeVotes: false,
  });

  // Track recently visited speaker for dashboard
  const hasTrackedProfileViewRef = useRef(false);
  useEffect(() => {
    if (hasTrackedProfileViewRef.current) return;
    if (!profileData || isProfileLoading) return;
    
    trackSpeakerVisit({
      id: profileData.id,
      username: profileData.username,
      x_handle: profileData.x_handle,
      first_name: profileData.first_name,
      last_name: profileData.last_name,
      image_url: profileData.image_url,
    });
    
    hasTrackedProfileViewRef.current = true;
  }, [profileData, isProfileLoading]);

  const isLoading = !initialProfile && !initialTotalPodcastsCount && !initialTotalVotesCount && !initialPodNominations && (isProfileLoading);
  const error = profileError;

  // Handle profile updates (specifically username changes)
  const handleProfileUpdate = async (updatedProfile: Profile) => {
    const currentUsername = typeof username === "string" ? username : "";
    const newUsername = updatedProfile.username;
    
    // Check if username has changed
    if (newUsername && newUsername !== currentUsername) {
      // Update URL to use new username
      await router.replace(`/profiles/${encodeURIComponent(newUsername)}`, undefined, { shallow: false });
      
      // Invalidate and refetch profile data for the new username
      await mutate(`/api/v2/profiles/${encodeURIComponent(newUsername)}`);
    } else {
      // If username didn't change, just invalidate current profile data
      await mutate(`/api/v2/profiles/${encodeURIComponent(currentUsername)}`);
    }
  };

  // Loading state
  if (isLoading) {
    return (
      <>
        <ProfileSEOHead username={username} resolvedOgImage={resolvedOgImage} />
        <div className="container mx-auto px-4 py-8">
        <div className="max-w-6xl mx-auto">
          {/* Back button */}
          <Link href="/speakers" className="inline-block mb-6">
            <Button variant="ghost" size="sm" className="h-9 px-3 text-sm">
              <ArrowLeft className="mr-2 h-4 w-4" />
              Back to Speakers
            </Button>
          </Link>

          <div className="flex items-center justify-center py-12">
            <div className="flex items-center gap-3">
              <Loader2 className="h-6 w-6 animate-spin" />
              <span className="text-lg">Loading profile...</span>
            </div>
          </div>
        </div>
        </div>
      </>
    );
  }

  // Error state
  if (error) {
    const errorMessage = error instanceof Error ? error.message : "Failed to load profile";

    return (
      <div className="container mx-auto px-4 py-8">
        <div className="max-w-6xl mx-auto">
          {/* Back button */}
          <Link href="/speakers" className="inline-block mb-6">
            <Button variant="ghost" size="sm" className="h-9 px-3 text-sm">
              <ArrowLeft className="mr-2 h-4 w-4" />
              Back to Speakers
            </Button>
          </Link>

          <div className="text-center py-12">
            <h1 className="text-2xl font-bold mb-4">Profile not found</h1>
            <p className="text-gray-600 dark:text-gray-400 mb-6">{errorMessage}</p>
            <Link href="/speakers">
              <Button>← Back to Speakers</Button>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // No data state
  if (!profileData) {
    return (
      <div className="container mx-auto px-4 py-8">
        <div className="max-w-6xl mx-auto">
          <div className="inline-block mb-6">
            <Button 
              variant="ghost" 
              size="sm" 
              className="h-9 px-3 text-sm"
              onClick={() => {
                if (typeof window !== "undefined" && window.history.length > 1) {
                  router.back();
                } else {
                  router.push("/profiles");
                }
              }}
            >
              <ArrowLeft className="mr-2 h-4 w-4" />
              Back
            </Button>
          </div>

          <div className="text-center py-12">
            <h1 className="text-2xl font-bold mb-4">No profile data available</h1>
            <Button
              onClick={() => {
                if (typeof window !== "undefined" && window.history.length > 1) {
                  router.back();
                } else {
                  router.push("/profiles");
                }
              }}
              disabled={false}
            >
              ← Back
            </Button>
          </div>
        </div>
      </div>
    );
  }

  const profile: Profile = profileData;
  
  // Use fetched nominations if available, otherwise fallback to initial data
  const podNominations = (fetchedPodNominations && fetchedPodNominations.length > 0) 
    ? fetchedPodNominations 
    : (initialPodNominations || []);

  // Check if this is a KOL profile
  const isKOL = isKOLProfile(profile);

  // SEO metadata - use absolute URLs for proper SSR SEO
  const baseUrl = initialUrl ? new URL(initialUrl).origin : (
    typeof window !== "undefined" ? window.location.origin : 
    (process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_BASE_URL || "https://dlogos.xyz")
  );
  const profileName = generateDisplayName(profile);
  
  // KOL-specific SEO data
  let pageTitle: string;
  let pageDescription: string;
  let pageKeywords: string;
  let podcastNominations: PodcastNomination[] = [];
  
  if (isKOL) {
    // KOL profile - voting and nomination focused SEO
    pageTitle = `dLogos | Vote for ${profileName}`;
    
    const bioText = profile.bio ? profile.bio.substring(0, 150) : "";
    const totalPodcasts = totalPodcastsCount || 0;
    const totalVotes = totalVotesCount || 0;
    
    pageDescription = profile.bio
      ? `Vote for ${profileName} on your favorite podcasts! ${bioText}${bioText.length >= 150 ? "..." : ""} Currently nominated for ${totalPodcasts} podcast${totalPodcasts === 1 ? "" : "s"} with ${totalVotes} vote${totalVotes === 1 ? "" : "s"} from fans.`
      : `Vote for ${profileName} on your favorite podcasts! See their podcast nominations and help get them booked on the shows you love. ${totalPodcasts} nomination${totalPodcasts === 1 ? "" : "s"}, ${totalVotes} vote${totalVotes === 1 ? "" : "s"}.`;
    
    podcastNominations = podNominations || [];
    const topPodcasts = podcastNominations.slice(0, 5).map((n: PodcastNomination) => n.podcast?.name).filter(Boolean).join(", ") || "";
    pageKeywords = `${profileName}, vote ${profileName}, ${profileName} podcast, ${profileName} podcast guest, nominate ${profileName}, ${profileName} nominations, podcast voting, podcast guest voting, ${profile.x_handle || ""}, ${topPodcasts}`;
  } else {
    // Fan profile - community member focused SEO
    pageTitle = `dLogos | ${profileName}`;
    pageDescription = profile.bio
      ? `${profileName} on dLogos. ${profile.bio.substring(0, 200)}${profile.bio.length > 200 ? "..." : ""}`
      : `View ${profileName}'s profile on dLogos. See their activity, votes, and more!`;
    pageKeywords = `${profileName}, dLogos profile, ${profile.x_handle || ""}`;
  }
  
  const pageUrl = initialUrl || `${baseUrl}/profiles/${encodeURIComponent(username as string)}`;
  const topPodcastNames = podcastNominations
    .slice(0, 3)
    .map((nomination: PodcastNomination) => nomination.podcast?.name)
    .filter(Boolean) as string[];

  return (
    <>
      <ProfileSEOHead
        profile={profile}
        totalPodcastsCount={totalPodcastsCount}
        totalVotesCount={totalVotesCount}
        podNominations={podNominations}
        username={username as string}
        initialUrl={initialUrl}
        resolvedOgImage={resolvedOgImage}
      />
      {profile && (
        <JsonLdScript
          graph={buildPersonProfileJsonLd({
            siteUrl: SITE_URL,
            profile: {
              username: profile.username || profile.x_handle?.replace(/^@/, "") || "",
              x_handle: profile.x_handle,
              display_name: [profile.first_name, profile.last_name].filter(Boolean).join(" ") || profile.username || "Profile",
              bio: profile.bio,
              image_url: profile.image_url,
            },
            podNominations,
          })}
        />
      )}
      {isKOL && (
        <section className="sr-only" aria-hidden="false">
          <p>
            {profileName} currently has {(totalPodcastsCount || 0).toLocaleString()} live podcast nomination{totalPodcastsCount === 1 ? "" : "s"} and {(totalVotesCount || 0).toLocaleString()} fan vote{totalVotesCount === 1 ? "" : "s"} on dLogos.
          </p>
          <p>
            {topPodcastNames.length > 0
              ? `Demand is already visible on ${topPodcastNames.join(", ")}.`
              : "The first visible demand signals on this speaker page can still be set by early supporters."}
          </p>
        </section>
      )}
      {isKOL && podNominations && podNominations.length > 0 && (
        <noscript>
          <h2>Podcasts {profileName} has been nominated on</h2>
          <ul>
            {podNominations.map((n: PodcastNomination) => {
              const podcastSlug = n.podcast?.slug;
              const xHandle = (n.x_handle || profile.x_handle || "").replace(/^@/, "");
              if (!podcastSlug) return null;
              const href = xHandle
                ? `/podcasts/${podcastSlug}/guests/${xHandle}`
                : `/podcasts/${podcastSlug}`;
              return (
                <li key={`${n.podcast_id}-${n.x_handle}`}>
                  <a href={href}>{n.podcast?.name}</a>
                  {typeof n.votes_count === "number" ? ` — ${n.votes_count} votes` : ""}
                </li>
              );
            })}
          </ul>
        </noscript>
      )}
      {/* Both views render full-bleed and bring their own back link and footer.
          The fan view used to sit inside a max-w-6xl container here, which its
          delphi hero cannot use — and that wrapper could never have covered
          every fan render anyway, because `isKOL` above reads node_type and
          ignores ?view=fan, which ProfileLayout honours. */}
      <ProfileLayout
        key={username as string}
        profile={profile}
        onProfileUpdate={handleProfileUpdate}
        initialProfileMedia={initialProfileMedia}
        initialProfileLinks={initialProfileLinks}
      />

      {isKOL && showSpeakerShare && (
        <UniversalShare
          isOpen={showSpeakerShare}
          onClose={() => setShowSpeakerShare(false)}
          shareSpeaker={{
            name: profileName,
            xHandle: profile.x_handle?.replace(/^@/, "") || undefined,
            slug: profile.slug ?? undefined,
            imageUrl: getAvatarImageUrl(profile.image_url) || undefined,
            profileUrl: typeof window !== "undefined" ? window.location.href : "",
          }}
        />
      )}
    </>
  );
}

// Add GetStaticProps to fetch profile data on the server
export const getStaticProps: GetStaticProps = async ({ params }) => {
  const { username } = params || {};

  try {
    const supabase = createBackendSupabaseClient();
    const { 
      profile, 
      totalPledgeAmount, 
      totalPodcastsCount, 
      totalVotesCount, 
      podNominations,
    } = await loadProfileWithActivity(username as string);

    // If no profile found, return 404. The revalidate matters: a notFound with
    // no revalidate is cached by ISR until the next deploy, so a profile created
    // after its URL was first hit (new X handle added via search) kept 404ing
    // at that URL for good. That was /mccammon.
    if (!profile) {
      return {
        notFound: true,
        revalidate: 60,
      };
    }

    // Fetch embedded media and links separately for speaker profiles only
    let initialProfileMedia: PodcastEmbeddedMedia[] = [];
    let initialProfileLinks: PodcastEmbeddedMedia[] = [];
    
    // Only fetch media and links for KOL/speaker profiles
    // Gated on the PROFILE, not on having an X handle: an X-less speaker has none,
    // so `profile.x_handle &&` skipped this block entirely and their "What People
    // Are Saying" media never loaded — even though seeding writes it successfully.
    // Filtering below is by nominee_profile_id for the same reason: those rows have
    // x_handle NULL (the sync trigger derives it from the profile).
    if (isKOLProfile(profile)) {

      try {
        // Fetch media items
        const { data: mediaData, error: mediaError } = await supabase
          .from("podcast_embedded_media")
          .select("*")
          .eq("nominee_profile_id", profile.id)
          .eq("status", "approved")
          .eq("show_on_speaker", true)
          .eq("asset_type", "media")
          .order("order", { ascending: true })
          .order("created_at", { ascending: false });

        if (!mediaError && mediaData) {
          initialProfileMedia = mediaData;
        }

        // Fetch link items
        const { data: linksData, error: linksError } = await supabase
          .from("podcast_embedded_media")
          .select("*")
          .eq("nominee_profile_id", profile.id)
          .eq("status", "approved")
          .eq("show_on_speaker", true)
          .eq("asset_type", "link")
          .order("order", { ascending: true })
          .order("created_at", { ascending: false });

        if (!linksError && linksData) {
          initialProfileLinks = linksData;
        }
      } catch (error) {
        console.error("Failed to fetch profile embedded media:", error);
      }
    }

    // Ensure all URLs are absolute - critical for social media sharing
    const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_BASE_URL || "https://dlogos.xyz";

    // Generate the canonical URL for this profile using username
    const canonicalUrl = `${baseUrl}/profiles/${profile.username || username}`;

    // Resolve the OG image URL with the same reachability-check pattern used
    // by guest nomination pages. Candidate chain: speaker share image ("sd"),
    // then speaker share default ("gd"), then the high-res Twitter avatar,
    // finally the site logo. This prevents crawlers from caching a 404 og:image
    // for days (the image is generated lazily client-side and may not exist yet).
    //
    // Storage is now written under the profile slug (every profile has one,
    // including X-less speakers), so slug is tried first at each tier; the
    // x_handle-keyed path is kept as a fallback purely to pick up anything
    // generated under the old scheme, not as an ongoing write target.
    // The admin hub's SEO Preview may have set this page's own default
    // (`page_config.share_overrides.seoDefaultVariant`) to one of its custom
    // upload slots — `profile` already carries page_config, so this is a sync
    // read plus one conditional lookup, never a query when nothing is set.
    const speakerOverrides = overridesFromPageConfig(profile.page_config);
    const speakerDefault = await resolveSeoDefaultVariant(
      createBackendServiceRoleClient(),
      "speaker",
      { profileId: profile.id },
      speakerOverrides?.seoDefaultVariant,
      "sd",
    );

    const resolvedOgImage = await resolveFirstReachableImageUrl(
      [
        speakerDefault.customImageUrl,
        profile.slug ? getSpeakerShareImageUrl(profile.slug, speakerDefault.toneCode) : null,
        profile.x_handle ? getSpeakerShareImageUrl(profile.x_handle, speakerDefault.toneCode) : null,
        profile.slug ? getSpeakerShareImageUrl(profile.slug, "gd") : null,
        profile.x_handle ? getSpeakerShareImageUrl(profile.x_handle, "gd") : null,
        profile.image_url ? getHighResTwitterAvatar(profile.image_url) : null,
      ],
      `${baseUrl}/logo_meta.jpg`,
    );

    return {
      props: {
        initialProfile: profile,
        initialTotalPodcastsCount: totalPodcastsCount,
        initialTotalVotesCount: totalVotesCount,
        initialPodNominations: podNominations,
        initialUrl: canonicalUrl,
        initialProfileMedia: initialProfileMedia,
        initialProfileLinks: initialProfileLinks,
        resolvedOgImage,
      },
      revalidate: 300, // Revalidate every 5 minutes
    };
  } catch (error) {
    console.error("Error in getStaticProps:", error);
    // Same as above: don't let a transient error pin a 404 until next deploy
    return {
      notFound: true,
      revalidate: 60,
    };
  }
};

// Add getStaticPaths to pre-render popular profiles
export const getStaticPaths: GetStaticPaths = async () => {
  try {
    const supabase = createBackendSupabaseClient();

    // Get most popular KOL profiles for pre-rendering (profiles with podcast nominations)
    const { data: kolProfiles, error } = await supabase
      .from("profiles")
      .select("username")
      .eq("is_public", true)
      .not("username", "is", null)
      .order("created_at", { ascending: false })
      .limit(50); // Pre-render top 50 profiles

    if (error || !kolProfiles) {
      console.error("Error fetching profiles for static paths:", error);
      return {
        paths: [],
        fallback: "blocking", // Generate page on-demand if not pre-rendered
      };
    }

    // Convert the profile usernames to paths for Next.js
    const paths = kolProfiles
      .filter(profile => profile.username)
      .map((profile) => ({
        params: { username: profile.username },
      }));

    return {
      paths,
      fallback: "blocking", // Generate page on-demand if not pre-rendered
    };
  } catch (error) {
    console.error("Error in getStaticPaths:", error);
    return {
      paths: [],
      fallback: "blocking",
    };
  }
};
