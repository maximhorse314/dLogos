import { redirectToEvent } from "../_lib/eventShortLink";
import { SHORT_LINK_METADATA } from "../_lib/shortLinkMetadata";

// Allowed to block: a short link is a server redirect: it must resolve before any byte is sent.
export const instant = false;
export const metadata = SHORT_LINK_METADATA;

/** GET /d/beyond-tomorrow-debate → the Yampolskiy vs Israetel debate's question form. */

export default async function BeyondTomorrowDebateShortLink() {
  return redirectToEvent("yampolskiy-israetel-debate");
}
