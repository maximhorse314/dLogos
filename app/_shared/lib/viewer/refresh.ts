/**
 * Asking the browser's viewer state to be read again (docs/playbooks/page.md §6a). The page's
 * viewer holes listen for every refresh; the shell's viewer (`ViewerProvider`) only for `shell`
 * ones: a sign-in, a sign-out.
 */
export const VIEWER_REFRESH_EVENT = "dlogos:viewer-refresh";

export type ViewerRefresh = { shell: boolean };

export function refreshViewer({ shell = false }: { shell?: boolean } = {}): void {
  window.dispatchEvent(new CustomEvent<ViewerRefresh>(VIEWER_REFRESH_EVENT, { detail: { shell } }));
}

/** `router.refresh()` (the live holes) plus the viewer's own state, after a write. */
export function refreshPage(router: { refresh(): void }, options?: { shell?: boolean }): void {
  router.refresh();
  refreshViewer(options);
}
