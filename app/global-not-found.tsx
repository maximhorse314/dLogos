import type { Metadata } from "next";
import { ROOT_METADATA, ROOT_VIEWPORT, RootDocument } from "@/app/_shared/primitives/RootDocument";
import { NOT_FOUND_METADATA } from "@/app/_shared/lib/metadata";
import { ShellNotFound } from "@/app/(app)/_components/shell/ShellNotFound";

export const metadata: Metadata = {
  ...ROOT_METADATA,
  ...NOT_FOUND_METADATA,
  // Next writes `<meta name="robots" content="noindex">` itself into every response this route
  // answers (status 404: the `NonIndex` head in next/dist/server/app-render/app-render.js), so a
  // tag of ours would be the page's second robots tag.
  robots: null,
};
export const viewport = ROOT_VIEWPORT;

/**
 * The site 404 for any URL no route answers (and the top-level 404 an HTML-limited bot gets from a
 * gate's `notFound()`): the whole document with the app shell around `PageNotFound`. Its own route,
 * so the shell is never serialized into other pages' payloads (docs/playbooks/page.md §12).
 */
export default function GlobalNotFound() {
  return (
    <RootDocument>
      <ShellNotFound />
    </RootDocument>
  );
}
