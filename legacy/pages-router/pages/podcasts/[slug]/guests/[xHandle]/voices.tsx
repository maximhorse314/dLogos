import React, { useMemo, useState } from "react";
import Link from "next/link";
import { GetStaticProps, GetStaticPaths } from "next";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/atoms/button/Button";
import { Card } from "@/components/ui/card";
import { MediaGridBase } from "@/components/common/MediaGridBase";
import { DiveDeeperLinkCard } from "@/components/podcast/v3/DiveDeeperLinkCard";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { resolveNomineeIdentifier } from "@/services/nomineeProfileService";
import { PodcastBase, PodcastEmbeddedMedia } from "@/interfaces/podcast";
import { UserIdentity } from "@/interfaces/petition";
import {
  derivePlatformTabs,
  detectPlatform,
  isDLogosMediaItem,
  type PlatformId,
  type SayingTabId,
} from "@/components/nomination/savingSectionTabs";
import {
  formatTwitterHandle,
  isValidTwitterHandle,
  generateDisplayName,
  generatePodGuestUrl,
} from "@/utils/utils";
import { getProxiedImageUrl } from "@/utils/imageProxy";

interface VoicesPageProps {
  podcast: PodcastBase | null;
  nominee: UserIdentity | null;
  media: PodcastEmbeddedMedia[];
  error: string | null;
}

function platformLabel(p: PlatformId): string {
  switch (p) {
    case "youtube":
      return "YouTube";
    case "twitter":
      return "X";
    case "reddit":
      return "Reddit";
    case "tiktok":
      return "TikTok";
    case "instagram":
      return "Instagram";
    case "facebook":
      return "Facebook";
  }
}

// Add GetStaticProps to fetch data on the server
export const getStaticProps: GetStaticProps<VoicesPageProps> = async ({
  params,
}) => {
  const { slug, xHandle: rawIdentifier } = params || {};

  if (!slug || typeof slug !== "string" || !rawIdentifier || typeof rawIdentifier !== "string") {
    return { notFound: true };
  }

  // ── Phase 7: slug-canonical routing ────────────────────────────────────────
  // getStaticProps supports `redirect` — emit a permanent redirect when the
  // segment is a legacy handle rather than the canonical profile slug.
  const resolvedProfile = await resolveNomineeIdentifier(rawIdentifier);
  if (!resolvedProfile) {
    return { notFound: true };
  }

  const paramLower = rawIdentifier.toLowerCase();
  if (paramLower !== resolvedProfile.slug) {
    return {
      redirect: {
        destination: `/podcasts/${slug}/guests/${resolvedProfile.slug}/voices`,
        // permanent: false (307) — ISR pages must never emit permanent (308/301)
        // redirects because CDN caches them indefinitely with no purge path.
        // Using permanent:true here would cache legacy-handle → slug redirects
        // on the CDN forever, breaking any future slug change.
        permanent: false,
      },
    };
  }

  const formattedHandle = resolvedProfile.x_handle;
  // ───────────────────────────────────────────────────────────────────────────

  try {
    const supabase = createBackendSupabaseClient();

    // Get podcast by slug
    const { data: podcastData, error: podcastError } = await supabase
      .from("podcasts")
      .select("id, name, slug, description, image_url")
      .eq("slug", slug)
      .single();

    if (podcastError || !podcastData) {
      console.error("Podcast not found:", { slug, error: podcastError });
      return { notFound: true };
    }

    const podcast: PodcastBase = {
      ...podcastData,
      image_url: getProxiedImageUrl(podcastData.image_url),
    };

    // Verify nomination exists (handle-based or X-less via profile FK).
    let nominee: UserIdentity | null = null;
    if (formattedHandle) {
      const { data: nominations, error: nominationsError } = await supabase.rpc(
        "get_podcast_nomination_votes",
        {
          p_podcast_id: podcast.id,
          p_x_handle: formattedHandle,
          p_group_by_voter: false,
          p_include_podcast: false,
          p_include_votes_podcast: false,
          p_include_votes_nominee: false,
          p_include_votes_voter: false,
        }
      );

      if (nominationsError || !nominations || nominations.length === 0) {
        console.error("Nomination not found:", { podcastId: podcast.id, xHandle: formattedHandle, error: nominationsError });
        return { notFound: true };
      }
      nominee = nominations[0]?.nominee || null;
    } else {
      // X-less nominee: verify by signature count
      const { count } = await supabase
        .from("nomination_signatures")
        .select("id", { count: "exact", head: true })
        .eq("podcast_id", podcast.id)
        .eq("nominee_profile_id", resolvedProfile.id);
      if (!count || count === 0) {
        return { notFound: true };
      }
      nominee = {
        first_name: resolvedProfile.first_name,
        last_name: resolvedProfile.last_name,
        x_handle: undefined,
        bio: resolvedProfile.bio,
        image_url: resolvedProfile.image_url,
      } as UserIdentity;
    }

    if (!nominee) {
      return { notFound: true };
    }

    // Fetch all media/link rows for this nomination.
    // X-less nominees have no x_handle media rows — return empty array.
    const { data: mediaData, error: mediaError } = formattedHandle
      ? await supabase
          .from("podcast_embedded_media")
          .select("*")
          .eq("podcast_id", podcast.id)
          .eq("x_handle", formattedHandle)
          .eq("status", "approved")
          .eq("show_on_nomination", true)
          .order("order", { ascending: true })
          .order("created_at", { ascending: false })
      : { data: [], error: null };

    if (mediaError) {
      console.error("Failed to fetch media:", mediaError);
    }

    const media: PodcastEmbeddedMedia[] = mediaData || [];

    return {
      props: {
        podcast,
        nominee,
        media,
        error: null,
      },
      revalidate: 60, // ISR: Regenerate page every 60 seconds
    };
  } catch (error) {
    console.error("Unexpected error in getStaticProps:", error);
    return {
      notFound: true,
    };
  }
};

// No build-time prerendering. The Vercel BUILD runs against a database that
// may not have this branch's migrations yet (preview builds point at staging
// while migrations apply to the Supabase branch DB; develop deploys can race
// the migration push). Prerendering top nominations here made the build itself
// depend on the new profiles.slug schema and failed with
// "column profiles.slug does not exist". Every voices page is generated
// on-demand via fallback:"blocking" + ISR (revalidate in getStaticProps),
// where the deployed code and the migrated database are live together.
export const getStaticPaths: GetStaticPaths = async () => {
  return {
    paths: [],
    fallback: "blocking",
  };
};

export default function PodcastNominationVoicesPage({
  podcast,
  nominee,
  media,
  error,
}: VoicesPageProps) {
  const [activeTab, setActiveTab] = useState<SayingTabId>("all");
  const sortedMedia = useMemo(
    () => [...(media ?? [])].sort((a, b) => a.order - b.order),
    [media],
  );
  const platformTabs = useMemo(
    () => derivePlatformTabs(sortedMedia),
    [sortedMedia],
  );
  const showOthers = useMemo(
    () =>
      sortedMedia.some(
        (item) => item.asset_type === "link" || !detectPlatform(item.asset_url),
      ),
    [sortedMedia],
  );
  const showDlogos = useMemo(
    () => sortedMedia.some(isDLogosMediaItem),
    [sortedMedia],
  );
  const allTabs: { id: SayingTabId; label: string }[] = [
    { id: "all", label: "All" },
    ...(showDlogos ? [{ id: "dlogos" as SayingTabId, label: "dLogos" }] : []),
    ...platformTabs.map((p) => ({ id: p as SayingTabId, label: platformLabel(p) })),
    ...(showOthers ? [{ id: "others" as SayingTabId, label: "Others" }] : []),
  ];
  const showTabStrip = allTabs.length > 1;
  const activeItems = useMemo(() => {
    if (activeTab === "all") return sortedMedia;
    if (activeTab === "dlogos") return sortedMedia.filter(isDLogosMediaItem);
    if (activeTab === "others") {
      return sortedMedia.filter(
        (item) => item.asset_type === "link" || !detectPlatform(item.asset_url),
      );
    }
    return sortedMedia.filter((item) => detectPlatform(item.asset_url) === activeTab);
  }, [activeTab, sortedMedia]);
  const { mediaForGrid, linkItemsForCards } = useMemo(() => {
    if (activeTab === "others") {
      return { mediaForGrid: [] as PodcastEmbeddedMedia[], linkItemsForCards: activeItems };
    }
    const mediaGridItems: PodcastEmbeddedMedia[] = [];
    const linkCardItems: PodcastEmbeddedMedia[] = [];
    for (const item of activeItems) {
      if (item.asset_type === "media" && detectPlatform(item.asset_url)) {
        mediaGridItems.push(item);
      } else {
        linkCardItems.push(item);
      }
    }
    return { mediaForGrid: mediaGridItems, linkItemsForCards: linkCardItems };
  }, [activeItems, activeTab]);

  if (error || !podcast || !nominee) {
    return (
      <div className="min-h-screen">
        <div className="container mx-auto px-4 py-8">
          <div className="text-center">
            <h1 className="text-2xl font-bold mb-4">Nomination not found</h1>
            <p className="text-muted-foreground mb-6">
              The nomination you&apos;re looking for doesn&apos;t exist or has been removed.
            </p>
            <Link href="/podcasts">
              <Button variant="primary">Back to Podcasts</Button>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const displayName = generateDisplayName(nominee);
  const backUrl = generatePodGuestUrl(podcast.slug, nominee.x_handle) || `/podcasts/${podcast.slug}`;

  return (
    <div className="min-h-screen">
      <div className="container mx-auto px-4 py-8 max-w-7xl">
        {/* Header */}
        <div className="mb-8">
          <Link href={backUrl}>
            <Button variant="text" className="mb-4 -ml-4">
              <ArrowLeft className="mr-2 h-4 w-4" />
              Back to Nomination
            </Button>
          </Link>

          <div className="space-y-4">
            <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
              <div className="flex-1">
                <h1 className="text-3xl md:text-4xl font-bold mb-4">
                  Voices Supporting {displayName} on {podcast.name}
                </h1>
                <p className="text-lg text-muted-foreground max-w-3xl">
                  Explore all the media content, discussions, and voices supporting this nomination.
                  From videos to social media posts, see why {displayName} should
                  appear on {podcast.name}!
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="w-full max-w-none space-y-6">
          {sortedMedia.length > 0 ? (
            <>
              {showTabStrip && (
                <div className="flex min-w-0 gap-2 overflow-x-auto pb-1 scrollbar-hide sm:flex-wrap sm:overflow-visible sm:pb-0" role="tablist">
                  {allTabs.map((tab) => (
                    <button
                      key={tab.id}
                      role="tab"
                      aria-selected={activeTab === tab.id}
                      onClick={() => setActiveTab(tab.id)}
                      className={`shrink-0 whitespace-nowrap px-3 py-1.5 rounded-full text-sm font-medium transition-colors ${
                        activeTab === tab.id
                          ? "bg-dld-violet/15 text-dld-violet"
                          : "text-gray-500 hover:text-gray-900 dark:hover:text-white"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              )}
              {activeTab === "others" ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {linkItemsForCards.map((item) => (
                    <DiveDeeperLinkCard
                      key={item.id}
                      url={item.asset_url}
                      description={item.description ?? undefined}
                    />
                  ))}
                </div>
              ) : (
                <MediaGridBase
                  items={mediaForGrid}
                  maxColumns={3}
                  useMasonry={true}
                  showDiveDeeper={false}
                  preserveOrder
                  extraItems={linkItemsForCards.map((item) => (
                    <DiveDeeperLinkCard
                      key={item.id}
                      url={item.asset_url}
                      description={item.description ?? undefined}
                    />
                  ))}
                />
              )}
            </>
          ) : (
            <Card className="p-12 text-center">
              <h2 className="text-xl font-semibold mb-2">No media content yet</h2>
              <p className="text-muted-foreground">
                This nomination doesn&apos;t have any media content to display yet.
              </p>
            </Card>
          )}
        </div>

        {/* Footer */}
        <div className="mt-16 text-center">
          <Link href={backUrl}>
            <Button variant="primary" size="lg">
              View Nomination
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
}
