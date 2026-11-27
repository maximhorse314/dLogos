import { GetServerSideProps } from "next";
import SEOHead from "@/components/SEOHead";
import { PAGE_SEO, SITE_URL } from "@/lib/seo";
import { JsonLdScript } from "@/lib/seo/JsonLdScript";
import { buildSpeakerListJsonLd, buildBreadcrumbJsonLd, mergeJsonLdGraphs } from "@/lib/seo/jsonld";
import { SpeakersBrowse } from "@/components/browse-delphi";
import type { SpeakersBrowseData } from "@/components/browse-delphi/types";
import { loadSpeakersBrowseData } from "@/lib/load-speakers-delphi";

interface SpeakersPageProps {
  data: SpeakersBrowseData;
}

/**
 * /speakers in the delphi register (d11): browse component owns the page;
 * this file is SEO + SSR only, the explore.tsx pattern.
 */
export default function SpeakersPage({ data }: SpeakersPageProps) {
  return (
    <>
      <SEOHead {...PAGE_SEO.speakers} />
      {data.speakers.length > 0 && (
        <JsonLdScript
          graph={mergeJsonLdGraphs(
            buildSpeakerListJsonLd({
              siteUrl: SITE_URL,
              pageUrl: `${SITE_URL}/speakers`,
              speakers: data.speakers.slice(0, 20).map((sp) => ({
                x_handle: sp.xHandle,
                display_name: sp.name,
                image_url: sp.image,
                votes_count: sp.votes,
              })),
            }),
            buildBreadcrumbJsonLd({
              crumbs: [{ name: "Home", url: SITE_URL }, { name: "Speakers" }],
            }),
          )}
        />
      )}

      {/* Differentiated SSR copy for crawlers — no extra h1 (AppShell renders
          children twice; a second h1 trips the AEO audit, the /explore rule). */}
      <div className="sr-only">
        <p>
          <strong>The voices fans want to hear.</strong> Speakers on dLogos are
          nominated by fans onto the podcasts they should appear on.
        </p>
        <section aria-labelledby="top-speakers-ssr">
          <h2 id="top-speakers-ssr">Most requested speakers</h2>
          <ol>
            {data.speakers.slice(0, 12).map((sp) => (
              <li key={sp.id}>
                <a href={sp.href}>
                  {sp.name}: {sp.votes} votes
                </a>
              </li>
            ))}
          </ol>
        </section>
      </div>

      <SpeakersBrowse data={data} />
    </>
  );
}

export const getServerSideProps: GetServerSideProps<SpeakersPageProps> = async ({ res }) => {
  res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=600");
  const data = await loadSpeakersBrowseData();
  return { props: { data } };
};
