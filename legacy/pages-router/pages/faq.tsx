import SEOHead from "@/components/SEOHead";
import { faqData } from "@/data/faqData";
import { PAGE_SEO, SITE_URL, SEO_FOUNDATION_LASTMOD } from "@/lib/seo";
import { JsonLdScript } from "@/lib/seo/JsonLdScript";
import { formatLastUpdated } from "@/lib/seo/lastUpdated";

// FAQPage is a WebPage/CreativeWork subtype, so datePublished/dateModified are
// valid — they give AI-citation systems a freshness signal for these answers.
const faqSchema = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  "@id": `${SITE_URL}/faq`,
  url: `${SITE_URL}/faq`,
  name: "Frequently asked questions | dLogos",
  datePublished: SEO_FOUNDATION_LASTMOD,
  dateModified: SEO_FOUNDATION_LASTMOD,
  mainEntity: faqData.map((item) => ({
    "@type": "Question",
    name: item.question,
    acceptedAnswer: {
      "@type": "Answer",
      text: item.answer,
    },
  })),
};

const FAQPage = () => {
  return (
    <>
      <SEOHead {...PAGE_SEO.faq} />
      <JsonLdScript graph={faqSchema} />
      <div className="container mx-auto max-w-4xl px-6 py-16 sm:px-8">
        <div className="max-w-3xl">
          <p className="text-sm font-semibold uppercase tracking-[0.2em] text-amber-700 dark:text-amber-300">
            FAQ
          </p>
          <h1 className="mt-4 text-4xl font-semibold tracking-tight sm:text-5xl">
            Frequently asked questions
          </h1>
          <p className="mt-6 text-lg leading-8 text-slate-600 dark:text-slate-300">
            The basics on how dLogos works, how guest voting works, and how audience-driven podcasting turns listener
            demand into a useful signal for hosts.
          </p>
          <p className="mt-6 text-sm text-slate-500 dark:text-slate-400">
            Last updated:{" "}
            <time dateTime={SEO_FOUNDATION_LASTMOD} className="font-medium text-slate-700 dark:text-slate-300">
              {formatLastUpdated(SEO_FOUNDATION_LASTMOD)}
            </time>
          </p>
        </div>

        <div className="mt-12 space-y-3">
          {faqData.map((faq) => (
            <details
              key={faq.id}
              className="rounded-3xl border border-slate-200 bg-white px-6 py-5 shadow-sm transition open:border-amber-400 dark:border-white/10 dark:bg-white/5 dark:open:border-amber-300"
            >
              <summary className="cursor-pointer list-none text-lg font-semibold text-slate-900 dark:text-white">
                {faq.question}
              </summary>
              <p className="mt-4 text-sm leading-7 text-slate-600 dark:text-slate-300">{faq.answer}</p>
            </details>
          ))}
        </div>
      </div>
    </>
  );
};

export default FAQPage;
