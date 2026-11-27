import { Suspense } from "react";
import type { Metadata, Viewport } from "next";
import { SITE_URL } from "@/lib/seo";
import { pageMetadata } from "@/app/_shared/lib/metadata";
import s from "./_components/nominate.module.css";
import { TopBarSkeleton } from "./_components/skeletons";
import { ArtWatcher } from "./_components/islands/ArtWatcher";
import { FlowProviders } from "./_components/islands/FlowProviders";
import { FlowRail, FlowRailProvider } from "./_components/islands/FlowRail";
import { ToastHost } from "./_components/islands/ToastHost";

/**
 * Not in search: every step is a flow over a nomination that has its own page. A shared link
 * still unfurls with the site card, and every step names `/nominate` as canonical.
 */
export const metadata: Metadata = pageMetadata({
  title: "Start a nomination | dLogos",
  description: "Pick a speaker and a show, and ask for the conversation you want to hear.",
  url: `${SITE_URL}/nominate`,
  robots: "noindex, nofollow",
});

/** The flow's paper colour, as the retired Pages flow set it. */
export const viewport: Viewport = { themeColor: "#fbf6f0" };

/**
 * The nominate flow's shell, shared by every step route and mounted once across them: the
 * frame, the image watcher and the rail. Bare: the flow is full-viewport and brings its own top
 * bar. It reads no request data on the server, so it is in every step's static shell: the
 * rail reads the URL in the browser (`FlowRail`), the theme pin (signed-out = light) comes from
 * the layout hint, the viewer from `ViewerProvider`.
 */
export default function NominateLayout({ children }: { children: React.ReactNode }) {
  return (
    <FlowProviders>
      <div className={s.root} data-nominate-root>
        <ArtWatcher />
        <FlowRailProvider>
          {/* The rail reads the URL: it renders per request, the skeleton is the shell's. */}
          <Suspense fallback={<TopBarSkeleton />}>
            <FlowRail />
          </Suspense>
          {children}
        </FlowRailProvider>
        <ToastHost />
      </div>
    </FlowProviders>
  );
}
