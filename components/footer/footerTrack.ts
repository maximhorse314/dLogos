import {
  trackLandingCta,
  type LandingAction,
  type LandingSurface,
} from "@/prototypes/delphi-landing/components/analytics";

/**
 * Every footer click goes through the landing's CTA event (see
 * docs/analytics-events.md), with the page it happened on, since the footer
 * is on every page.
 */
export function track(
  action: LandingAction,
  surface: LandingSurface,
  href: string,
  extra: Record<string, string | number> = {},
) {
  trackLandingCta(action, surface, href, {
    ...extra,
    page: typeof window === "undefined" ? "" : window.location.pathname,
  });
}
