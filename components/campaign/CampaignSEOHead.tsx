import Head from "next/head";
import { CampaignWithCounts } from "@/interfaces/campaign";

interface CampaignSEOHeadProps {
  campaign: CampaignWithCounts;
}

// Truncate text to max length, ending at word boundary
function truncateDescription(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text;
  const truncated = text.slice(0, maxLength);
  const lastSpace = truncated.lastIndexOf(" ");
  return (lastSpace > 0 ? truncated.slice(0, lastSpace) : truncated) + "...";
}

export function CampaignSEOHead({ campaign }: CampaignSEOHeadProps) {
  const canonicalUrl = `https://dlogos.xyz/campaigns/${campaign.slug}`;
  const signatureCount = campaign.signature_count || 0;

  // Optimize description: truncate + add signature count for social proof
  const rawDescription = campaign.hook || "Join the movement for change.";
  const baseDesc = truncateDescription(rawDescription, 120);
  const optimizedDescription =
    signatureCount > 0
      ? `${baseDesc} ${signatureCount.toLocaleString()}+ supporters.`
      : baseDesc;

  // Generate keywords from topics + defaults
  const topicKeywords = campaign.topics || [];
  const keywords = [
    ...topicKeywords,
    "petition",
    "campaign",
    "advocacy",
    "dLogos",
  ].join(", ");

  // Image URL with fallback
  const imageUrl =
    campaign.hero_image_url || "https://dlogos.xyz/og-image.png";

  // JSON-LD structured data
  const structuredData = {
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: campaign.title,
    description: optimizedDescription,
    url: canonicalUrl,
    image: imageUrl,
    datePublished: campaign.created_at,
    dateModified: campaign.updated_at,
    publisher: {
      "@type": "Organization",
      name: "dLogos",
      url: "https://dlogos.xyz",
      logo: {
        "@type": "ImageObject",
        url: "https://dlogos.xyz/logo.png",
      },
    },
    mainEntity: {
      "@type": "Petition",
      name: campaign.title,
      description: campaign.description || campaign.hook,
      url: canonicalUrl,
      creator: {
        "@type": "Organization",
        name: "dLogos",
      },
      interactionStatistic: {
        "@type": "InteractionCounter",
        interactionType: "https://schema.org/EndorseAction",
        userInteractionCount: signatureCount,
      },
    },
    breadcrumb: {
      "@type": "BreadcrumbList",
      itemListElement: [
        {
          "@type": "ListItem",
          position: 1,
          name: "Home",
          item: "https://dlogos.xyz",
        },
        {
          "@type": "ListItem",
          position: 2,
          name: "Campaigns",
          item: "https://dlogos.xyz/campaigns",
        },
        {
          "@type": "ListItem",
          position: 3,
          name: campaign.title,
        },
      ],
    },
  };

  return (
    <Head>
      {/* Basic Meta */}
      <title>{campaign.title} | dLogos</title>
      <meta name="description" content={optimizedDescription} />
      <meta name="keywords" content={keywords} />
      <link rel="canonical" href={canonicalUrl} />
      <meta name="robots" content="index, follow" />

      {/* Open Graph */}
      <meta property="og:type" content="website" />
      <meta property="og:url" content={canonicalUrl} />
      <meta property="og:title" content={campaign.title} />
      <meta property="og:description" content={optimizedDescription} />
      <meta property="og:image" content={imageUrl} />
      <meta property="og:image:width" content="1200" />
      <meta property="og:image:height" content="630" />
      <meta property="og:image:alt" content={campaign.title} />
      <meta property="og:site_name" content="dLogos" />
      <meta property="og:locale" content="en_US" />

      {/* Twitter Card */}
      <meta name="twitter:card" content="summary_large_image" />
      <meta name="twitter:site" content="@dlogosxyz" />
      <meta name="twitter:title" content={campaign.title} />
      <meta name="twitter:description" content={optimizedDescription} />
      <meta name="twitter:image" content={imageUrl} />
      <meta name="twitter:image:alt" content={campaign.title} />

      {/* Article Dates */}
      <meta property="article:published_time" content={campaign.created_at} />
      {campaign.updated_at && (
        <meta property="article:modified_time" content={campaign.updated_at} />
      )}

      {/* Theme */}
      <meta name="theme-color" content="#826bff" />

      {/* Structured Data */}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
      />
    </Head>
  );
}
