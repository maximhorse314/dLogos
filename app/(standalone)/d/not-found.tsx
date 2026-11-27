import { NOT_FOUND_METADATA } from "@/app/_shared/lib/metadata";
import { ShellNotFound } from "@/app/(app)/_components/shell/ShellNotFound";

export const metadata = NOT_FOUND_METADATA;

/** An unknown short link: the site 404 in the shell. `/d/*` only redirects, so no page carries it. */
export default function NotFound() {
  return <ShellNotFound />;
}
