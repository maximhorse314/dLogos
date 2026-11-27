import { Nav } from "@/prototypes/delphi-landing/components/Nav";
import s from "./delphiNavBridge.module.css";

interface DelphiNavChromeProps {
  /**
   * "fixed" (default) — the landing behavior: the bar is fixed over the page
   * and the spacer pays for it in the flow. Used on the browse indexes, whose
   * sticky toolbars are built to tuck under it.
   *
   * "inline" — the bar participates in the page flow and scrolls away. Used on
   * every other route (detail/content pages), whose own sticky furniture
   * (NominationSectionNav, V3SectionNav, V3SectionHeader title rows) sticks at
   * the scrollport top and would otherwise vanish under a fixed 76px bar —
   * their hardcoded offsets all assume ~56px of chrome that scrolls with them.
   */
  variant?: "fixed" | "inline";
}

/**
 * The delphi <Nav> wrapped in the token bridge that feeds its var() lookups
 * from outside the landing root.
 *
 * Mounted by AppLayout for signed-out visitors on every AppLayout route, so a
 * logged-out visitor gets the same bar everywhere as on the landing instead of
 * the legacy <Navbar>. The app shell stays signed-in chrome (PR #2040).
 */
export function DelphiNavChrome({ variant = "fixed" }: DelphiNavChromeProps) {
  return (
    <div
      className={variant === "inline" ? `${s.bridge} ${s.inFlow}` : s.bridge}
      // Read by delphiNavBridge.module.css to publish --delphi-nav-h to the
      // page content that follows the bar — the browse toolbars' sticky offset
      // needs the bar's height and they are siblings, not descendants.
      data-delphi-nav={variant}
    >
      <Nav />
      {variant === "fixed" && <div className={s.spacer} aria-hidden="true" />}
    </div>
  );
}
