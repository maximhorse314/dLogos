import { PageNotFound } from "@/app/_shared/primitives/PageNotFound";
import { NOT_FOUND_METADATA } from "@/app/_shared/lib/metadata";

export const metadata = NOT_FOUND_METADATA;

export default function NotFound() {
  return <PageNotFound title="Episode not found" body="This episode may have moved, or the link may be wrong." href="/podcasts" label="Browse podcasts" />;
}
