import { GetServerSideProps } from "next";
import SEOHead from "@/components/SEOHead";
import { PAGE_SEO, SITE_URL } from "@/lib/seo";
import { JsonLdScript } from "@/lib/seo/JsonLdScript";
import {
  buildWebSiteJsonLd,
  buildPodcastListJsonLd,
  mergeJsonLdGraphs,
} from "@/lib/seo/jsonld";
import { ExploreDelphi } from "@/components/explore-delphi";
import type { ExploreDelphiData } from "@/components/explore-delphi/types";
import { loadExploreDelphiData } from "@/lib/load-explore-delphi";

interface ExplorePageProps {
  data: ExploreDelphiData;
}

const EMPTY_GRAPH = { "@context": "https://schema.org" as const, "@graph": [] };

export default function Explore({ data }: ExplorePageProps) {
  return (
    <>
      <SEOHead {...PAGE_SEO.explore} />
      <JsonLdScript
        graph={mergeJsonLdGraphs(
          buildWebSiteJsonLd({ siteUrl: SITE_URL }),
          data.podcasts.length > 0
            ? buildPodcastListJsonLd({
                siteUrl: SITE_URL,
                pageUrl: `${SITE_URL}/explore`,
                podcasts: data.podcasts,
                pageName: "Explore podcast nominations on dLogos",
                pageDescription:
                  "Discover rising nominations and the fastest-climbing guests fans want podcasts to cover.",
              })
            : EMPTY_GRAPH,
        )}
      />

      {/* Differentiated SSR copy so home (`/`) and explore (`/explore`)
          aren't duplicate pages in Google's eyes — kept from the previous
          explore page. Deliberately no extra <h1>: AppShell renders children
          twice, so another h1 trips the AEO audit's h1Count assertion. */}
      <div className="sr-only">
        <p>
          <strong>Explore the conversations fans want next.</strong>{" "}
          Discover rising nominations and the fastest-climbing guests fans want
          podcasts to cover next.
        </p>
        <section aria-labelledby="rising-nominations-ssr">
          <h2 id="rising-nominations-ssr">Rising nominations</h2>
          <ol>
            {data.rising.slice(0, 12).map((n) => (
              <li key={n.id}>
                <a href={n.href}>
                  {n.guest} on {n.podcast}: {n.votes} votes this month
                </a>
              </li>
            ))}
          </ol>
        </section>
      </div>

      <ExploreDelphi data={data} />
    </>
  );
}

export const getServerSideProps: GetServerSideProps<ExplorePageProps> = async ({ res }) => {
  res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=600");
  const data = await loadExploreDelphiData();
  return { props: { data } };
};
