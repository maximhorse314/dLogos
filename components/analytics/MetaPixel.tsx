import { useEffect } from "react";
import Script from "next/script";
import { Router } from "next/router";
import { META_PIXEL_ID as PIXEL_ID, metaPixelInitScript } from "@/utils/metaPixelConfig";

declare global {
  interface Window {
    fbq?: (...args: unknown[]) => void;
  }
}

/**
 * Meta Pixel base install, loaded site-wide from _app.
 *
 * The base snippet fires the initial PageView on hard load. Because the app is a
 * Next.js SPA, subsequent client-side navigations don't re-run the script, so we
 * fire PageView again on each routeChangeComplete.
 */
export default function MetaPixel() {
  useEffect(() => {
    const handleRouteChange = () => {
      window.fbq?.("track", "PageView");
    };
    Router.events.on("routeChangeComplete", handleRouteChange);
    return () => {
      Router.events.off("routeChangeComplete", handleRouteChange);
    };
  }, []);

  if (!PIXEL_ID) return null;

  return (
    <>
      <Script id="meta-pixel" strategy="afterInteractive">
        {metaPixelInitScript(PIXEL_ID)}
      </Script>
      <noscript>
        {/* eslint-disable-next-line @next/next/no-img-element -- 1x1 tracking pixel in <noscript>; next/image needs JS */}
        <img
          height="1"
          width="1"
          style={{ display: "none" }}
          src={`https://www.facebook.com/tr?id=${PIXEL_ID}&ev=PageView&noscript=1`}
          alt=""
        />
      </noscript>
    </>
  );
}
