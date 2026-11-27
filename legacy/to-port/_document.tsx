import { Html, Head, Main, NextScript } from "next/document";
import { Analytics } from "@vercel/analytics/next";

const Document = () => {
  return (
    <Html lang="en">
      <Head>
        {/* Global favicon — ensures every page has it regardless of which SEO component is used */}
        <link rel="icon" href="/favicon.png" sizes="any" />

        {/* Add a base metadata description that can be overridden */}
        <meta name="application-name" content="dLogos" />
        <meta name="format-detection" content="telephone=no" />
        <meta name="theme-color" content="#8B5CF6" />

        {/* Facebook domain verification */}
        <meta name="facebook-domain-verification" content="z0h4zc8d9at0wq4r71w7sbs9ta303y" />
        
        {/* Default fallback metadata for crawlers that might timeout before specific page metadata loads */}
        <meta property="og:site_name" content="dLogos" />
        <meta property="og:type" content="website" />
        <meta property="og:locale" content="en_US" />
        <meta name="twitter:site" content="@dLogosxyz" />
        <meta name="twitter:card" content="summary_large_image" />
        
        {/* Force crawlers to wait longer before timing out */}
        <meta name="fragment" content="!" />
        
        {/* Fonts are delivered by next/font (`lib/fonts`), wired up in
            `pages/_app.tsx`. Nothing is hand-linked or hand-preloaded here any
            more: the Google Fonts <link>s were render-blocking and cross-origin
            (Lighthouse charged them 910ms of first paint for 1.6KB of CSS), and
            the three Author preloads pointed at static faces the browser did not
            actually use — the variable face won the @font-face cascade. */}
      </Head>
      <body>
        <Main />
        <NextScript />
        <Analytics />
      </body>
    </Html>
  );
};

export default Document;
