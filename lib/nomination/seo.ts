import type { UserIdentity } from "@/interfaces/petition";
import type { PledgeStats } from "@/interfaces/pledge";
import { buildPledgeSeoSentence } from "@/lib/seo/pledgeSeoSentence";
import { ensureAbsoluteUrl } from "@/utils/url-helpers";
import { unwrapProxiedImage } from "@/lib/images/renderable";
import { generateDisplayName } from "@/utils/utils";

/**
 * THE NOMINATION PAGE'S SEO, as pure functions over data the page already read.
 *
 * Copied, not extracted, from the Pages route (`pages/pages/podcasts/[slug]/guests/[xHandle]/index.tsx`:
 * `resolveGuestOgImage`, `getLatestTimestamp`, the "── SEO ──" block of
 * `getServerSideProps`, `GuestPageSEOHead`) and `components/GuestSEOHead.tsx` (the JSON-LD),
 * so the App Router route emits the same head. The Pages copies stay where they are because
 * `__tests__/pages/podcasts/[slug]/guests/[xHandle]/getServerSideProps.test.ts` pins them by
 * source position; both collapse onto this module when the Pages route retires.
 *
 * No I/O: every input is on the page's `core` + `sections` reads, so building the head costs
 * no extra round trip.
 */

export interface GuestSeoPodcast {
  slug: string;
  name: string;
  description?: string | null;
  image_url?: string | null;
  updated_at?: string | null;
}

/** The fields of a topic/question row the head and JSON-LD read. */
export interface GuestSeoTopic {
  id?: string;
  title: string;
  description?: string | null;
  votes_count?: number | null;
  updated_at?: string | null;
}

// ─── Title, description, keywords, freshness ──────────────────────────────────

/** The latest valid ISO timestamp among `values`, or undefined (`getLatestTimestamp`). */
export function latestTimestamp(values: Array<string | null | undefined>): string | undefined {
  const times = values
    .filter((value): value is string => Boolean(value))
    .map((value) => new Date(value).getTime())
    .filter((time) => !Number.isNaN(time));
  return times.length === 0 ? undefined : new Date(Math.max(...times)).toISOString();
}

export interface GuestSeo {
  displayName: string;
  title: string;
  description: string;
  keywords: string;
  canonicalUrl: string;
  modifiedTime: string | undefined;
}

/** Title, description (incl. the bot-only pledge sentence), keywords, canonical and
 *  `article:modified_time` — the Pages route's `getServerSideProps` "── SEO ──" block. */
export function buildGuestSeo(input: {
  siteUrl: string;
  podcast: GuestSeoPodcast;
  nominee: UserIdentity;
  nomineeSlug: string | null;
  nomineeXHandle: string | null;
  customTitle: string | null | undefined;
  signatureCount: number;
  pledgeEnabled: boolean;
  pledgeStats: Pick<PledgeStats, "pledge_count" | "total_amount_cents" | "unique_backers"> | null | undefined;
  firstVoteAt: string | null | undefined;
  topics: GuestSeoTopic[];
  questions: GuestSeoTopic[];
}): GuestSeo {
  const { siteUrl, podcast, nominee, topics, questions } = input;
  const displayName = generateDisplayName(nominee);
  const canonicalUrl = `${siteUrl}/podcasts/${podcast.slug}/guests/${input.nomineeSlug}`;

  const pledgeSeoSentence = input.pledgeEnabled ? buildPledgeSeoSentence(input.pledgeStats ?? undefined) : "";
  const customTitle = input.customTitle?.trim() || null;
  const title = customTitle ? `${customTitle} | dLogos` : `Get ${displayName} on ${podcast.name} | dLogos`;

  const description = `Vote to get ${displayName} on ${podcast.name}! Join ${input.signatureCount.toLocaleString()} supporters who want to see this dialogue happen.${pledgeSeoSentence} ${podcast.description ? podcast.description.replace(/<[^>]*>/g, "").substring(0, 100) + "..." : ""}`;

  const baseKeywords = `${displayName}, ${podcast.name}, ${podcast.name} podcast, ${displayName} ${podcast.name}, vote ${displayName}, nominate ${displayName}, ${podcast.name} guests, ${podcast.name} nominations, ${podcast.name} voting, podcast guest voting, ${input.nomineeXHandle ?? ""}`;
  const keywords = [baseKeywords, topics.map((t) => t.title).join(", "), questions.map((q) => q.title).join(", ")]
    .filter(Boolean)
    .join(", ");

  const modifiedTime = latestTimestamp([
    podcast.updated_at,
    input.firstVoteAt,
    ...topics.map((t) => t.updated_at),
    ...questions.map((q) => q.updated_at),
  ]);

  return { displayName, title, description, keywords, canonicalUrl, modifiedTime };
}

/** `og:image:alt` (`GuestPageSEOHead`). */
export function guestOgImageAlt(displayName: string, podcastName: string): string {
  return `Vote for ${displayName} on ${podcastName}`;
}

/** `twitter:creator`: the nominee's handle, else the site's. */
export function guestTwitterCreator(xHandle: string | null | undefined): string {
  return xHandle ? `@${xHandle.replace("@", "")}` : "@dLogosxyz";
}

/** `article:tag`s: the first five topics, then the first five questions. */
export function guestArticleTags(topics: GuestSeoTopic[], questions: GuestSeoTopic[]): string[] {
  return [...topics.slice(0, 5), ...questions.slice(0, 5)].map((t) => t.title);
}

// ─── JSON-LD ──────────────────────────────────────────────────────────────────

/** `GuestSEOHead`'s own display name — NOT `generateDisplayName`: no custom title, the raw
 *  handle, "Guest" last. Kept so the structured data matches the Pages route exactly. */
/** A stored image URL for JSON-LD: an old proxied URL unwrapped, then made absolute. */
function absoluteImage(url: string | null | undefined, siteUrl: string): string {
  return ensureAbsoluteUrl(url ? unwrapProxiedImage(url) : url, siteUrl);
}

function jsonLdDisplayName(nominee: UserIdentity): string {
  if (nominee.first_name && nominee.last_name) return `${nominee.first_name} ${nominee.last_name}`;
  if (nominee.first_name) return nominee.first_name;
  if (nominee.x_handle) return nominee.x_handle.replace("@", "");
  return "Guest";
}

/** The `@graph` `components/GuestSEOHead.tsx` emits: WebPage (+ breadcrumb), Person,
 *  VoteAction, PodcastSeries, and the topics/questions `ItemList` when there are any. */
export function buildGuestJsonLd(input: {
  siteUrl: string;
  podcast: GuestSeoPodcast;
  nominee: UserIdentity;
  canonicalUrl: string;
  imageUrl: string;
  voteCount: number;
  topTopics: GuestSeoTopic[];
  topQuestions: GuestSeoTopic[];
  modifiedTime?: string;
}): object {
  const { siteUrl, podcast, nominee, canonicalUrl, voteCount, topTopics, topQuestions, modifiedTime } = input;
  const displayName = jsonLdDisplayName(nominee);
  const podcastUrl = `${siteUrl}/podcasts/${podcast.slug}`;

  const cleanPodcastDescription =
    podcast.description
      ?.replace(/<[^>]*>/g, "")
      .replace(/[#*`]/g, "")
      .slice(0, 200)
      .trim() || `${podcast.name} podcast`;

  const topicsList = topTopics
    .slice(0, 3)
    .map((t) => t.title)
    .join(", ");
  const pageDescription = topicsList
    ? `Join ${voteCount.toLocaleString()} people voting for ${displayName} to appear on ${podcast.name}. Top discussion topics: ${topicsList}`
    : `Join ${voteCount.toLocaleString()} people voting for ${displayName} to appear on ${podcast.name}. Vote now to make this conversation happen!`;

  const absoluteImageUrl = absoluteImage(input.imageUrl, siteUrl);

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebPage",
        "@id": canonicalUrl,
        name: `Vote for ${displayName} on ${podcast.name} | dLogos`,
        description: pageDescription,
        url: canonicalUrl,
        image: absoluteImageUrl,
        primaryImageOfPage: { "@type": "ImageObject", url: absoluteImageUrl },
        ...(modifiedTime ? { dateModified: modifiedTime } : {}),
        mainEntity: { "@id": `${canonicalUrl}#person` },
        breadcrumb: {
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "Podcasts", item: `${siteUrl}/podcasts` },
            { "@type": "ListItem", position: 2, name: podcast.name, item: podcastUrl },
            { "@type": "ListItem", position: 3, name: displayName },
          ],
        },
        speakable: { "@type": "SpeakableSpecification", cssSelector: ["h1", ".hero-section", ".why-this-matters"] },
      },
      {
        "@type": "Person",
        "@id": `${canonicalUrl}#person`,
        name: displayName,
        image: absoluteImage(nominee.image_url, siteUrl),
        description: nominee.bio || `${displayName} is nominated as a guest for ${podcast.name}`,
        sameAs: nominee.x_handle ? [`https://x.com/${nominee.x_handle.replace("@", "")}`] : [],
        knowsAbout: [...topTopics.map((t) => t.title), ...topQuestions.map((q) => q.title)].filter(Boolean),
        subjectOf: { "@id": `${canonicalUrl}#voteaction` },
      },
      {
        "@type": "VoteAction",
        "@id": `${canonicalUrl}#voteaction`,
        name: `Vote for ${displayName} on ${podcast.name}`,
        description: `Cast your vote to get ${displayName} as a guest on ${podcast.name}. ${voteCount.toLocaleString()} people have voted.`,
        object: { "@id": `${canonicalUrl}#person` },
        target: {
          "@type": "EntryPoint",
          urlTemplate: canonicalUrl,
          actionPlatform: ["http://schema.org/DesktopWebPlatform", "http://schema.org/MobileWebPlatform"],
        },
        result: {
          "@type": "InteractionCounter",
          interactionType: "https://schema.org/VoteAction",
          userInteractionCount: voteCount,
        },
      },
      {
        "@type": "PodcastSeries",
        "@id": `${podcastUrl}#podcast`,
        name: podcast.name,
        description: cleanPodcastDescription,
        image: absoluteImage(podcast.image_url, siteUrl),
        url: podcastUrl,
      },
      ...(topTopics.length > 0 || topQuestions.length > 0
        ? [
            {
              "@type": "ItemList",
              "@id": `${canonicalUrl}#topics`,
              name: `Discussion topics for ${displayName} on ${podcast.name}`,
              description: "Community-suggested topics and questions for this podcast appearance",
              numberOfItems: topTopics.length + topQuestions.length,
              itemListElement: [
                ...topTopics.map((topic, index) => ({
                  "@type": "ListItem",
                  position: index + 1,
                  name: topic.title,
                  description: topic.description || `Discussion topic with ${topic.votes_count || 0} community votes`,
                })),
                ...topQuestions.map((question, index) => ({
                  "@type": "ListItem",
                  position: topTopics.length + index + 1,
                  name: question.title,
                  description: question.description || `Question with ${question.votes_count || 0} community votes`,
                })),
              ],
            },
          ]
        : []),
    ],
  };
}
