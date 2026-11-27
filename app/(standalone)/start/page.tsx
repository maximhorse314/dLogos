import type { Metadata, Viewport } from "next";
import { SITE_URL } from "@/lib/seo";
import { pageMetadata } from "@/app/_shared/lib/metadata";
import { StartFlow } from "./_components/StartFlow";

/**
 * /start: the get-started link we hand people (`/start?name=Brian`). A greeting, what the next minute
 * holds, an email code, then onboarding (`_components/StartFlow`). Built once as a static page: the name
 * is read in the browser after it loads, and the greeting line is held empty at its height until then.
 * Kept out of search.
 */

export const metadata: Metadata = pageMetadata({
  title: "Get started | dLogos",
  description: "Pick the podcasts you listen to and the guests you want on them, then vote for the conversation that should happen next.",
  url: `${SITE_URL}/start`,
  robots: "noindex,nofollow",
});

export const viewport: Viewport = { themeColor: "#09090b" };

export default function StartPage() {
  return <StartFlow />;
}
