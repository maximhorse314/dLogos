import { NOT_FOUND_METADATA } from "@/app/_shared/lib/metadata";
import { PageNotFound } from "@/app/_shared/primitives/PageNotFound";

export const metadata = NOT_FOUND_METADATA;

/**
 * `notFound()` in an `(app)` page without a closer `not-found.tsx`: the body only, since the
 * `(app)` layout's shell is already around it (docs/playbooks/page.md §12).
 */
export default function NotFound() {
  return <PageNotFound />;
}
