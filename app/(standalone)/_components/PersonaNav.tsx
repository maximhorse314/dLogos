import type { ReactNode } from "react";
import { SiteNav } from "@/app/(app)/_components/shell/SiteNav";
import { AuthHintCheck } from "@/app/_shared/islands/viewer/ViewerProvider";

/**
 * The top bar of a dark persona page (/about-us, /for-hosts, /for-guests, /sponsors,
 * /for-beneficiaries). These pages live outside the `(app)` shell, so they mount the bar
 * themselves, and like the shell they read no request data (docs/playbooks/caching.md §3): both
 * bars are in the static HTML and `html[data-auth]` (set before first paint from the hint
 * cookie) shows one.
 *
 * - **Signed out:** the site's own nav, in its dark tone, fixed over the hero, which pads for it.
 * - **Signed in:** the page's own header (`signedIn`); the site nav is signed-out chrome.
 *
 * `AuthHintCheck` checks a signed-in hint against the session after hydration (one small Server
 * Action; nothing for a signed-out visitor).
 */
const PERSONA_CSS =
  "html[data-auth=in] [data-nav]{display:none}" +
  "html[data-auth=in] [data-nav]~*{--nav-h:0px}" +
  "html:not([data-auth=in]) [data-persona-header]{display:none}";

export function PersonaNav({ signedIn }: { signedIn: ReactNode }) {
  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: PERSONA_CSS }} />
      <AuthHintCheck />
      <SiteNav tone="dark" placement="overlay" />
      <div className="contents" data-persona-header="">
        {signedIn}
      </div>
    </>
  );
}
