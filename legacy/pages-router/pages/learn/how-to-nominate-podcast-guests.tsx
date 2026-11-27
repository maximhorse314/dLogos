import Head from "next/head";
import Link from "next/link";
import SEOHead from "@/components/SEOHead";
import { PAGE_SEO } from "@/lib/seo";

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

export default function HowToNominateGuestsPage() {
  return (
    <>
      <SEOHead {...PAGE_SEO.learnNominateGuests} />
      <Head>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(howToSchema) }}
        />
      </Head>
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
            <Link href="/podcasts" className="text-amber-700 hover:text-amber-900 dark:text-amber-300 dark:hover:text-amber-200">
              Nominate on a podcast page
            </Link>
            <Link href="/speakers" className="text-amber-700 hover:text-amber-900 dark:text-amber-300 dark:hover:text-amber-200">
              Browse speakers
            </Link>
            <Link href="/learn/audience-driven-podcasting" className="text-amber-700 hover:text-amber-900 dark:text-amber-300 dark:hover:text-amber-200">
              Read the audience-driven podcasting guide
            </Link>
          </div>
        </article>
      </div>
    </>
  );
}
