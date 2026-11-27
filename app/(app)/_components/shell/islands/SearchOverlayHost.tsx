"use client";

import { SearchOverlay } from "./SearchOverlay";

/**
 * ⌘K search (`./SearchOverlay`, the App Router copy), opened. Loaded only when
 * search opens (NavFrame / ChromeDialogs mount it lazily). Its reads are plain
 * fetches (`app/_shared/search`, `app/_shared/favorites`); no client data
 * library is mounted for it.
 */
export function SearchOverlayHost({ onClose }: { onClose: () => void }) {
  return <SearchOverlay isOpen onClose={onClose} />;
}
