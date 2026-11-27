import { NOT_FOUND_METADATA } from "@/app/_shared/lib/metadata";
import { PageNotFound } from "@/app/_shared/primitives/PageNotFound";

export const metadata = NOT_FOUND_METADATA;

/**
 * The root `notFound()` boundary. It is serialized into every page's payload, so it stays light:
 * no shell. Unmatched URLs get `global-not-found.tsx` (the shell around this same body); `(app)`
 * pages get `(app)/not-found.tsx` inside their shell; `/d` and `/swipe` mount the shell in their
 * own (docs/playbooks/page.md §12).
 */
export default function NotFound() {
  return <PageNotFound />;
}
