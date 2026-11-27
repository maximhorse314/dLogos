import Link from "next/link";
import SEOHead from "@/components/SEOHead";
import { PAGE_SEO, SITE_URL, SEO_FOUNDATION_LASTMOD } from "@/lib/seo";
import { JsonLdScript } from "@/lib/seo/JsonLdScript";
import { formatLastUpdated } from "@/lib/seo/lastUpdated";

const founders = [
  {
    name: "Ankit Bhatia",
    role: "Co-founder & CEO",
    bio: "Ankit leads product, engineering, design, operations, and fundraising at dLogos. Before dLogos, he was a Product Director at OKX, built venture-backed startups, raised more than $14M, and scaled products used by millions of people.",
    linkedin: "https://www.linkedin.com/in/ankitxbhatia/",
  },
  {
    name: "Brian Lowenstein",
    role: "Co-founder & COO",
    bio: "Brian leads go-to-market, podcaster relationships, partnerships, and brand positioning. He focuses on helping dLogos translate audience demand into better guest booking and better episodes.",
    linkedin: "https://www.linkedin.com/in/belowey/",
  },
];

const trustSignals = [
  "Delaware C-corp operating as dLogos, Inc.",
  "Direct team contact at team@dlogos.xyz",
  "Public podcast, speaker, and FAQ surfaces with canonical URLs",
  "Audience demand signals built from real votes, nominations, topics, and questions",
];

const certificatePath =
  "/dLogosInc%20-%20Approved%20Certificate%20of%20Incorporation%20(Articles%20of%20Incorporation)%20(1).pdf";

// AboutPage carries the "last updated" signal so AI-citation systems can
// establish when the credential claims below (team, incorporation, trust
// signals) were last reviewed. dateModified mirrors the sitemap lastmod;
// founders are exposed as Organization founders with LinkedIn sameAs.
const aboutSchema = {
  "@context": "https://schema.org",
  "@type": "AboutPage",
  "@id": `${SITE_URL}/about`,
  url: `${SITE_URL}/about`,
  name: PAGE_SEO.about.title,
  description: PAGE_SEO.about.description,
  datePublished: SEO_FOUNDATION_LASTMOD,
  dateModified: SEO_FOUNDATION_LASTMOD,
  isPartOf: { "@type": "WebSite", "@id": `${SITE_URL}/#website`, url: SITE_URL, name: "dLogos" },
  about: {
    "@type": "Organization",
    name: "dLogos, Inc.",
    url: SITE_URL,
    logo: `${SITE_URL}/logo_meta.jpg`,
    founder: founders.map((f) => ({
      "@type": "Person",
      name: f.name,
      jobTitle: f.role,
      sameAs: [f.linkedin],
    })),
  },
};

export default function AboutPage() {
  return (
    <>
      <SEOHead {...PAGE_SEO.about} />
      <JsonLdScript graph={aboutSchema} />
      <div className="min-h-screen bg-[#fbf6f0] text-slate-900 dark:bg-[#0e0b16] dark:text-white">
        <div className="mx-auto max-w-5xl px-6 py-16 sm:px-8">
          <div className="max-w-3xl">
            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-amber-700 dark:text-amber-300">
              About dLogos
            </p>
            <h1 className="mt-4 text-4xl font-semibold tracking-tight sm:text-5xl">
              Building the operating system for audience-driven podcasting
            </h1>
            <p className="mt-6 text-lg leading-8 text-slate-600 dark:text-slate-300">
              dLogos helps listeners, speakers, and podcast hosts coordinate before the episode is recorded.
              Fans nominate guests, vote on demand, and shape what should be discussed next.
            </p>
            <p className="mt-6 text-sm text-slate-500 dark:text-slate-400">
              Last updated:{" "}
              <time dateTime={SEO_FOUNDATION_LASTMOD} className="font-medium text-slate-700 dark:text-slate-300">
                {formatLastUpdated(SEO_FOUNDATION_LASTMOD)}
              </time>
            </p>
          </div>

          <div className="mt-14 grid gap-6 md:grid-cols-2">
            {founders.map((founder) => (
              <section
                key={founder.name}
                className="rounded-3xl border border-slate-200 bg-white p-8 shadow-sm dark:border-white/10 dark:bg-white/5"
              >
                <p className="text-sm font-semibold uppercase tracking-[0.18em] text-slate-500 dark:text-slate-400">
                  {founder.role}
                </p>
                <h2 className="mt-3 text-2xl font-semibold">{founder.name}</h2>
                <p className="mt-4 text-sm leading-7 text-slate-600 dark:text-slate-300">
                  {founder.bio}
                </p>
                <a
                  href={founder.linkedin}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-amber-700 transition hover:text-amber-900 dark:text-amber-300 dark:hover:text-amber-200"
                >
                  <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden="true">
                    <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 01-2.063-2.065 2.064 2.064 0 112.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
                  </svg>
                  LinkedIn
                </a>
              </section>
            ))}
          </div>

          <section className="mt-14 rounded-3xl border border-slate-200 bg-white p-8 shadow-sm dark:border-white/10 dark:bg-white/5">
            <h2 className="text-2xl font-semibold">Trust signals</h2>
            <ul className="mt-6 space-y-3 text-sm leading-7 text-slate-600 dark:text-slate-300">
              {trustSignals.map((signal) => (
                <li key={signal} className="flex gap-3">
                  <span className="mt-2 h-2 w-2 rounded-full bg-amber-500" />
                  <span>{signal}</span>
                </li>
              ))}
            </ul>
            <div className="mt-8 flex flex-wrap gap-4 text-sm">
              <a
                href={certificatePath}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center rounded-full bg-slate-900 px-5 py-2.5 font-medium text-white transition hover:bg-slate-700 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200"
              >
                View incorporation certificate
              </a>
              <Link
                href="/faq"
                className="inline-flex items-center rounded-full border border-slate-300 px-5 py-2.5 font-medium text-slate-700 transition hover:border-slate-900 hover:text-slate-900 dark:border-white/20 dark:text-slate-200 dark:hover:border-white dark:hover:text-white"
              >
                Read the FAQ
              </Link>
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
