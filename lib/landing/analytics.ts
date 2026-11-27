import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { captureEvent } from "@/utils/analytics";

export type LandingAction =
  | "explore"
  | "footer_navigation"
  | "open_nomination"
  | "sign_in"
  | "start_nomination"
  | "view_blog";

export type LandingSurface =
  | "blog"
  | "featured_carousel"
  | "footer"
  | "footer_nomination"
  | "hero"
  | "hero_wall"
  | "live_nomination_grid"
  | "mobile_nav"
  | "nav"
  | "steps_cta";

type TrackingValue = boolean | number | string | null | undefined;
export type TrackingProperties = Record<string, TrackingValue>;

/** The one place `landing.ctaClicked` is fired — by `LandingTrackedLink` for
 *  navigating CTAs, and directly by non-navigating ones (e.g. a CTA that
 *  opens the engage modal instead of following an href). */
export function trackLandingCta(
  trackingAction: LandingAction,
  trackingSurface: LandingSurface,
  destination: string,
  trackingProperties?: TrackingProperties,
) {
  captureEvent(ANALYTICS_EVENTS.landing.ctaClicked, {
    ...trackingProperties,
    action: trackingAction,
    surface: trackingSurface,
    destination,
  });
}

export function recordLandingView(properties: {
  accent_variant: "gold" | "violet";
  hero_variant: "vote";
}) {
  captureEvent(ANALYTICS_EVENTS.landing.viewed, properties);
}

export function recordLandingNewsletterSubscribed(outcome: "already_subscribed" | "subscribed") {
  captureEvent(ANALYTICS_EVENTS.landing.newsletterSubscribed, {
    surface: "footer",
    outcome,
  });
}
