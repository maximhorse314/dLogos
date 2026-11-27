import Link, { type LinkProps } from "next/link";
import type { AnchorHTMLAttributes, MouseEvent } from "react";

import {
  trackLandingCta,
  type LandingAction,
  type LandingSurface,
  type TrackingProperties,
} from "@/lib/landing/analytics";

export * from "@/lib/landing/analytics";

type LandingTrackedLinkProps = LinkProps &
  Omit<AnchorHTMLAttributes<HTMLAnchorElement>, keyof LinkProps> & {
    trackingAction: LandingAction;
    trackingSurface: LandingSurface;
    trackingProperties?: TrackingProperties;
  };

function destinationOf(href: LinkProps["href"]): string {
  if (typeof href === "string") return href;
  return href.pathname?.toString() ?? "";
}

/**
 * Landing navigation chokepoint. Keep completed vote/share events at their
 * existing action chokepoints; this component records only the intent to
 * leave the landing page for that flow.
 */
export function LandingTrackedLink({
  href,
  trackingAction,
  trackingSurface,
  trackingProperties,
  onClick,
  ...props
}: LandingTrackedLinkProps) {
  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    trackLandingCta(trackingAction, trackingSurface, destinationOf(href), trackingProperties);
    onClick?.(event);
  };

  return <Link {...props} href={href} onClick={handleClick} />;
}
