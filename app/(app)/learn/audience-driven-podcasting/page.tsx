import type { Metadata } from "next";
import { PAGE_SEO } from "@/lib/seo";
import { pageMetadata } from "@/app/_shared/lib/metadata";
import { JsonLd } from "@/app/_shared/primitives/JsonLd";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";

/**
 * /learn/audience-driven-podcasting — App Router copy of the Pages route of the
 * same path (same markup, classes, copy and Article JSON-LD). The `(app)` shell's
 * chrome, its nav in the flow (production's: the path is not in
 * `AppLayout`'s fixed-nav list). No reads, no client JS.
 * See docs/routes/content-pages.md.
 */

export const metadata: Metadata = pageMetadata(PAGE_SEO.learnAudienceDrivenPodcasting);

const principles = [
  "Listeners reveal guest demand before a host has to guess what will resonate.",
  "Demand is visible, cumulative, and portable instead of buried in fragmented comments and DMs.",
  "Hosts can book with proof: votes, topics, questions, and share momentum from the audience.",
];

const articleSchema = {
  "@context": "https://schema.org",
  "@type": "Article",
  headline: PAGE_SEO.learnAudienceDrivenPodcasting.title,
  description: PAGE_SEO.learnAudienceDrivenPodcasting.description,
  mainEntityOfPage: PAGE_SEO.learnAudienceDrivenPodcasting.canonical,
  url: PAGE_SEO.learnAudienceDrivenPodcasting.canonical,
  inLanguage: "en-US",
  author: {
    "@type": "Organization",
    name: "dLogos",
  },
  publisher: {
    "@type": "Organization",
    name: "dLogos",
    logo: {
      "@type": "ImageObject",
      url: PAGE_SEO.learnAudienceDrivenPodcasting.image,
    },
  },
  about: principles,
};

const LINK = "text-amber-700 hover:text-amber-900 dark:text-amber-300 dark:hover:text-amber-200";

export default function AudienceDrivenPodcastingPage() {
  return (
    <>
      <JsonLd graph={articleSchema} />
      <div className="min-h-screen bg-[#fbf6f0] text-slate-900 dark:bg-[#0e0b16] dark:text-white">
        <article className="mx-auto max-w-4xl px-6 py-16 sm:px-8">
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-amber-700 dark:text-amber-300">
            dLogos Learn
          </p>
          <h1 className="mt-4 text-4xl font-semibold tracking-tight sm:text-5xl">
            What audience-driven podcasting actually means
          </h1>
          <p className="mt-6 text-lg leading-8 text-slate-600 dark:text-slate-300">
            Audience-driven podcasting means listener demand shows up before the guest is booked and before the
            episode is recorded. Instead of relying on scattered replies, hosts get a ranked, public signal about who
            their audience wants to hear and what they want covered.
          </p>

          <section className="mt-12 rounded-3xl border border-slate-200 bg-white p-8 shadow-sm dark:border-white/10 dark:bg-white/5">
            <h2 className="text-2xl font-semibold">Bottom line</h2>
            <p className="mt-4 text-base leading-7 text-slate-600 dark:text-slate-300">
              The value is not just discovering a guest idea. The value is turning diffuse listener intent into a
              coordinated booking signal that helps hosts, speakers, and fans align around the same next episode.
            </p>
          </section>

          <section className="mt-12">
            <h2 className="text-2xl font-semibold">Why it matters</h2>
            <ul className="mt-6 space-y-4 text-base leading-7 text-slate-600 dark:text-slate-300">
              {principles.map((principle) => (
                <li key={principle} className="flex gap-3">
                  <span className="mt-2 h-2 w-2 rounded-full bg-amber-500" />
                  <span>{principle}</span>
                </li>
              ))}
            </ul>
          </section>

          <section className="mt-12 grid gap-6 md:grid-cols-2">
            <div className="rounded-3xl border border-slate-200 bg-white p-8 shadow-sm dark:border-white/10 dark:bg-white/5">
              <h2 className="text-2xl font-semibold">For podcast hosts</h2>
              <p className="mt-4 text-sm leading-7 text-slate-600 dark:text-slate-300">
                Demand data makes it easier to prioritize outreach, validate guest ideas, and show talent that an
                audience already wants the conversation.
              </p>
            </div>
            <div className="rounded-3xl border border-slate-200 bg-white p-8 shadow-sm dark:border-white/10 dark:bg-white/5">
              <h2 className="text-2xl font-semibold">For speakers and fans</h2>
              <p className="mt-4 text-sm leading-7 text-slate-600 dark:text-slate-300">
                A nomination stops being a lone suggestion and becomes a public signal backed by votes, topic ideas,
                and community momentum.
              </p>
            </div>
          </section>

          <div className="mt-12 flex flex-wrap gap-4 text-sm font-medium">
            <SiteLink href="/podcasts" className={LINK}>
              Explore podcasts
            </SiteLink>
            <SiteLink href="/speakers" className={LINK}>
              Explore speakers
            </SiteLink>
            <SiteLink href="/learn/how-to-nominate-podcast-guests" className={LINK}>
              Learn how to nominate guests
            </SiteLink>
          </div>
        </article>
      </div>
    </>
  );
}
