import Head from "next/head";
import React from "react";
import { PodcastBase, Topic } from "@/interfaces/podcast";
import { UserIdentity } from "@/interfaces/petition";
import { ensureAbsoluteUrl, getBaseUrl } from "@/utils/url-helpers";
import { escapeForScriptTag } from "@/lib/seo/JsonLdScript";

interface GuestSEOHeadProps {
  podcast: PodcastBase;
  nominee: UserIdentity;
  canonicalUrl: string;
  imageUrl: string;
  voteCount: number;
  topTopics: Topic[];
  topQuestions: Topic[];
  modifiedTime?: string;
}

/**
 * Generates a display name from a UserIdentity object
 */
function generateDisplayName(nominee: UserIdentity): string {
  if (nominee.first_name && nominee.last_name) {
    return `${nominee.first_name} ${nominee.last_name}`;
  }
  if (nominee.first_name) {
    return nominee.first_name;
  }
  if (nominee.x_handle) {
    // Remove @ if present and capitalize first letter
    const handle = nominee.x_handle.replace("@", "");
    return handle;
  }
  return "Guest";
}

/**
 * SEO component for podcast guest pages with JSON-LD structured data
 * Optimized for Google and LLM search engines (ChatGPT, Perplexity, etc.)
 */
const GuestSEOHead: React.FC<GuestSEOHeadProps> = ({
  podcast,
  nominee,
  canonicalUrl,
  imageUrl,
  voteCount,
  topTopics,
  topQuestions,
  modifiedTime,
}) => {
  const baseUrl = getBaseUrl();
  const displayName = generateDisplayName(nominee);

  // Clean podcast description for schema
  const cleanPodcastDescription = podcast.description
    ?.replace(/<[^>]*>/g, "") // Remove HTML tags
    .replace(/[#*`]/g, "") // Remove markdown characters
    .slice(0, 200)
    .trim() || `${podcast.name} podcast`;

  // Build dynamic page title and description
  const pageTitle = `Vote for ${displayName} on ${podcast.name} | dLogos`;

  // Create description with topics
  const topicsList = topTopics.slice(0, 3).map(t => t.title).join(", ");
  const pageDescription = topicsList
    ? `Join ${voteCount.toLocaleString()} people voting for ${displayName} to appear on ${podcast.name}. Top discussion topics: ${topicsList}`
    : `Join ${voteCount.toLocaleString()} people voting for ${displayName} to appear on ${podcast.name}. Vote now to make this conversation happen!`;

  // Ensure image URL is absolute
  const absoluteImageUrl = ensureAbsoluteUrl(imageUrl);
  const nomineeImageUrl = ensureAbsoluteUrl(nominee.image_url);
  const podcastImageUrl = ensureAbsoluteUrl(podcast.image_url);

  // Generate JSON-LD structured data with @graph for multiple entities
  const structuredData = {
    "@context": "https://schema.org",
    "@graph": [
      // 1. WebPage - Main entity
      {
        "@type": "WebPage",
        "@id": canonicalUrl,
        "name": pageTitle,
        "description": pageDescription,
        "url": canonicalUrl,
        "image": absoluteImageUrl,
        "primaryImageOfPage": {
          "@type": "ImageObject",
          "url": absoluteImageUrl,
        },
        ...(modifiedTime ? { "dateModified": modifiedTime } : {}),
        "mainEntity": { "@id": `${canonicalUrl}#person` },
        "breadcrumb": {
          "@type": "BreadcrumbList",
          "itemListElement": [
            {
              "@type": "ListItem",
              "position": 1,
              "name": "Podcasts",
              "item": `${baseUrl}/podcasts`,
            },
            {
              "@type": "ListItem",
              "position": 2,
              "name": podcast.name,
              "item": `${baseUrl}/podcasts/${podcast.slug}`,
            },
            {
              "@type": "ListItem",
              "position": 3,
              "name": displayName,
            },
          ],
        },
        "speakable": {
          "@type": "SpeakableSpecification",
          "cssSelector": ["h1", ".hero-section", ".why-this-matters"],
        },
      },

      // 2. Person - The nominee/guest
      {
        "@type": "Person",
        "@id": `${canonicalUrl}#person`,
        "name": displayName,
        "image": nomineeImageUrl,
        "description": nominee.bio || `${displayName} is nominated as a guest for ${podcast.name}`,
        "sameAs": nominee.x_handle
          ? [`https://x.com/${nominee.x_handle.replace("@", "")}`]
          : [],
        "knowsAbout": [
          ...topTopics.map((t) => t.title),
          ...topQuestions.map((q) => q.title),
        ].filter(Boolean),
        "subjectOf": { "@id": `${canonicalUrl}#voteaction` },
      },

      // 3. VoteAction - The voting mechanism
      {
        "@type": "VoteAction",
        "@id": `${canonicalUrl}#voteaction`,
        "name": `Vote for ${displayName} on ${podcast.name}`,
        "description": `Cast your vote to get ${displayName} as a guest on ${podcast.name}. ${voteCount.toLocaleString()} people have voted.`,
        "object": { "@id": `${canonicalUrl}#person` },
        "target": {
          "@type": "EntryPoint",
          "urlTemplate": canonicalUrl,
          "actionPlatform": [
            "http://schema.org/DesktopWebPlatform",
            "http://schema.org/MobileWebPlatform",
          ],
        },
        "result": {
          "@type": "InteractionCounter",
          "interactionType": "https://schema.org/VoteAction",
          "userInteractionCount": voteCount,
        },
      },

      // 4. PodcastSeries - Context about the podcast
      {
        "@type": "PodcastSeries",
        "@id": `${baseUrl}/podcasts/${podcast.slug}#podcast`,
        "name": podcast.name,
        "description": cleanPodcastDescription,
        "image": podcastImageUrl,
        "url": `${baseUrl}/podcasts/${podcast.slug}`,
      },

      // 5. ItemList - Discussion Topics and Questions
      ...(topTopics.length > 0 || topQuestions.length > 0
        ? [
            {
              "@type": "ItemList",
              "@id": `${canonicalUrl}#topics`,
              "name": `Discussion topics for ${displayName} on ${podcast.name}`,
              "description":
                "Community-suggested topics and questions for this podcast appearance",
              "numberOfItems": topTopics.length + topQuestions.length,
              "itemListElement": [
                ...topTopics.map((topic, index) => ({
                  "@type": "ListItem",
                  "position": index + 1,
                  "name": topic.title,
                  "description":
                    topic.description ||
                    `Discussion topic with ${topic.votes_count || 0} community votes`,
                })),
                ...topQuestions.map((question, index) => ({
                  "@type": "ListItem",
                  "position": topTopics.length + index + 1,
                  "name": question.title,
                  "description":
                    question.description ||
                    `Question with ${question.votes_count || 0} community votes`,
                })),
              ],
            },
          ]
        : []),
    ],
  };

  return (
    <Head>
      <script
        key="guest-structured-data"
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: escapeForScriptTag(JSON.stringify(structuredData)) }}
      />
    </Head>
  );
};

export default GuestSEOHead;
