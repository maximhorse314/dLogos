import type { Metadata } from "next";
import { Suspense } from "react";
import { SITE_URL } from "@/lib/seo";
import { pageMetadata } from "@/app/_shared/lib/metadata";
import AdminPage from "@/legacy/to-port/admin/index";
import { AdminProviders } from "@/legacy/to-port/admin/AdminProviders";
import { LazyToaster } from "../_components/shell/islands/LazyToaster";

/**
 * /ADMIN, MOUNTED, NOT PORTED (legacy/to-port/README.md). The Pages admin dashboard runs here as
 * is: one client island, with the `_app` providers it still needs (`AdminProviders`, TanStack and
 * SWR for this route only) and the API routes it calls served from `pages/api/**` stubs over
 * `legacy/to-port/api`. On the App Router so its Server Actions (sign-in, the Hub, seeding) run on
 * the server. Porting a tab moves it out of here; the last one deletes this page.
 */
export const metadata: Metadata = pageMetadata({
  title: "Admin | dLogos",
  url: `${SITE_URL}/admin`,
  robots: "noindex, nofollow",
});

export default function Admin() {
  return (
    <AdminProviders>
      {/* The dashboard reads ?tab= and ?pledges= (useSearchParams), unknown until the request. The
          fallback holds the height of the admin gate's own loading box (AdminProtectedPage). */}
      <Suspense fallback={<div className="min-h-[400px]" aria-busy="true" />}>
        <AdminPage />
      </Suspense>
      <LazyToaster />
    </AdminProviders>
  );
}
