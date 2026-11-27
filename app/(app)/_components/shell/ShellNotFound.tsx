import { PageNotFound } from "@/app/_shared/primitives/PageNotFound";
import { AppShell } from "./AppShell";

/**
 * The site 404 as a page outside `(app)` wears it: the app shell around `PageNotFound`. Only for
 * a route of its own (`global-not-found.tsx`) or a segment that renders nothing else
 * (`/d`, `/swipe`): a `not-found.tsx` is serialized into every page below it, so one that mounts
 * the shell puts a second shell in each of their payloads (docs/playbooks/page.md §9, §12).
 */
export function ShellNotFound() {
  return (
    <AppShell>
      <PageNotFound />
    </AppShell>
  );
}
