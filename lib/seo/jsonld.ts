import { profileUrl } from "@/lib/seo/profileUrl";
import { unwrapProxiedImage } from "@/lib/images/renderable";

/** A stored image URL as JSON-LD states it: an old proxied URL unwrapped, empty as absent. */
const jsonLdImage = (url: string | null | undefined): string | undefined => (url ? unwrapProxiedImage(url) : "") || undefined;

type Graph = { "@context": "https://schema.org"; "@graph": Array<Record<string, unknown>> };

function nonEmpty<T>(arr: T[], label: string): T[] {
  if (!arr.length) throw new Error(`${label} must be non-empty for JSON-LD output`);
  return arr;
}

export function buildWebSiteJsonLd({ siteUrl }: { siteUrl: string }): Graph {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": `${siteUrl}/#website`,
        url: siteUrl,
        name: "dLogos",
        description: "Audience-driven podcasting. Vote, nominate, and shape the conversations you want to hear.",
        publisher: { "@type": "Organization", name: "dLogos", url: siteUrl, logo: `${siteUrl}/logo_meta.jpg` },
        potentialAction: {
          "@type": "SearchAction",
          target: { "@type": "EntryPoint", urlTemplate: `${siteUrl}/podcasts?search={search_term_string}` },
          "query-input": "required name=search_term_string",
        },
      },
    ],
  };
}

interface PodcastSummary {
  slug: string;
  name: string;
  description?: string | null;
  image_url?: string | null;
  votes_count?: number;
  nominations_count?: number;
  updated_at?: string;
}

export function buildPodcastListJsonLd({
  siteUrl,
  pageUrl,
  podcasts,
  pageName = "Podcasts on dLogos",
  pageDescription = "Browse podcasts where fans nominate guests, vote on demand, and shape the next episode.",
}: {
  siteUrl: string;
  pageUrl: string;
  podcasts: PodcastSummary[];
  pageName?: string;
  pageDescription?: string;
}): Graph {
  nonEmpty(podcasts, "podcasts");
  return {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "CollectionPage", "@id": pageUrl, url: pageUrl, name: pageName, description: pageDescription },
      {
        "@type": "ItemList",
        "@id": `${pageUrl}#podcasts`,
        name: pageName,
        numberOfItems: podcasts.length,
        itemListOrder: "https://schema.org/ItemListOrderDescending",
        itemListElement: podcasts.map((p, i) => ({
          "@type": "ListItem",
          position: i + 1,
          item: {
            "@type": "PodcastSeries",
            "@id": `${siteUrl}/podcasts/${p.slug}#podcast`,
            url: `${siteUrl}/podcasts/${p.slug}`,
            name: p.name,
            description: (p.description || "").replace(/<[^>]*>/g, "").slice(0, 220),
            image: jsonLdImage(p.image_url),
            ...(p.updated_at ? { dateModified: p.updated_at } : {}),
            ...(p.votes_count != null
              ? {
                  interactionStatistic: {
                    "@type": "InteractionCounter",
                    interactionType: "https://schema.org/VoteAction",
                    userInteractionCount: p.votes_count,
                  },
                }
              : {}),
          },
        })),
      },
    ],
  };
}

interface NomineeSummary {
  /** Canonical profile slug — preferred guest-URL identifier. */
  slug?: string | null;
  /** Null for X-less nominees. */
  x_handle: string | null;
  display_name: string;
  image_url?: string | null;
  bio?: string | null;
  votes_count: number;
}

export function buildPodcastSeriesWithNomineesJsonLd({
  siteUrl,
  podcast,
  topNominees,
}: {
  siteUrl: string;
  podcast: PodcastSummary;
  topNominees: NomineeSummary[];
}): Graph {
  const podcastUrl = `${siteUrl}/podcasts/${podcast.slug}`;
  const graph: Array<Record<string, unknown>> = [
    {
      "@type": "PodcastSeries",
      "@id": `${podcastUrl}#podcast`,
      url: podcastUrl,
      name: podcast.name,
      description: (podcast.description || "").replace(/<[^>]*>/g, "").slice(0, 220),
      image: jsonLdImage(podcast.image_url),
      ...(podcast.updated_at ? { dateModified: podcast.updated_at } : {}),
    },
    {
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Podcasts", item: `${siteUrl}/podcasts` },
        { "@type": "ListItem", position: 2, name: podcast.name },
      ],
    },
  ];

  // Only emit ItemList when there's actually something in it. An empty
  // ItemList (numberOfItems: 0, itemListElement: []) is worse than no list at
  // all — Google flags it as broken structured data and the audit forbids it.
  if (topNominees.length > 0) {
    graph.push({
      "@type": "ItemList",
      "@id": `${podcastUrl}#top-nominees`,
      name: `Top nominated guests for ${podcast.name}`,
      description: `The leading guests that listeners want to hear on ${podcast.name}.`,
      numberOfItems: topNominees.length,
      itemListOrder: "https://schema.org/ItemListOrderDescending",
      itemListElement: topNominees.map((n, i) => {
        // Canonical guest URL is the profile slug; bare handle is the legacy
        // fallback. X-less nominees only have a slug and no x.com sameAs.
        const guestId = n.slug ?? n.x_handle;
        return {
          "@type": "ListItem",
          position: i + 1,
          url: `${podcastUrl}/guests/${guestId}`,
          item: {
            "@type": "Person",
            "@id": `${podcastUrl}/guests/${guestId}#person`,
            name: n.display_name,
            image: jsonLdImage(n.image_url),
            description: n.bio || undefined,
            ...(n.x_handle
              ? { sameAs: [`https://x.com/${n.x_handle.replace(/^@/, "")}`] }
              : {}),
            subjectOf: {
              "@type": "VoteAction",
              name: `Vote for ${n.display_name} on ${podcast.name}`,
              result: {
                "@type": "InteractionCounter",
                interactionType: "https://schema.org/VoteAction",
                userInteractionCount: n.votes_count,
              },
              target: {
                "@type": "EntryPoint",
                urlTemplate: `${podcastUrl}/guests/${guestId}`,
              },
            },
          },
        };
      }),
    });
  }

  return { "@context": "https://schema.org", "@graph": graph };
}

interface SpeakerSummary {
  x_handle: string;
  display_name: string;
  image_url?: string | null;
  bio?: string | null;
  votes_count: number;
}

export function buildSpeakerListJsonLd({
  siteUrl,
  pageUrl,
  speakers,
}: {
  siteUrl: string;
  pageUrl: string;
  speakers: SpeakerSummary[];
}): Graph {
  nonEmpty(speakers, "speakers");
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "CollectionPage",
        "@id": pageUrl,
        url: pageUrl,
        name: "Speakers fans want on podcasts | dLogos",
        description: "Discover speakers and public figures with real listener demand across podcasts.",
      },
      {
        "@type": "ItemList",
        "@id": `${pageUrl}#speakers`,
        numberOfItems: speakers.length,
        itemListOrder: "https://schema.org/ItemListOrderDescending",
        itemListElement: speakers.map((s, i) => ({
          "@type": "ListItem",
          position: i + 1,
          url: `${siteUrl}${profileUrl(s.x_handle)}`,
          item: {
            "@type": "Person",
            "@id": `${siteUrl}${profileUrl(s.x_handle)}#person`,
            name: s.display_name,
            image: jsonLdImage(s.image_url),
            description: s.bio || undefined,
            sameAs: [`https://x.com/${s.x_handle.replace(/^@/, "")}`],
            interactionStatistic: {
              "@type": "InteractionCounter",
              interactionType: "https://schema.org/VoteAction",
              userInteractionCount: s.votes_count,
            },
          },
        })),
      },
    ],
  };
}

interface NominationSummary {
  /** The nomination page's site path (`/podcasts/<show>/guests/<nominee>`). */
  href: string;
  guest: string;
  podcast: string;
}

/** A browse index of nominations (/nominations): the page and an ordered list of nomination pages. */
export function buildNominationListJsonLd({
  siteUrl,
  pageUrl,
  nominations,
  pageName = "Podcast nominations on dLogos",
  pageDescription = "Every conversation fans are asking for: a guest nominated for a podcast, ranked by fan votes.",
}: {
  siteUrl: string;
  pageUrl: string;
  nominations: NominationSummary[];
  pageName?: string;
  pageDescription?: string;
}): Graph {
  nonEmpty(nominations, "nominations");
  return {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "CollectionPage", "@id": pageUrl, url: pageUrl, name: pageName, description: pageDescription },
      {
        "@type": "ItemList",
        "@id": `${pageUrl}#nominations`,
        name: pageName,
        numberOfItems: nominations.length,
        itemListOrder: "https://schema.org/ItemListOrderDescending",
        itemListElement: nominations.map((n, i) => ({
          "@type": "ListItem",
          position: i + 1,
          url: `${siteUrl}${n.href}`,
          name: `${n.guest} on ${n.podcast}`,
        })),
      },
    ],
  };
}

interface BlogPostSummary {
  slug: string;
  title: string;
  description?: string | null;
  author_name?: string | null;
  published_at?: string | null;
  updated_at?: string | null;
  cover_image_url?: string | null;
}

export function buildBlogPostingJsonLd({ siteUrl, post }: { siteUrl: string; post: BlogPostSummary }): Graph {
  const postUrl = `${siteUrl}/blog/${post.slug}`;
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BlogPosting",
        "@id": postUrl,
        mainEntityOfPage: postUrl,
        headline: post.title,
        description: post.description || undefined,
        image: jsonLdImage(post.cover_image_url),
        author: { "@type": "Person", name: post.author_name || "dLogos" },
        publisher: {
          "@type": "Organization",
          name: "dLogos",
          logo: { "@type": "ImageObject", url: `${siteUrl}/logo_meta.jpg` },
        },
        ...(post.published_at ? { datePublished: post.published_at } : {}),
        ...(post.updated_at ? { dateModified: post.updated_at } : {}),
      },
    ],
  };
}

export function buildBreadcrumbJsonLd({ crumbs }: { crumbs: Array<{ name: string; url?: string }> }): Graph {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BreadcrumbList",
        itemListElement: crumbs.map((c, i) => ({
          "@type": "ListItem",
          position: i + 1,
          name: c.name,
          ...(c.url ? { item: c.url } : {}),
        })),
      },
    ],
  };
}

interface ProfileSummary {
  username: string;
  x_handle?: string | null;
  display_name: string;
  bio?: string | null;
  image_url?: string | null;
}

export function buildPersonProfileJsonLd({
  siteUrl,
  profile,
  podNominations,
}: {
  siteUrl: string;
  profile: ProfileSummary;
  podNominations: Array<{ podcast?: { name?: string } | null }>;
}): Graph {
  const url = `${siteUrl}${profileUrl(profile.username || profile.x_handle)}`;
  const knowsAbout = podNominations
    .map((n) => n.podcast?.name)
    .filter((n): n is string => !!n);
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "ProfilePage",
        "@id": url,
        url: url,
        mainEntity: { "@id": `${url}#person` },
      },
      {
        "@type": "Person",
        "@id": `${url}#person`,
        name: profile.display_name,
        url: url,
        image: jsonLdImage(profile.image_url),
        description: profile.bio || undefined,
        ...(profile.x_handle
          ? { sameAs: [`https://x.com/${profile.x_handle.replace(/^@/, "")}`] }
          : {}),
        ...(knowsAbout.length ? { knowsAbout } : {}),
      },
    ],
  };
}

export function mergeJsonLdGraphs(...graphs: Graph[]): Graph {
  return {
    "@context": "https://schema.org",
    "@graph": graphs.flatMap((g) => g["@graph"]),
  };
}
