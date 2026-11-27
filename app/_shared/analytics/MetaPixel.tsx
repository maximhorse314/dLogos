"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import Script from "next/script";
import { META_PIXEL_ID, metaPixelInitScript } from "@/utils/metaPixelConfig";

declare global {
  interface Window {
    fbq?: (...args: unknown[]) => void;
  }
}

/**
 * Meta Pixel for every App Router page, mounted once by the root layout. The
 * base snippet fires the first PageView; each later pathname change fires
 * another (the App Router's soft navigations don't re-run the script). It also
 * installs the `fbq` that `trackMetaPixelEvent` ("Lead" on a vote) needs.
 */
export function MetaPixel() {
  const pathname = usePathname();
  const first = useRef(true);

  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    window.fbq?.("track", "PageView");
  }, [pathname]);

  if (!META_PIXEL_ID) return null;

  return (
    <>
      <Script id="meta-pixel" strategy="afterInteractive">
        {metaPixelInitScript(META_PIXEL_ID)}
      </Script>
      <noscript>
        {/* eslint-disable-next-line @next/next/no-img-element -- 1x1 tracking pixel in <noscript>; next/image needs JS */}
        <img
          height="1"
          width="1"
          style={{ display: "none" }}
          src={`https://www.facebook.com/tr?id=${META_PIXEL_ID}&ev=PageView&noscript=1`}
          alt=""
        />
      </noscript>
    </>
  );
}
