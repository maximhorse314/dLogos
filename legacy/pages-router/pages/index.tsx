import { GetStaticProps } from "next";
import { LandingPage } from "@/prototypes/delphi-landing/components";
import { FanHomeView } from "@/prototypes/fan-home/components";
import { useChromeAuthSignal } from "@/hooks/useChromeAuthSignal";
import SEOHead from "@/components/SEOHead";
import { PAGE_SEO, SITE_URL } from "@/lib/seo";
import { JsonLdScript } from "@/lib/seo/JsonLdScript";
import {
  buildWebSiteJsonLd,
  buildPodcastListJsonLd,
  buildSpeakerListJsonLd,
  mergeJsonLdGraphs,
} from "@/lib/seo/jsonld";
import { profileUrl } from "@/lib/seo/profileUrl";
import { loadHomeData, type HomeData } from "@/lib/load-home";

interface HomePageProps {
  initialHomeData: HomeData;
  /** Cookie-derived, injected app-wide by MyApp.getInitialProps. */
  initialAuthSignal?: boolean;
}

const EMPTY_GRAPH = { "@context": "https://schema.org" as const, "@graph": [] };

/**
 * "/" forks on auth: a signed-in fan gets their dashboard, everyone else gets
 * the delphi landing page.
 *
 * The fork runs on the SAME self-correcting signal AppShell and AppLayout use
 * for the chrome — `initialAuthSignal` (cookie-derived, injected app-wide by
 * MyApp.getInitialProps) for the server render and the first client render, so
 * the two agree and hydration is clean, then live `useAuthState` after mount.
 * Reading `userSignedIn` during render instead would mismatch on this
 * statically-generated, CDN-cached page for every signed-in visitor.
 *
 * SEO is unaffected: crawlers are never signed in, so they get the landing,
 * its JSON-LD and the sr-only crawler lists exactly as before. loadHomeData
 * still runs for both variants, which is what keeps the ISR payload one shape.
 */
export default function Home({ initialHomeData, initialAuthSignal = false }: HomePageProps) {
  // Held while a nominate flow is open (see useChromeAuthSignal): signing in
  // from the landing's own flow must not swap the landing for the dashboard
  // underneath it and take the flow with it.
  const signedIn = useChromeAuthSignal(initialAuthSignal);

  const { trendingPodcasts, trendingSpeakers } = initialHomeData;

  if (signedIn) {
    return (
      <>
        {/* SEOHead, not a raw <Head>: AppLayout renders a default SEOHead whose
            robots meta carries key="robots", and next/head dedupes on that key —
            an unkeyed tag here silently loses and the page still says
            index,follow. Belt-and-braces anyway, since a crawler is never signed
            in and therefore always gets the landing branch below. */}
        <SEOHead
          {...PAGE_SEO.home}
          title="Your dashboard | dLogos"
          robots="noindex, nofollow"
        />
        <FanHomeView />
      </>
    );
  }

  return (
    <>
      <SEOHead {...PAGE_SEO.home} />
      <JsonLdScript
        graph={mergeJsonLdGraphs(
          buildWebSiteJsonLd({ siteUrl: SITE_URL }),
          trendingPodcasts.length > 0
            ? buildPodcastListJsonLd({
                siteUrl: SITE_URL,
                pageUrl: SITE_URL,
                podcasts: trendingPodcasts,
                pageName: "Trending podcasts on dLogos",
                pageDescription:
                  "Podcasts where listener demand is shaping the next conversation.",
              })
            : EMPTY_GRAPH,
          trendingSpeakers.length > 0
            ? buildSpeakerListJsonLd({
                siteUrl: SITE_URL,
                pageUrl: `${SITE_URL}/speakers`,
                speakers: trendingSpeakers,
              })
            : EMPTY_GRAPH,
        )}
      />

      <LandingPage data={initialHomeData.delphiLanding} />

      {/* SSR sections so crawlers (and the AEO audit) can see deep links and
          ranked lists without executing JavaScript. The visual carousels
          above remain for human users; these <ol>s give bots a stable,
          machine-readable equivalent. Visually hidden via sr-only. */}
      <div className="sr-only">
        <section aria-labelledby="trending-podcasts-ssr">
          <h2 id="trending-podcasts-ssr">Trending podcasts this week</h2>
          <ol>
            {trendingPodcasts.slice(0, 5).map((p, i) => (
              <li key={p.id}>
                <a href={`/podcasts/${p.slug}`}>
                  {i + 1}. {p.name} — {p.votes_count ?? 0} votes
                </a>
              </li>
            ))}
          </ol>
        </section>
        <section aria-labelledby="trending-speakers-ssr">
          <h2 id="trending-speakers-ssr">Trending speakers this week</h2>
          <ol>
            {trendingSpeakers.slice(0, 5).map((s, i) => (
              <li key={s.x_handle}>
                <a href={profileUrl(s.x_handle)}>
                  {i + 1}. {s.display_name} — {s.votes_count} votes
                </a>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </>
  );
}

// SSG + ISR: "/" is the same delphi landing page for every visitor (no
// per-request personalization — loadHomeData takes no req/res/cookies), so
// it's served as prebuilt HTML and revalidated in the background rather than
// re-rendered on every request. 300s matches the previous CDN
// s-maxage=300 freshness contract.
export const getStaticProps: GetStaticProps<HomePageProps> = async () => {
  const data = await loadHomeData();
  return { props: { initialHomeData: data }, revalidate: 300 };
};
