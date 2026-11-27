import { NOT_FOUND_METADATA } from "@/app/_shared/lib/metadata";
import { ShellNotFound } from "@/app/(app)/_components/shell/ShellNotFound";

export const metadata = NOT_FOUND_METADATA;

/** `/swipe` off the preview routes: the site 404 in the shell (only `/swipe`'s own payload carries it). */
export default function NotFound() {
  return <ShellNotFound />;
}
