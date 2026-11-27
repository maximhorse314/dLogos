import type { Metadata } from "next";
import { FAQ_ITEMS } from "@/lib/landing/faqData";
import { PAGE_SEO, SITE_URL, SEO_FOUNDATION_LASTMOD } from "@/lib/seo";
import { pageMetadata } from "@/app/_shared/lib/metadata";
import { JsonLd } from "@/app/_shared/primitives/JsonLd";
import { FaqSection } from "@/app/_shared/sections/faq";
import s from "./faq.module.css";

/**
 * /faq — the landing's FAQ block (the shared `FaqSection`, the same `FAQ_ITEMS`),
 * standalone. Signed-out visitors reach it at `/#faq` from the nav; signed-in ones
 * (whose `/` is not the landing) and the footer link land here. `.root` carries
 * the landing's tokens the block reads, light and dark (`faq.module.css`).
 */

export const metadata: Metadata = pageMetadata(PAGE_SEO.faq);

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
  mainEntity: FAQ_ITEMS.map((item) => ({
    "@type": "Question",
    name: item.question,
    acceptedAnswer: {
      "@type": "Answer",
      text: item.answer.join("\n\n"),
    },
  })),
};

export default function FAQPage() {
  return (
    <>
      <JsonLd graph={faqSchema} />
      <div className={s.root}>
        <FaqSection as="h1" reveal={false} />
      </div>
    </>
  );
}
