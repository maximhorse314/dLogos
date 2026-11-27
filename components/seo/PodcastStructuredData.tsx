import Head from "next/head";
import { generateDisplayName } from "@/utils/utils";
import { getSpeakerProfileUrl } from "@/utils/url-helpers";
import type { Podcast, PodcastNomination } from "@/interfaces/podcast";
import { SITE_URL } from "@/lib/seo";

interface PodcastStructuredDataProps {
  podcast: Podcast;
  canonicalUrl: string;
  topNominations: PodcastNomination[];
}

export function PodcastStructuredData({
  podcast,
  canonicalUrl,
  topNominations,
}: PodcastStructuredDataProps) {
  const cleanDescription =
    podcast.description?.replace(/<[^>]*>/g, "").trim() ||
    `Vote for the next great guest on ${podcast.name}.`;

  const topNomineeList = topNominations
    .filter((nomination) => nomination.x_handle || nomination.nominee?.username)
    .slice(0, 5)
    .map((nomination, index) => {
      const name =
        generateDisplayName(nomination.nominee) ||
        nomination.x_handle?.replace("@", "") ||
        "Guest";

      return {
        "@type": "ListItem",
        position: index + 1,
        item: {
          "@type": "Person",
          name,
          url: getSpeakerProfileUrl(
            nomination.nominee || { x_handle: nomination.x_handle },
            SITE_URL
          ) || undefined,
          image: nomination.nominee?.image_url || nomination.image_url || undefined,
          interactionStatistic:
            nomination.votes_count !== undefined
              ? {
                  "@type": "InteractionCounter",
                  interactionType: "https://schema.org/VoteAction",
                  userInteractionCount: nomination.votes_count,
                }
              : undefined,
        },
      };
    });

  const structuredData = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "PodcastSeries",
        "@id": `${canonicalUrl}#podcast`,
        url: canonicalUrl,
        name: podcast.name,
        description: cleanDescription,
        image: podcast.seo_image_url || podcast.image_url || `${SITE_URL}/logo_meta.jpg`,
        inLanguage: podcast.language || "en-US",
        ...(podcast.updated_at ? { dateModified: podcast.updated_at } : {}),
        ...(podcast.website_url ? { sameAs: [podcast.website_url] } : {}),
      },
      {
        "@type": "ItemList",
        "@id": `${canonicalUrl}#top-nominees`,
        name: `Top nominated guests for ${podcast.name}`,
        description: `The leading guests that listeners want to hear on ${podcast.name}.`,
        numberOfItems: topNomineeList.length,
        itemListOrder: "https://schema.org/ItemListOrderDescending",
        itemListElement: topNomineeList,
      },
    ],
  };

  return (
    <Head>
      <script
        key={`podcast-structured-data-${podcast.id}`}
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
      />
    </Head>
  );
}

export default PodcastStructuredData;
