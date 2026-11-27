import { redirectToEvent } from "../_lib/eventShortLink";
import { SHORT_LINK_METADATA } from "../_lib/shortLinkMetadata";

// Allowed to block: a short link is a server redirect: it must resolve before any byte is sent.
export const instant = false;
export const metadata = SHORT_LINK_METADATA;

/** GET /d/beyond-tomorrow → the Beyond Tomorrow live panel's form, the link its QR code points at. */

export default async function BeyondTomorrowShortLink() {
  return redirectToEvent("sf-tech-week-2026-live");
}
