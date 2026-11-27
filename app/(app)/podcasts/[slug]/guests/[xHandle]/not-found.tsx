import { PageNotFound } from "@/app/_shared/primitives/PageNotFound";
import { HiddenPreview } from "./_components/islands/HiddenPreview";
import { NOT_FOUND_METADATA } from "@/app/_shared/lib/metadata";

export const metadata = NOT_FOUND_METADATA;

export default function NotFound() {
  return (
    <HiddenPreview>
      <PageNotFound title="Nomination not found" body="This guest may not be nominated on this podcast, or the page may have been taken down." href="/podcasts" label="Browse podcasts" />
    </HiddenPreview>
  );
}
