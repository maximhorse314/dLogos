import type { Metadata } from "next";
import { PAGE_SEO } from "@/lib/seo";
import { pageMetadata } from "@/app/_shared/lib/metadata";
import { JsonLd } from "@/app/_shared/primitives/JsonLd";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";

/**
 * /learn/how-to-nominate-podcast-guests — App Router copy of the Pages route of
 * the same path (same markup, classes, copy and HowTo JSON-LD). The `(app)`
 * shell's chrome, its nav in the flow, as production. No reads, no client JS.
 * See docs/routes/content-pages.md.
 */

export const metadata: Metadata = pageMetadata(PAGE_SEO.learnNominateGuests);

const steps = [
  "Pick the right show. Look for a podcast where the guest is credible, relevant, and timely for the host's audience.",
  "State the case clearly. Explain why the guest matters now and what conversation the audience would actually want.",
  "Add topics and questions. Strong nominations are easier to act on when the host can already see the episode angle.",
  "Rally support. Share the nomination so the host sees that the idea has real listener demand behind it.",
];

const howToSchema = {
  "@context": "https://schema.org",
  "@type": "HowTo",
  name: PAGE_SEO.learnNominateGuests.title,
  description: PAGE_SEO.learnNominateGuests.description,
  mainEntityOfPage: PAGE_SEO.learnNominateGuests.canonical,
  url: PAGE_SEO.learnNominateGuests.canonical,
  inLanguage: "en-US",
  step: steps.map((step, index) => ({
    "@type": "HowToStep",
    position: index + 1,
    name: `Step ${index + 1}`,
    text: step,
  })),
};

const LINK = "text-amber-700 hover:text-amber-900 dark:text-amber-300 dark:hover:text-amber-200";

export default function HowToNominateGuestsPage() {
  return (
    <>
      <JsonLd graph={howToSchema} />
      <div className="min-h-screen bg-[#fbf6f0] text-slate-900 dark:bg-[#0e0b16] dark:text-white">
        <article className="mx-auto max-w-4xl px-6 py-16 sm:px-8">
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-amber-700 dark:text-amber-300">
            dLogos Learn
          </p>
          <h1 className="mt-4 text-4xl font-semibold tracking-tight sm:text-5xl">
            How to nominate podcast guests that hosts will care about
          </h1>
          <p className="mt-6 text-lg leading-8 text-slate-600 dark:text-slate-300">
            A useful nomination is specific, timely, and easy for a host to imagine as an episode. The goal is not to
            post a name and hope. The goal is to build a case the audience can rally around.
          </p>

          <section className="mt-12 space-y-4">
            {steps.map((step, index) => (
              <div
                key={step}
                className="rounded-3xl border border-slate-200 bg-white p-8 shadow-sm dark:border-white/10 dark:bg-white/5"
              >
                <p className="text-sm font-semibold uppercase tracking-[0.18em] text-slate-500 dark:text-slate-400">
                  Step {index + 1}
                </p>
                <p className="mt-3 text-base leading-7 text-slate-600 dark:text-slate-300">{step}</p>
              </div>
            ))}
          </section>

          <section className="mt-12 rounded-3xl border border-slate-200 bg-white p-8 shadow-sm dark:border-white/10 dark:bg-white/5">
            <h2 className="text-2xl font-semibold">What strong nominations include</h2>
            <ul className="mt-6 space-y-3 text-sm leading-7 text-slate-600 dark:text-slate-300">
              <li>A guest whose expertise matches the host&apos;s audience.</li>
              <li>A clear why-now angle instead of a generic celebrity ask.</li>
              <li>Topic ideas, questions, or friction points that would make the episode worth hearing.</li>
              <li>Visible support from other listeners once the nomination is shared.</li>
            </ul>
          </section>

          <div className="mt-12 flex flex-wrap gap-4 text-sm font-medium">
            <SiteLink href="/podcasts" className={LINK}>
              Nominate on a podcast page
            </SiteLink>
            <SiteLink href="/speakers" className={LINK}>
              Browse speakers
            </SiteLink>
            <SiteLink href="/learn/audience-driven-podcasting" className={LINK}>
              Read the audience-driven podcasting guide
            </SiteLink>
          </div>
        </article>
      </div>
    </>
  );
}
