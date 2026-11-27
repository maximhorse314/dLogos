/**
 * How a chrome button asks for a dialog without owning it. The desktop top bar
 * and the mobile bar are separate server trees, so they can't share a React
 * context; both dispatch this event and the one `ChromeDialogs` host (mounted
 * by `SiteTopBar`) listens. Keeps every trigger a few bytes of JS.
 */
export type ChromeDialog = "search" | "feedback" | "help";

export const CHROME_DIALOG_EVENT = "dlogos:chrome-dialog";

export function openChromeDialog(dialog: ChromeDialog) {
  window.dispatchEvent(new CustomEvent<ChromeDialog>(CHROME_DIALOG_EVENT, { detail: dialog }));
}
