import React, { useState } from "react";
import Head from "next/head";
import type { GetStaticProps } from "next";
import type { ReactElement } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { LandingPage } from "@/prototypes/delphi-landing/components";

/**
 * dLogos landing prototype in delphi.ai's design language: warm paper,
 * editorial serif, arch portrait cards, one vivid accent. Orange swapped for
 * dLogos violet. Every face, show, vote count, topic, question, comment and
 * episode on the page is real production data (see components/data.ts).
 *
 * Renders BARE via getLayout (same mechanism as pages/og.tsx): no app shell,
 * no providers by default. The hero (HeroVote) mounts the nominate flow's own
 * vote step, which reads and writes through TanStack Query — the same reason
 * pages/nominate.tsx carries its own QueryClientProvider below — so this page
 * now brings one too, rather than relying on _app.tsx's (this route is bare
 * and never reaches it). The page is otherwise a self-contained marketing
 * surface with its own design system in landing.module.css.
 */

/**
 * The `.preview` extension does NOT keep this page out of a production build,
 * it only renames the route (g53). Same guard as /prototypes/match: 404 in
 * production builds via the constant that also gates the sidebar links.
 */
export const getStaticProps: GetStaticProps = async () => {
  if (process.env.NEXT_PUBLIC_PREVIEW_ROUTES !== "true") return { notFound: true };
  return { props: {} };
};

export default function DelphiLandingPrototypePage() {
  const [queryClient] = useState(() => new QueryClient());

  return (
    <QueryClientProvider client={queryClient}>
      <Head>
        <title>dLogos · Make important conversations happen.</title>
        <meta name="robots" content="noindex,nofollow" />
        <meta
          name="viewport"
          content="minimum-scale=1, initial-scale=1, width=device-width, viewport-fit=cover"
        />
        <meta name="theme-color" content="#fbf6f0" />
        {/* Next warns about stylesheets in next/head (no dedupe across client
            navs). Accepted for this self-contained prototype page: _document
            is shared app surface, and this page is its only consumer. */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Newsreader:opsz,wght@6..72,200..600&family=Inter:wght@400..600&display=swap"
          rel="stylesheet"
        />
      </Head>
      <LandingPage />
    </QueryClientProvider>
  );
}

DelphiLandingPrototypePage.getLayout = (page: ReactElement) => page;
