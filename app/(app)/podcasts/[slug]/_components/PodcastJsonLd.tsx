import { SITE_URL } from "@/lib/seo";
import { buildPodcastSeriesWithNomineesJsonLd } from "@/lib/seo/jsonld";
import { NOMINATIONS_PAGE_SIZE } from "../_lib/loaders/bundles";
import type { SectionProps } from "../_lib/sectionTypes";

/**
 * The Pages route's structured data (`PodcastSeries` + breadcrumb + the top
 * nominees `ItemList`), from the guest leaderboard's own cached read — its first
 * page of rows, as the Pages route's top nominees are the bundle's first page.
 * Entity/content tier, no visual output; a failed read (an empty board) still emits the series without the list
 * (the builder drops an empty `ItemList`).
 */
export async function PodcastJsonLd({ model }: SectionProps) {
  const { podcast } = model;
  const { rows } = await model.data.nominations();
  const topNominees = rows
    .slice(0, NOMINATIONS_PAGE_SIZE)
    .filter((row) => row.slug)
    .map((row) => {
      const n = row.nominee;
      const handle = row.x_handle ? row.x_handle.replace(/^@/, "").toLowerCase() : null;
      return {
        slug: row.slug,
        x_handle: handle,
        display_name: n?.first_name && n?.last_name ? `${n.first_name} ${n.last_name}` : n?.first_name || handle || "Guest",
        image_url: n?.image_url ?? null,
        bio: n?.bio ?? null,
        votes_count: row.votes_count ?? 0,
      };
    });
  const graph = buildPodcastSeriesWithNomineesJsonLd({
    siteUrl: SITE_URL,
    podcast: {
      slug: podcast.slug,
      name: podcast.name,
      description: podcast.description,
      image_url: podcast.image_url,
      updated_at: podcast.updated_at,
    },
    topNominees,
  });
  // `JsonLdScript`'s escaping (that component renders through `next/head`, Pages-only).
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(graph).replace(/</g, "\\u003c") }} />;
}
