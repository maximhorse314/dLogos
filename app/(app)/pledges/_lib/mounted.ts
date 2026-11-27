import { useSyncExternalStore } from "react";

const noopSubscribe = () => () => undefined;

/**
 * False on the server and during hydration. The per-pledge screens read the
 * pledge in the browser (the fan's token resolves after mount), so before
 * mount they say "Loading", never "We couldn't find that pledge." — the Pages
 * screens rendered nothing on the server, so that line never reached HTML.
 */
export function useMounted(): boolean {
  return useSyncExternalStore(noopSubscribe, () => true, () => false);
}
