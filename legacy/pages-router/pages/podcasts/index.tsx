import { GetServerSideProps } from "next";
import SEOHead from "@/components/SEOHead";
import { PAGE_SEO, SITE_URL } from "@/lib/seo";
import { JsonLdScript } from "@/lib/seo/JsonLdScript";
import { buildPodcastListJsonLd, buildBreadcrumbJsonLd, mergeJsonLdGraphs } from "@/lib/seo/jsonld";
import { PodcastsBrowse } from "@/components/browse-delphi";
import type { PodcastsBrowseData } from "@/components/browse-delphi/types";
import { loadPodcastsBrowseData } from "@/lib/load-podcasts-delphi";

interface PodcastsPageProps {
  data: PodcastsBrowseData;
}

const EMPTY_GRAPH = { "@context": "https://schema.org" as const, "@graph": [] };

/**
 * /podcasts in the delphi register (d11): browse component owns the page;
 * this file is SEO + SSR only, the explore.tsx pattern.
 */
export default function PodcastsPage({ data }: PodcastsPageProps) {
  return (
    <>
      <SEOHead {...PAGE_SEO.podcasts} />
      <JsonLdScript
        graph={mergeJsonLdGraphs(
          data.podcasts.length > 0
            ? buildPodcastListJsonLd({
                siteUrl: SITE_URL,
                pageUrl: `${SITE_URL}/podcasts`,
                podcasts: data.podcasts.map((p) => ({
                  slug: p.slug,
                  name: p.name,
                  image_url: p.image,
                  votes_count: p.votes,
                  nominations_count: p.nominations,
                })),
              })
            : EMPTY_GRAPH,
          buildBreadcrumbJsonLd({
            crumbs: [{ name: "Home", url: SITE_URL }, { name: "Podcasts" }],
          }),
        )}
      />

      {/* Differentiated SSR copy for crawlers — no extra h1 (AppShell renders
          children twice; a second h1 trips the AEO audit, the /explore rule). */}
      <div className="sr-only">
        <p>
          <strong>Browse the shows fans are shaping.</strong> Every podcast page
          on dLogos takes guest nominations and votes from fans.
        </p>
        <section aria-labelledby="top-shows-ssr">
          <h2 id="top-shows-ssr">Most active shows</h2>
          <ol>
            {data.podcasts.slice(0, 12).map((p) => (
              <li key={p.id}>
                <a href={p.href}>
                  {p.name}: {p.nominations} nominations, {p.votes} votes
                </a>
              </li>
            ))}
          </ol>
        </section>
      </div>

      <PodcastsBrowse data={data} />
    </>
  );
}

export const getServerSideProps: GetServerSideProps<PodcastsPageProps> = async ({ res }) => {
  res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=600");
  const data = await loadPodcastsBrowseData();
  return { props: { data } };
};
