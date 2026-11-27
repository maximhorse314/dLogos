import { useEffect, useSyncExternalStore } from "react";
import type { ShareEntityRef } from "@/lib/share-templates/effectiveImages";
import { parseShareLinkKey, shareLinkKey, type ShareLink } from "@/lib/urlAliases/shareLink";
import { readShareLink, requestShareLink, subscribeShareLinks } from "@/lib/urlAliases/shareLinkClient";

/**
 * The entity's share link (`/d/<alias>`), or null while unknown or when it has
 * none. Works on any route, with or without providers. Callers fall back to the
 * page's own URL on null, so a slow or failed read never blocks a share.
 */
export function useShareLink(ref: ShareEntityRef | null | undefined): ShareLink | null {
  const key = ref ? shareLinkKey(ref) : null;
  const link = useSyncExternalStore(
    subscribeShareLinks,
    () => (key ? readShareLink(key) ?? null : null),
    () => null,
  );
  // Keyed on the canonical key, not the ref object: callers build refs inline.
  useEffect(() => {
    const parsed = key ? parseShareLinkKey(key) : null;
    if (parsed) requestShareLink(parsed);
  }, [key]);
  return link;
}
