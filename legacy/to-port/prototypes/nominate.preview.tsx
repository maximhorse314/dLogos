import React, { useState } from "react";
import Head from "next/head";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { GetStaticProps } from "next";
import type { ReactElement } from "react";
import { NominateFlow } from "@/prototypes/nominate/components";

/**
 * The create-nomination flow, rebuilt in the landing prototype's design
 * language: warm paper, Author carried thin, violet accent, gold for votes.
 *
 * Production asks for the same two things in a modal, as two small dashed
 * placeholders above a search field (components/engage/PreviewHero.tsx). Here
 * the pairing gets the whole viewport, both sides drift before you touch
 * anything, and the moment the two marks meet is the payoff rather than a
 * state change. Every face, show and count is real production data, imported
 * from the landing prototype rather than restated.
 *
 * Renders BARE via getLayout (same mechanism as pages/og.tsx): no app shell,
 * no sidebar. The surface owns its own design system in nominate.module.css.
 *
 * Bare also means NO PROVIDERS: _app returns a getLayout page before mounting
 * them (_app.tsx:276). The flow reads its rails, its payoff and its next-up deck
 * through TanStack, so this page has to bring its own client — without it the
 * page throws "No QueryClient set" during prerendering and fails the build.
 */

/**
 * The `.preview` extension does NOT keep this page out of a production build,
 * it only renames the route (g53). Same guard as /prototypes/match and the
 * landing prototype: 404 unless previews are explicitly on.
 */
export const getStaticProps: GetStaticProps = async () => {
  if (process.env.NEXT_PUBLIC_PREVIEW_ROUTES !== "true") return { notFound: true };
  return { props: {} };
};

export default function NominatePrototypePage() {
  const [queryClient] = useState(() => new QueryClient());

  return (
    <QueryClientProvider client={queryClient}>
      <Head>
        <title>dLogos · Put two names in a room.</title>
        <meta name="robots" content="noindex,nofollow" />
        <meta
          name="viewport"
          content="minimum-scale=1, initial-scale=1, width=device-width, viewport-fit=cover"
        />
        <meta name="theme-color" content="#fbf6f0" />
      </Head>
      <NominateFlow />
    </QueryClientProvider>
  );
}

NominatePrototypePage.getLayout = (page: ReactElement) => page;
