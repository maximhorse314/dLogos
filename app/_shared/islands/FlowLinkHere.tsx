"use client";

import { Suspense, type AnchorHTMLAttributes, type ReactNode, type Ref } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { pickerHref } from "@/app/(standalone)/nominate/_lib/flowReturn";
import { SiteLink } from "../primitives/SiteLink";

type FlowLinkHereProps = {
  children: ReactNode;
  ref?: Ref<HTMLAnchorElement>;
} & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href" | "children">;

/**
 * A LINK TO THE NOMINATE PICKER THAT COMES BACK HERE (the shell's "Start a Nomination", the search's
 * "Vote for a guest"): `back=` is the current path and query, read from the router as the page
 * changes, never on the click, so the tap is a plain soft link (the shell's pending bar shows while
 * the step loads). Until the router's URL is known (a static shell, a page prerendered without its
 * params) the link carries no `back`. `onClick` (analytics, closing a sheet) runs and the link
 * navigates. The href comes from `flowReturn.ts` alone, not the flow's state module: this link is in
 * every page's first load.
 */
export function FlowLinkHere({ children, ...rest }: FlowLinkHereProps) {
  return (
    <Suspense
      fallback={
        <SiteLink href={pickerHref(null)} {...rest}>
          {children}
        </SiteLink>
      }
    >
      <HereLink {...rest}>{children}</HereLink>
    </Suspense>
  );
}

function HereLink({ children, ...rest }: FlowLinkHereProps) {
  const pathname = usePathname();
  const query = useSearchParams()?.toString() ?? "";
  return (
    <SiteLink href={pickerHref(pathname ? `${pathname}${query ? `?${query}` : ""}` : null)} {...rest}>
      {children}
    </SiteLink>
  );
}
