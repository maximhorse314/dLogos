import type { Metadata, Viewport } from "next";
import { preload } from "react-dom";
import { SITE_URL } from "@/lib/seo";
import { pageMetadata } from "@/app/_shared/lib/metadata";
import { PlayPageEffects } from "@/app/_shared/sections/play/islands/PlayPageEffects";
import { ViewerProvider } from "@/app/_shared/islands/viewer/ViewerProvider";
import { loadSpinPool } from "@/app/_shared/sections/play/load";
import { MobileTabBar } from "@/app/(app)/_components/shell/islands/MobileTabBar";
import { SpinArena } from "./_components/SpinArena";

/**
 * Spin (dlogos.xyz/spin): a slot machine for conversations. One pull lands a real person on a real show, a card
 * says why, and a yes is a real vote on that nomination (it creates the nomination if nobody had asked yet).
 * docs/routes/spin.md.
 *
 * A static page: the pool (the committed pool re-pointed at this deploy's database, plus the admin top-up) is a
 * cached read (content tier), awaited by the arena with no `<Suspense>` around it, so the arena is in the saved HTML
 * itself: a boundary's content over React's outlining size (12.8 KB with what precedes it, page.md §14) went out as a
 * hidden block behind the `$RC` swap, the skeleton showing until it ran. Never per request, so nothing to stream; a
 * failed read degrades to the pool as built (`loadSpinPool`), never a throw. The URL's picks are read by the arena in
 * the browser.
 * Full screen, no app chrome but the phone's tab bar. Not here: the admin "generate pairings" panel (no inline admin tools, rule 12); it is
 * in the Admin Hub, Tools → Spin pairings.
 */

export const metadata: Metadata = pageMetadata({
  title: "Spin | dLogos",
  description: "Pull the lever: a real guest lands on a real show. Back the ones you want to hear and they become nominations.",
  url: `${SITE_URL}/spin`,
  // Kept out of search until it has proven itself; the sidebar is how people find it for now.
  robots: "noindex,follow",
});

export const viewport: Viewport = { themeColor: "#0b0814" };

async function Arena() {
  const { speakers, shows, cards, generated } = await loadSpinPool();
  return <SpinArena speakers={speakers} shows={shows} cards={cards} generated={generated} />;
}

export default function SpinPage() {
  // The machine's main weight. The site preloads Regular, Medium and Bold but not this one.
  preload("/fonts/Author/Author-Semibold.woff2", { as: "font", type: "font/woff2", crossOrigin: "anonymous" });
  return (
    // The viewer (hint-gated: no request for a signed-out fan) keys the fan's own share card by their slug.
    <ViewerProvider>
      <Arena />
      <PlayPageEffects />
      {/* Phones: the site's tabs under the machine (Spin is the Nominate tab); the arena ends above them. */}
      <MobileTabBar tone="dark" pathname="/spin" />
    </ViewerProvider>
  );
}
