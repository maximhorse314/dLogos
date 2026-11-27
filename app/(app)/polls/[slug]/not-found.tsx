import { PageNotFound } from "@/app/_shared/primitives/PageNotFound";
import { NOT_FOUND_METADATA } from "@/app/_shared/lib/metadata";

export const metadata = NOT_FOUND_METADATA;

export default function NotFound() {
  return <PageNotFound title="Poll not found" body="This poll may have been removed, or the link may be wrong." href="/polls" label="Browse polls" />;
}
