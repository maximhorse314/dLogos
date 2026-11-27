import Head from "next/head";
import { useBrand } from "@/contexts/BrandContext";
import type { SEOHeadProps } from "@/lib/seo/headProps";

const DEFAULT_DESCRIPTION =
  "Vote for guests and help shape the conversations your favorite podcasts record next.";
const DEFAULT_KEYWORDS =
  "audience-driven podcasting, podcast guest voting, podcast guest nominations, podcast speakers, listener demand, dLogos";

export type { SEOHeadProps };

const SEOHead = ({
  url,
  canonical,
  title,
  image,
  description = DEFAULT_DESCRIPTION,
  keywords = DEFAULT_KEYWORDS,
  ogType = "website",
  twitterCard = "summary_large_image",
  twitterCreator,
  robots = "index,follow",
}: SEOHeadProps) => {
  const brand = useBrand();
  const resolvedTitle = title || `${brand.name} | ${brand.tagline}`;
  const resolvedUrl = url || `${brand.origin}/`;
  const resolvedImage = image || brand.ogImage;
  const resolvedTwitterCreator = twitterCreator || brand.twitter;
  const canonicalUrl = canonical || resolvedUrl;

  return (
    <Head>
      {/* BASE Tags */}
      <title key="title">{resolvedTitle}</title>
      <meta name="description" content={description} key="description" />
      <meta name="keywords" content={keywords} key="keywords" />
      <meta name="robots" content={robots} key="robots" />
      <meta name="viewport" content="width=device-width, initial-scale=1.0" key="viewport" />
      <meta name="title" content={resolvedTitle} key="meta-title" />
      <link rel="canonical" href={canonicalUrl} key="canonical" />

      {/* Twitter Tags */}
      <meta name="twitter:card" content={twitterCard} key="twitter:card" />
      <meta property="twitter:url" content={resolvedUrl} key="twitter:url" />
      <meta name="twitter:creator" content={resolvedTwitterCreator} key="twitter:creator" />
      <meta name="twitter:title" content={resolvedTitle} key="twitter:title" />
      <meta name="twitter:description" content={description} key="twitter:description" />
      <meta name="twitter:image" content={resolvedImage} key="twitter:image" />

      {/* Open Graph Tags */}
      <meta property="og:type" content={ogType} key="og:type" />
      <meta property="og:site_name" content={brand.name} key="og:site_name" />
      <meta property="og:url" content={resolvedUrl} key="og:url" />
      <meta property="og:title" content={resolvedTitle} key="og:title" />
      <meta property="og:description" content={description} key="og:description" />
      <meta property="og:image" content={resolvedImage} key="og:image" />

      {/* PWA */}
      <meta name="application-name" content={brand.name} key="application-name" />
      <meta name="apple-mobile-web-app-capable" content="yes" key="apple-mobile-web-app-capable" />
      <meta name="apple-mobile-web-app-status-bar-style" content="default" key="apple-mobile-web-app-status-bar-style" />
      <meta name="apple-mobile-web-app-title" content={brand.name} key="apple-mobile-web-app-title" />
      <meta name="format-detection" content="telephone=no" key="format-detection" />
      <meta name="mobile-web-app-capable" content="yes" key="mobile-web-app-capable" />
      <meta name="theme-color" content="#000000" key="theme-color" />
      <link rel="manifest" href="/manifest.json" key="manifest" />
      <link rel="apple-touch-icon" href="/favicon.png" key="apple-touch-icon" />
      <link rel="icon" href="/favicon.png" sizes="any" key="favicon" />
      <link
        rel="apple-touch-startup-image"
        href="/splash/apple-splash-2048-2732.jpg"
        sizes="2048x2732"
      />
      <link
        rel="apple-touch-startup-image"
        href="/splash/apple-splash-1668-2224.jpg"
        sizes="1668x2224"
      />
      <link
        rel="apple-touch-startup-image"
        href="/splash/apple-splash-1536-2048.jpg"
        sizes="1536x2048"
      />
      <link
        rel="apple-touch-startup-image"
        href="/splash/apple-splash-1125-2436.jpg"
        sizes="1125x2436"
      />
      <link
        rel="apple-touch-startup-image"
        href="/splash/apple-splash-1242-2208.jpg"
        sizes="1242x2208"
      />
      <link
        rel="apple-touch-startup-image"
        href="/splash/apple-splash-750-1334.jpg"
        sizes="750x1334"
      />
      <link
        rel="apple-touch-startup-image"
        href="/splash/apple-splash-640-1136.jpg"
        sizes="640x1136"
      />
    </Head>
  );
};

export default SEOHead;
