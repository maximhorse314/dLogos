import { PageNotFound } from "@/app/_shared/primitives/PageNotFound";
import { NOT_FOUND_METADATA } from "@/app/_shared/lib/metadata";

export const metadata = NOT_FOUND_METADATA;

/**
 * Rendered by `notFound()` — no published or draft post has this slug (an
 * archived post included). The Pages route's `notFound` shows the site 404,
 * so this does too.
 */
export default function BlogPostNotFound() {
  return <PageNotFound />;
}
