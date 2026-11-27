import type { Metadata } from "next";
import { flowPageMetadata } from "@/app/_shared/lib/flowMetadata";
import { LinkXCallback } from "../_components/LinkXCallback";

/** X OAuth's return URL when a signed-in user connects X (`useTwitter().linkTwitter()`). Client-only work; see `LinkXCallback`. */
export const metadata: Metadata = flowPageMetadata("/auth/link-x-callback");

export default function LinkXCallbackPage() {
  return <LinkXCallback />;
}
