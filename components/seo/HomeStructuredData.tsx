import Head from "next/head";
import { SITE_URL } from "@/lib/seo";
import { DISCORD_INVITE_URL } from "@/constants/community";

export function HomeStructuredData() {
  const structuredData = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${SITE_URL}#organization`,
        name: "dLogos",
        url: SITE_URL,
        logo: `${SITE_URL}/logo_meta.jpg`,
        description:
          "dLogos is the audience-driven podcasting platform where fans signal demand for guests, topics, and conversations before episodes are recorded.",
        sameAs: ["https://x.com/dlogosxyz", DISCORD_INVITE_URL],
        contactPoint: [
          {
            "@type": "ContactPoint",
            contactType: "customer support",
            email: "team@dlogos.xyz",
          },
        ],
      },
      {
        "@type": "WebSite",
        "@id": `${SITE_URL}#website`,
        url: SITE_URL,
        name: "dLogos",
        description:
          "Vote for podcast guests, surface listener demand, and shape future conversations on dLogos.",
        publisher: {
          "@id": `${SITE_URL}#organization`,
        },
        inLanguage: "en-US",
      },
    ],
  };

  return (
    <Head>
      <script
        key="home-structured-data"
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
      />
    </Head>
  );
}

export default HomeStructuredData;
