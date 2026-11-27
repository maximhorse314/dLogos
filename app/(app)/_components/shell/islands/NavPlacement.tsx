"use client";

import { Suspense } from "react";
import { usePathname } from "next/navigation";
import s from "../siteNav.module.css";

export type NavVariant = "fixed" | "inline" | "overlay";
export type NavTone = "light" | "dark";

/** The pages whose signed-out nav stays over the page: the index and content pages. */
const FIXED = /^\/(explore|nominations|podcasts|speakers|polls|blog(\/[^/]+)?|faq|terms|privacy)$/;

/**
 * - `fixed` (the index and content pages): the bar stays over the page and a spacer pays for it in the flow.
 * - `inline` (everything else: the detail pages): the bar scrolls away, so their own sticky
 *   furniture keeps sticking at the top.
 *
 * `overlay` (fixed with NO spacer, because the hero pads itself for the bar) is never read from
 * the path: a page outside the shell passes it, and a shell page asks for it in its own markup
 * (`data-nav-overlay` on its root, the landing), which turns the `inline` bar into the overlay
 * in CSS (siteNav.module.css). That way the Suspense fallback below is already the page's real
 * placement.
 */
export function navVariantFor(pathname: string): NavVariant {
  return FIXED.test(pathname) ? "fixed" : "inline";
}

/**
 * Where the signed-out nav sits, from the path. The shell is one layout for
 * every app page, so the placement can't come from a per-page layout; it
 * follows `usePathname()`, which is the request path during SSR too, so the
 * first byte is already right and a soft navigation only swaps the attribute.
 *
 * `data-nav="fixed"` hands the bar's height to the content after it as
 * `--nav-h` (siteNav.module.css), which the index pages' sticky toolbars clear.
 *
 * The standalone persona pages (/for-hosts, /for-guests) are outside the
 * shell and mount `<SiteNav>` themselves, signed out: they pass `variant`
 * ("overlay": their hero pads for the bar) and `tone="dark"`, and never read the path.
 *
 * The path is unknown while a page with an unbuilt dynamic param prerenders its shell, so the read
 * sits behind a `<Suspense>` (Next's blocking-prerender-client-hook) whose fallback is the bar
 * `inline`. Any page can show that fallback first (held reveals, JavaScript off; the landing
 * does), so it must be the same size as what resolves: it is on the detail pages (inline), on the
 * fixed pages (an in-flow bar is as tall as the spacer) and on the landing (its marker makes the
 * inline bar its overlay, above).
 */
export function NavPlacement({
  tone = "light",
  variant,
  children,
}: {
  /** `dark`: the dark persona pages, which mount the bar on their own dark canvas. */
  tone?: NavTone;
  /** A page outside the shell (no path rule covers it) says where its bar sits. */
  variant?: NavVariant;
  children: React.ReactNode;
}) {
  if (variant) return <Placement tone={tone} variant={variant}>{children}</Placement>;
  return (
    <Suspense fallback={<Placement tone={tone} variant="inline">{children}</Placement>}>
      <PathPlacement tone={tone}>{children}</PathPlacement>
    </Suspense>
  );
}

function PathPlacement({ tone, children }: { tone: NavTone; children: React.ReactNode }) {
  return <Placement tone={tone} variant={navVariantFor(usePathname() ?? "/")}>{children}</Placement>;
}

function Placement({ tone, variant, children }: { tone: NavTone; variant: NavVariant; children: React.ReactNode }) {
  const classes = [s.bridge, tone === "dark" ? s.bridgeDark : "", variant === "inline" ? s.inFlow : ""];
  return (
    <div className={classes.filter(Boolean).join(" ")} data-nav={variant === "overlay" ? "fixed" : variant}>
      {children}
      {variant === "fixed" && <div className={s.spacer} aria-hidden="true" />}
    </div>
  );
}
