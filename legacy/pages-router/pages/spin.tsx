import { useState } from "react";
import Head from "next/head";
import type { GetStaticProps } from "next";
import type { ReactElement } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import SEOHead from "@/components/SEOHead";
import { SpinArena, spinCards, spinShows, spinSpeakers } from "@/prototypes/spin/components";
import { loadPoolForDatabase, type PoolForDatabase } from "@/prototypes/spin/components/poolForDatabase";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";

/**
 * The pool is built from production. Read here, once per build and hourly after, so it points at
 * whichever database this deploy uses: production passes through untouched, and staging (testnet,
 * previews, localhost) gets a small set of pairings that exist there (poolForDatabase.ts).
 */
export const getStaticProps: GetStaticProps<PoolForDatabase> = async () => {
  const pool = await loadPoolForDatabase(createBackendServiceRoleClient(), {
    speakers: spinSpeakers,
    shows: spinShows,
    cards: spinCards,
  });
  // Page props must be plain JSON: Next rejects `undefined`, and the pool's optional fields often are.
  return { props: JSON.parse(JSON.stringify(pool)) as PoolForDatabase, revalidate: 3600 };
};

/**
 * Spin (dlogos.xyz/spin): a slot machine for conversations. One pull lands a
 * real person on a real show, a card says why, and a yes is a real vote on
 * that nomination (it creates the nomination if nobody had asked yet).
 *
 * Full screen, no app chrome, so it renders BARE via getLayout. A bare page
 * gets none of _app's providers (g149), so it brings the one it needs.
 */
export default function SpinPage({ speakers, shows, cards, testPool }: PoolForDatabase) {
  const [queryClient] = useState(() => new QueryClient());
  return (
    <QueryClientProvider client={queryClient}>
      <SEOHead
        title="Spin | dLogos"
        description="Pull the lever: a real guest lands on a real show. Back the ones you want to hear and they become nominations."
        url="https://dlogos.xyz/spin"
        // Kept out of search until it has proven itself; the sidebar is how people find it for now.
        robots="noindex,follow"
      />
      <Head>
        <meta name="viewport" content="minimum-scale=1, initial-scale=1, width=device-width, viewport-fit=cover" />
        <meta name="theme-color" content="#0b0814" />
        {/* The machine's main weight. The site preloads Regular, Medium and Bold but not this one. */}
        <link rel="preload" href="/fonts/Author/Author-Semibold.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
      </Head>
      <SpinArena speakers={speakers} shows={shows} cards={cards} testPool={testPool} />
    </QueryClientProvider>
  );
}

SpinPage.getLayout = (page: ReactElement) => page;
