import type { NextPage } from "next";
import SEOHead from "@/components/SEOHead";
import { PAGE_SEO, SITE_URL } from "@/lib/seo";
import { JsonLdScript } from "@/lib/seo/JsonLdScript";
import { buildBreadcrumbJsonLd } from "@/lib/seo/jsonld";
import { PodcastersView } from "@/components/podcasters-delphi";
import { STAGES, STEPS } from "@/components/podcasters-delphi/data";

/**
 * /podcasters in the delphi register (d11): the view owns the page, this file
 * is SEO only — the pages/podcasts/index.tsx pattern.
 *
 * No getServerSideProps and no loader: unlike the browse indexes this page
 * reads nothing from the database. Everything dynamic on it (the show search,
 * the claim modal) is client-side and user-initiated.
 *
 * That does NOT make it statically optimized — `_app.tsx` defines
 * getInitialProps (for `initialAuthSignal`), which opts every page in the app
 * out of automatic static optimization, so this one is server-rendered per
 * request like the rest. Worth knowing before adding anything clock- or
 * random-derived here: nothing is baked at build time today, but the page also
 * has no per-request cache header, so treat render output as per-visitor.
 */
const PodcastersPage: NextPage = () => (
  <>
    <SEOHead {...PAGE_SEO.podcasters} />
    <JsonLdScript
      graph={buildBreadcrumbJsonLd({
        crumbs: [{ name: "Home", url: SITE_URL }, { name: "For podcasters" }],
      })}
    />

    {/* Differentiated SSR copy for crawlers. No extra h1: AppShell renders
        children twice and a second h1 trips the AEO audit (the /explore and
        /podcasts rule). */}
    <div className="sr-only">
      <p>
        <strong>For podcasters.</strong> dLogos turns scattered audience demand into guest
        nominations, topic suggestions and questions you can act on before you record.
      </p>
      <section aria-labelledby="how-it-works-ssr">
        <h2 id="how-it-works-ssr">How dLogos works for a podcast</h2>
        <ol>
          {STEPS.map((step) => (
            <li key={step.number}>
              {step.title}: {step.body}
            </li>
          ))}
        </ol>
      </section>
      <section aria-labelledby="stages-ssr">
        <h2 id="stages-ssr">Built for your stage</h2>
        <ul>
          {STAGES.map((stage) => (
            <li key={stage.title}>
              {stage.title} ({stage.caption}): {stage.subtitle}
            </li>
          ))}
        </ul>
      </section>
    </div>

    <PodcastersView />
  </>
);

export default PodcastersPage;
