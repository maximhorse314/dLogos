import { startTransition, useEffect, useState } from "react";
import { pinSignedOutLight } from "@/utils/authHint";

const signedOutTheme = () => (document.documentElement.getAttribute("data-auth") === "in" ? undefined : "light");

/**
 * A signed-out visitor is pinned to light, from the layout hint (utils/authHint.ts); the server
 * renders unforced and an inline script fixes the first paint. For `next-themes`' `forcedTheme`.
 *
 * The forced theme reaches React in a transition after hydration, never as a hydration-time
 * snapshot: a sync update to the theme context reaches every boundary still hydrating, and React
 * client-renders one whose code or data is not in yet, showing its skeleton over finished
 * server HTML (the landing's hero flashed its skeleton for 100-340 ms on every signed-out load,
 * measured 2026-10-16). Until the transition lands, the class is pinned here: this effect runs
 * after next-themes' own mount effects (a parent's effects run after its children's), which may
 * have applied a stored dark theme.
 */
export function useSignedOutLightTheme(): string | undefined {
  const [forced, setForced] = useState<string | undefined>(undefined);
  useEffect(() => {
    const sync = () => {
      pinSignedOutLight();
      startTransition(() => setForced(signedOutTheme()));
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-auth"] });
    return () => observer.disconnect();
  }, []);
  return forced;
}
