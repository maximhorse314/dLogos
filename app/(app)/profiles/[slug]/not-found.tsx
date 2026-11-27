import { PageNotFound } from "@/app/_shared/primitives/PageNotFound";
import { NOT_FOUND_METADATA } from "@/app/_shared/lib/metadata";

export const metadata = NOT_FOUND_METADATA;

export default function NotFound() {
  return <PageNotFound title="Profile not found" body="This profile may have moved, or the link may be wrong." href="/speakers" label="Browse speakers" />;
}
