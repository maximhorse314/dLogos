import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Head from "next/head";
import dynamic from "next/dynamic";
import type { GetServerSideProps } from "next";
import { useRouter } from "next/router";
import { EpisodePlayerProvider } from "@/components/episode/playerContext";
import { parseTimeParam, formatMs } from "@/lib/episodes/time";
import { EpisodeHero } from "@/legacy/pages-router/share-images/components/episode/EpisodeHero";
import { EpisodeBreakdownSections } from "@/components/episode/EpisodeBreakdownSections";
import { EpisodeReviewsSection } from "@/components/episode/EpisodeReviewsSection";
import { EpisodeTranscriptSection } from "@/components/episode/EpisodeTranscriptSection";
import { EpisodeFactChecksSection } from "@/components/episode/EpisodeFactChecksSection";
import { EpisodeCommentsSection } from "@/components/episode/EpisodeCommentsSection";
import { EpisodeRightRail, EpisodeMobileRail, type ShareVisual } from "@/components/episode/EpisodeRightRail";
import { guestNameFromTitle } from "@/components/podcast/v3/v3DataMappers";
import { MoreEpisodesCarousel } from "@/components/episode/MoreEpisodesCarousel";
import { EpisodeFollowUpsSection } from "@/components/episode/EpisodeFollowUpsSection";
import type { ShareContext } from "@/components/podcast/v3/V3ShareModal";

const V3ShareModal = dynamic(
  () => import("@/components/podcast/v3/V3ShareModal").then((m) => m.V3ShareModal),
  { ssr: false }
);
const AskEpisodeSection = dynamic(
  () => import("@/components/episode/AskEpisodeSection").then((m) => m.AskEpisodeSection),
  { ssr: false }
);
import { V3SectionNav } from "@/components/podcast/v3/V3SectionNav";
import type { V3Section } from "@/components/podcast/v3/types";
import { AuthenticationDialog } from "@/components/auth/AuthenticationDialog";
import { useAuthState } from "@/hooks/useAuthState";
import { useEpisodeSaves, useToggleEpisodeSave } from "@/hooks/queries/useEpisodeSaves";
import { toast } from "@/components/ui/use-toast";
import { JsonLdScript } from "@/lib/seo/JsonLdScript";
import { loadEpisodePage, type EpisodePageData } from "@/lib/episodes/loadEpisodePage";
import { SITE_URL } from "@/lib/seo";

interface EpisodePageProps {
  data: EpisodePageData;
  canonicalUrl: string;
}


export default function EpisodePage({ data, canonicalUrl }: EpisodePageProps) {
  const { episode, podcast, rating } = data;
  const router = useRouter();

  const hasTakeaways = data.takeaways.length > 0;
  const hasChapters = data.chapters.length > 0;
  const hasBreakdown = hasTakeaways || hasChapters;
  const hasClaims = data.claims.length > 0;
  const hasTranscript = episode.transcript_status === "ready";

  // Scroll-spy nav reflects only the sections that actually render on this page.
  // Reviews and Discussion always mount (they hold composers / empty states).
  const sections: V3Section[] = [
    { id: "overview", label: "Overview" },
    ...(hasTakeaways ? [{ id: "takeaways", label: "Takeaways" }] : []),
    ...(hasClaims ? [{ id: "fact-check", label: "Fact check" }] : []),
    ...(hasChapters ? [{ id: "chapters", label: "Chapters" }] : []),
    ...(hasTranscript ? [{ id: "transcript", label: "Transcript" }] : []),
    ...(hasTranscript ? [{ id: "ask", label: "Ask" }] : []),
    { id: "reviews", label: "Reviews" },
    { id: "discussion", label: "Discussion" },
  ];

  // --- Scroll-position spy (copied from V3PodcastPage so the nav "works the
  // same way"). We track by DOM id rather than a registerRef map because the
  // section <section id> wrappers live inside child components and already
  // carry stable ids; the algorithm is otherwise identical.
  const [activeSection, setActiveSection] = useState("overview");
  const activeSectionRef = useRef("overview");
  const scrollIgnoreRef = useRef(false);
  const scrollIgnoreTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Stable list of nav section ids for the spy effect (avoids re-binding
  // listeners when `sections` is recreated each render).
  const sectionIdsRef = useRef<string[]>([]);
  sectionIdsRef.current = sections.map((s) => s.id);

  useEffect(() => {
    const updateActiveSection = () => {
      if (scrollIgnoreRef.current) return;
      // Active section = the section whose top has most recently passed 1/3 of
      // the viewport.
      const refLine = window.innerHeight / 3;
      let bestId = "overview";
      let bestTop = -Infinity;
      sectionIdsRef.current.forEach((id) => {
        const el = document.getElementById(id);
        // Skip elements inside a display:none subtree (e.g. a hidden shell copy).
        if (!el || !el.offsetParent) return;
        const top = el.getBoundingClientRect().top;
        if (top <= refLine && top > bestTop) {
          bestTop = top;
          bestId = id;
        }
      });
      if (bestId !== activeSectionRef.current) {
        activeSectionRef.current = bestId;
        setActiveSection(bestId);
      }
    };

    // Desktop: also listen directly on the app-shell scroll container.
    const desktopEl = document.querySelector("[data-app-shell-main]") as HTMLElement | null;
    const desktopContainer = desktopEl && desktopEl.clientHeight > 0 ? desktopEl : null;
    desktopContainer?.addEventListener("scroll", updateActiveSection, { passive: true });

    // Mobile + universal fallback: capture phase catches scroll from any inner
    // container, including an md:hidden AppShell wrapper that doesn't bubble.
    window.addEventListener("scroll", updateActiveSection, { passive: true, capture: true });

    updateActiveSection();
    return () => {
      desktopContainer?.removeEventListener("scroll", updateActiveSection);
      window.removeEventListener("scroll", updateActiveSection, true);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (scrollIgnoreTimerRef.current) clearTimeout(scrollIgnoreTimerRef.current);
    };
  }, []);

  const handleSectionClick = useCallback((sectionId: string) => {
    const el = document.getElementById(sectionId);
    if (!el) return;

    // Immediately highlight the tapped tab and suppress scroll-driven updates
    // for the duration of the smooth scroll so intermediate sections don't
    // steal focus.
    activeSectionRef.current = sectionId;
    setActiveSection(sectionId);
    scrollIgnoreRef.current = true;
    if (scrollIgnoreTimerRef.current) clearTimeout(scrollIgnoreTimerRef.current);
    scrollIgnoreTimerRef.current = setTimeout(() => {
      scrollIgnoreRef.current = false;
    }, 800);

    const scrollEl = document.querySelector("[data-app-shell-main]") as HTMLElement | null;
    const container = scrollEl && scrollEl.clientHeight > 0 ? scrollEl : null;
    if (container) {
      const stickyOffset = 140;
      const offsetTop =
        el.getBoundingClientRect().top -
        container.getBoundingClientRect().top +
        container.scrollTop -
        stickyOffset;
      container.scrollTo({ top: offsetTop, behavior: "smooth" });
    } else {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, []);

  // --- Favorite — the nav star rides the shared TanStack saves layer (same
  // cache key as the hero pills and card hearts, so every surface stays in
  // sync). Auth-gated via AuthenticationDialog like RateThisEpisode.
  const { userSignedIn } = useAuthState();
  const { data: saves } = useEpisodeSaves(episode.id);
  const toggleSave = useToggleEpisodeSave(episode.id);
  const [authOpen, setAuthOpen] = useState(false);
  const favoriteLoading = toggleSave.isPending;
  const isFavorited = saves?.favorite ?? false;

  const handleFavoriteClick = useCallback(() => {
    if (!userSignedIn) {
      setAuthOpen(true);
      return;
    }
    toggleSave.mutate(
      { kind: "favorite", surface: "episode_hero" },
      {
        onError: () =>
          toast({
            title: "Couldn't update your saves — try again.",
            variant: "destructive",
          }),
      }
    );
  }, [userSignedIn, toggleSave]);

  // Share-card imagery: campaign guest (photo) beats title-parsed guest
  // (initials via GoldRingAvatar); no guest → artwork-only preview.
  const shareVisual: ShareVisual = useMemo(
    () => ({
      guestName: data.campaignGuest?.name ?? guestNameFromTitle(episode.title),
      guestImage: data.campaignGuest?.imageUrl ?? null,
      podcastName: podcast.name,
      podcastImage: podcast.image_url,
      episodeImage: episode.image_url,
    }),
    [data.campaignGuest, episode.title, episode.image_url, podcast.name, podcast.image_url]
  );

  // --- Share — opens the same rich share modal as the podcast page, bound to
  // an episode context (all platform buttons route through useShare inside it).
  const [shareOpen, setShareOpen] = useState(false);
  const handleShare = useCallback(() => setShareOpen(true), []);
  const shareContext = useMemo<ShareContext>(
    () => ({
      type: "episode",
      title: episode.title,
      guestName: data.campaignGuest?.name ?? podcast.name,
      date: episode.date_published
        ? new Date(episode.date_published).toLocaleDateString("en-US")
        : "",
      duration: episode.duration_seconds ? formatMs(episode.duration_seconds * 1000) : "",
    }),
    [episode.title, episode.date_published, episode.duration_seconds, data.campaignGuest?.name, podcast.name]
  );

  // Moment deep-links (?t=) get their own og image (quote card when rendered,
  // artwork otherwise — resolved by the moment-card redirect route) and a
  // timestamped title, so shared moments preview as moments.
  const momentSeconds = parseTimeParam(
    Array.isArray(router.query.t) ? router.query.t[0] : (router.query.t as string | undefined)
  );
  const metaTitle =
    momentSeconds !== null
      ? `${episode.title} — moment at ${formatMs(momentSeconds * 1000)} | dLogos`
      : `${episode.title} — ${podcast.name} | dLogos`;
  const rawDescription = episode.description ?? `Listen to ${episode.title} from ${podcast.name}.`;
  const metaDescription = rawDescription.length > 160
    ? rawDescription.slice(0, 157) + "…"
    : rawDescription;
  const ogImage =
    momentSeconds !== null
      ? `${SITE_URL}/api/v2/episodes/${episode.id}/moment-card?t=${momentSeconds}`
      : episode.image_url ?? podcast.image_url ?? `${SITE_URL}/logo_meta.jpg`;

  // JSON-LD graph
  const jsonLd: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "PodcastEpisode",
    name: episode.title,
    url: canonicalUrl,
    partOfSeries: {
      "@type": "PodcastSeries",
      name: podcast.name,
    },
    ...(episode.date_published ? { datePublished: episode.date_published } : {}),
    ...(episode.description ? { description: episode.description } : {}),
    ...(episode.audio_url
      ? {
          associatedMedia: {
            "@type": "MediaObject",
            contentUrl: episode.audio_url,
          },
        }
      : {}),
    ...(rating.count > 0 && rating.average !== null
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: rating.average,
            ratingCount: rating.count,
            bestRating: 5,
            worstRating: 1,
          },
        }
      : {}),
  };

  return (
    <>
      <Head>
        <title>{metaTitle}</title>
        <meta name="description" content={metaDescription} />
        <link rel="canonical" href={canonicalUrl} />
        <meta property="og:title" content={metaTitle} />
        <meta property="og:description" content={metaDescription} />
        <meta property="og:image" content={ogImage} />
        <meta property="og:url" content={canonicalUrl} />
        <meta property="og:type" content="website" />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content={metaTitle} />
        <meta name="twitter:description" content={metaDescription} />
        <meta name="twitter:image" content={ogImage} />
      </Head>

      <JsonLdScript graph={jsonLd} />

      <div className="min-h-screen overflow-x-clip bg-white dark:bg-[#0e0b16] text-gray-900 dark:text-white">
        <EpisodePlayerProvider>
          <V3SectionNav
            sections={sections}
            activeSection={activeSection}
            onSectionClick={handleSectionClick}
            onShare={handleShare}
            isFavorited={isFavorited}
            onFavoriteClick={handleFavoriteClick}
            favoriteLoading={favoriteLoading}
            backHref={`/podcasts/${podcast.slug}`}
            backLabel={`Back to ${podcast.name}`}
            favoriteLabel="Favorite episode"
            unfavoriteLabel="Unfavorite episode"
            shareLabel="Share episode"
          />

          <main>
            <EpisodeHero data={data} />

            {/* Mobile / tablet rail mirror — sits inline below the hero, above
                the sections, since the sticky desktop rail is hidden below lg. */}
            <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 pt-6 lg:hidden">
              <EpisodeMobileRail
                episodeId={episode.id}
                episodeTitle={episode.title}
                shareUrl={canonicalUrl}
                hasBreakdown={hasBreakdown}
                visual={shareVisual}
              />
            </div>

            <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 pb-16 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] gap-10 lg:gap-12 pt-4 lg:pt-10">
              {/* Left column — consistent section rhythm: each section gets a
                  top rule + 12 padding, the first sheds its rule and sits
                  tighter. */}
              <div className="min-w-0 [&>section]:border-t [&>section]:border-gray-200 dark:[&>section]:border-white/10 [&>section]:pt-12 [&>section]:pb-12 [&>section:first-child]:border-t-0 [&>section:first-child]:pt-2 [&>section:last-child]:pb-0">
                {/* Takeaways → Fact check → Chapters. The breakdown component
                    renders takeaways then chapters; splitting the call keeps
                    the fact-check section between them. */}
                <EpisodeBreakdownSections
                  takeaways={data.takeaways}
                  chapters={[]}
                  episode={{ id: episode.id, title: episode.title, slug: episode.slug }}
                  podcast={{ slug: podcast.slug, name: podcast.name }}
                />
                <EpisodeFactChecksSection claims={data.claims} />
                <EpisodeBreakdownSections
                  takeaways={[]}
                  chapters={data.chapters}
                  episode={{ id: episode.id, title: episode.title, slug: episode.slug }}
                  podcast={{ slug: podcast.slug, name: podcast.name }}
                />
                {hasTranscript && (
                  <EpisodeTranscriptSection episodeId={episode.id} />
                )}
                {hasTranscript && (
                  <AskEpisodeSection
                    episodeId={episode.id}
                    chapters={data.chapters}
                  />
                )}
                <EpisodeReviewsSection
                  episodeId={episode.id}
                  initialCount={rating.count}
                />
                <EpisodeCommentsSection episodeId={episode.id} />

                {/* Keep the conversation going — top nominees of this podcast
                    with a Nominate CTA (real vote data). Renders only when the
                    loader found follow-ups; sits above the More carousel. */}
                <EpisodeFollowUpsSection
                  followUps={data.followUps}
                  podcast={podcast}
                />

                {/* In-show navigation — other episodes of this podcast */}
                <MoreEpisodesCarousel
                  podcastId={podcast.id}
                  podcastSlug={podcast.slug}
                  podcastName={podcast.name}
                  currentEpisodeId={episode.id}
                  podcastImage={podcast.image_url}
                />
              </div>

              {/* Right rail — sticky on desktop, hidden below lg */}
              <EpisodeRightRail
                episodeId={episode.id}
                episodeTitle={episode.title}
                shareUrl={canonicalUrl}
                hasBreakdown={hasBreakdown}
                visual={shareVisual}
              />
            </div>
          </main>
        </EpisodePlayerProvider>
      </div>

      <AuthenticationDialog
        open={authOpen}
        onOpenChange={setAuthOpen}
        onComplete={() => setAuthOpen(false)}
        title="Sign in to save episodes"
        description="Create an account or sign in to favorite episodes."
        allowEditEmail
      />

      {shareOpen && (
        <V3ShareModal
          isOpen={shareOpen}
          onClose={() => setShareOpen(false)}
          context={shareContext}
          previewImageUrl={episode.image_url ?? podcast.image_url ?? undefined}
          podcastSlug={podcast.slug}
        />
      )}
    </>
  );
}

export const getServerSideProps: GetServerSideProps<EpisodePageProps> = async ({
  params,
  res,
}) => {
  const slug = Array.isArray(params?.slug) ? params.slug[0] : params?.slug;
  const episodeSlug = Array.isArray(params?.episodeSlug)
    ? params.episodeSlug[0]
    : params?.episodeSlug;

  if (!slug || !episodeSlug) return { notFound: true };

  const data = await loadEpisodePage(slug, episodeSlug);
  if (!data) return { notFound: true };

  res.setHeader(
    "Cache-Control",
    "public, s-maxage=300, stale-while-revalidate=600"
  );

  const siteUrl = SITE_URL;
  const canonicalUrl = `${siteUrl}/podcasts/${slug}/episodes/${episodeSlug}`;

  return {
    props: {
      data,
      canonicalUrl,
    },
  };
};
