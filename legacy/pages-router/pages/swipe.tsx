import { useState } from "react";
import Head from "next/head";
import type { GetStaticProps } from "next";
import type { ReactElement } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import SEOHead from "@/components/SEOHead";
import { SwipeApp } from "@/prototypes/swipe/components";
import { loadSwipeDeck } from "@/prototypes/swipe/server/loadSwipeDeck";
import type { SwipeDeckData } from "@/prototypes/swipe/components/types";

/**
 * Swipe (/swipe): one real nomination at a time. Swipe right to vote, left to
 * skip. The deck is read here, once per build and every five minutes after, so
 * it points at whichever database this deploy uses. Served on local and preview
 * builds only until it is ready for production. See docs/routes/swipe.md.
 *
 * Full screen, no app chrome, so it renders BARE via getLayout. A bare page gets
 * none of _app's providers (g149), so it brings the one it needs.
 */
export const getStaticProps: GetStaticProps<{ data: SwipeDeckData }> = async () => {
  if (process.env.NEXT_PUBLIC_PREVIEW_ROUTES !== "true") return { notFound: true };
  const data = await loadSwipeDeck();
  // Page props must be plain JSON: Next rejects `undefined`.
  return { props: { data: JSON.parse(JSON.stringify(data)) as SwipeDeckData }, revalidate: 300 };
};

export default function SwipePage({ data }: { data: SwipeDeckData }) {
  const [queryClient] = useState(() => new QueryClient());
  return (
    <QueryClientProvider client={queryClient}>
      <SEOHead
        title="Swipe | dLogos"
        description="One nomination at a time. Swipe right to vote for the conversation you want, left to skip."
        url="https://dlogos.xyz/swipe"
        robots="noindex,nofollow"
      />
      <Head>
        <meta name="viewport" content="minimum-scale=1, initial-scale=1, width=device-width, viewport-fit=cover" />
        <meta name="theme-color" content="#fbf6f0" />
      </Head>
      <SwipeApp data={data} />
    </QueryClientProvider>
  );
}

SwipePage.getLayout = (page: ReactElement) => page;
