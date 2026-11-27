import { PageNotFound } from "@/app/_shared/primitives/PageNotFound";
import { NOT_FOUND_METADATA } from "@/app/_shared/lib/metadata";

export const metadata = NOT_FOUND_METADATA;

/** No catalyst page at this address. (An admin making someone's card from an invite link gets it from the page's viewer hole, never this.) */
export default function NotFound() {
  return <PageNotFound title="Catalyst not found" body="There is no catalyst page at this address." href="/explore" label="Explore nominations" />;
}
