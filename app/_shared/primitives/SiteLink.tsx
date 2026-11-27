import Link from "next/link";
import { linkKind, prefetchable } from "../lib/routes";
import { LinkPendingReporter } from "./linkPending";
import { HomeLink } from "./HomeLink";

/**
 * A link from an App Router page to a canonical site path, through the one route
 * helper (`lib/routes.ts`): a soft `<Link>` when the target is an App Router page,
 * else a plain `<a>` (a `next/link` prefetch of a Pages route requests `?_rsc`
 * and 404s).
 *
 * PREFETCH ONLY WHAT IS BUILT AT DEPLOY (`prefetchable`, CLAUDE.md rule 9): a page
 * without URL params is one prerendered artifact on the CDN, so its prefetch (the
 * App Shell, `auto`) is a cache hit and starts no server render. A link to a detail
 * or viewer page does not prefetch: a list page's dozens of in-viewport links would
 * each start a background render. An explicit `prefetch={false}` wins.
 *
 * THE SITE'S HOME (`/`) IS `HomeLink`: `/` signed out, `/home` signed in (the proxy redirects a
 * signed-in `/`, so a prefetch of it would cost two redirects and could 404).
 *
 * A soft link reports its pending state (`LinkPendingReporter`): the shell's top bar
 * (`NavigationProgress`) shows while a tap waits for the server.
 */
export function SiteLink({
  href,
  prefetch,
  scroll,
  children,
  ...rest
}: Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & {
  href: string;
  prefetch?: false;
  scroll?: boolean;
  ref?: React.Ref<HTMLAnchorElement>;
}) {
  if (href === "/") {
    return (
      <HomeLink prefetch={prefetch !== false && prefetchable(href)} scroll={scroll} {...rest}>
        {children}
      </HomeLink>
    );
  }
  if (linkKind(href) === "soft") {
    return (
      <Link href={href} prefetch={prefetch !== false && prefetchable(href) ? null : false} scroll={scroll} {...rest}>
        {children}
        <LinkPendingReporter />
      </Link>
    );
  }
  return (
    <a href={href} {...rest}>
      {children}
    </a>
  );
}
