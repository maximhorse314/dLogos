"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { recordNavDepth } from "./navDepth";

/** Counts in-app page views per tab for BackLink. Renders nothing; mounted once in the (app) layout. */
export function NavDepthTracker() {
  const pathname = usePathname();
  useEffect(() => {
    if (pathname) recordNavDepth(pathname);
  }, [pathname]);
  return null;
}
