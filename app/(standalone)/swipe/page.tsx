import { Suspense } from "react";
import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import { SITE_URL } from "@/lib/seo";
import { pageMetadata } from "@/app/_shared/lib/metadata";
import { PlayPageEffects } from "@/app/_shared/sections/play/islands/PlayPageEffects";
import { ViewerProvider } from "@/app/_shared/islands/viewer/ViewerProvider";
import { loadSwipeDeckFor } from "@/app/_shared/sections/play/load";
import { SwipeMini } from "@/app/_shared/sections/play/swipe/SwipeMini";
import { SwipeApp } from "./_components/SwipeApp";
import { SwipeSkeleton } from "./_components/SwipeSkeleton";

/**
 * Swipe (/swipe): one real nomination at a time. Swipe right to vote, left to skip. docs/routes/swipe.md.
 *
 * A static shell: the whole site's deck is a cached read (content tier) inside the deck's boundary. Served on
 * local and preview builds only until it is ready for production (`NEXT_PUBLIC_PREVIEW_ROUTES`, read at build),
 * a real 404 elsewhere. Full screen, no app chrome.
 */

export const metadata: Metadata = pageMetadata({
  title: "Swipe | dLogos",
  description: "One nomination at a time. Swipe right to vote for the conversation you want, left to skip.",
  url: `${SITE_URL}/swipe`,
  robots: "noindex,nofollow",
});

export const viewport: Viewport = { themeColor: "#fbf6f0" };

async function Deck() {
  const data = await loadSwipeDeckFor(null, null);
  // A failed read (held seconds): the compact deck's own "couldn't load" frame.
  return data ? <SwipeApp data={data} /> : <SwipeMini data={null} />;
}

export default function SwipePage() {
  if (process.env.NEXT_PUBLIC_PREVIEW_ROUTES !== "true") notFound();
  return (
    // The viewer (hint-gated: no request for a signed-out fan) keys the fan's own share card by their slug.
    <ViewerProvider>
      <Suspense fallback={<SwipeSkeleton />}>
        <Deck />
      </Suspense>
      <PlayPageEffects />
    </ViewerProvider>
  );
}
