"use client";

import { useEffect } from "react";
import { siteWallAction } from "./actions";

/** sessionStorage: the server said this session needs no password. */
export const SITE_WALL_OPEN_KEY = "dlogos_site_wall_open";

/** The password gate's page; the wall never sends a visitor away from it. */
const GATE = "/password-login";

/** How the wall leaves the page (an object so a test can watch it; jsdom cannot navigate). */
export const siteWallNavigation = { leave: (to: string) => location.replace(to) };

/**
 * THE PREVIEW SITE WALL (non-production builds only; the root layout mounts it only when
 * `NEXT_PUBLIC_SITE_WALL` is `"true"`, so production compiles it out). Once per browser session it
 * asks `siteWallAction` whether this visitor needs the password and, if so, replaces the page with
 * /password-login (a short flicker, accepted). An open answer is kept for the session; a closed
 * one is not, so the first page after the password asks again. A failed call shows no wall (it is
 * not a security boundary). Renders nothing: no layout shift.
 */
export function SiteWall() {
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_SITE_WALL !== "true") return;
    // podcastshaper.com's flow sits outside the wall, as it did behind the proxy.
    if (location.pathname === GATE || location.hostname.includes("podcastshaper")) return;
    try {
      if (sessionStorage.getItem(SITE_WALL_OPEN_KEY) === "1") return;
    } catch {
      // No storage: ask on every page.
    }
    siteWallAction().then(
      (needed) => {
        if (needed) {
          siteWallNavigation.leave(GATE);
          return;
        }
        try {
          sessionStorage.setItem(SITE_WALL_OPEN_KEY, "1");
        } catch {
          // No storage: ask again next page.
        }
      },
      (error) => console.error("[site-wall] check failed", error),
    );
  }, []);
  return null;
}
