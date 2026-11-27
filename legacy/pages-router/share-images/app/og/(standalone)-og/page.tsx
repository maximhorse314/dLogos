import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GuestShareTemplate } from "./_components/GuestShareTemplate";
import { loadGuestShare } from "./_lib/loadGuestShare";
import { parseOgQuery } from "./_lib/params";

// Allowed to block: the share-card renderer decides 404 from its query before it draws; it has no frame and is never a navigation target.
export const instant = false;

/**
 * GET /og — the share-template page the image service screenshots at 1200×630
 * (`pages/api/v2/share-image/generate.ts` → the Go renderer → this URL with
 * `?template&tone&podcastSlug&xHandle&customText`). App Router twin of
 * `pages/og.tsx`: same query contract, same reads, same markup, a real 404 for
 * anything the old `notFound: true` rejected.
 *
 * No chrome on purpose: the `(standalone)` group has no layout of its own, so only the
 * root layout's `<html>`/`<body>` wrap the template — no chrome, no providers,
 * no client JS of its own. The inline reset below is the Pages page's
 * `<style jsx global>`, as a plain tag (a Server Component has no styled-jsx).
 */

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

const RESET = "html,body{margin:0;padding:0;overflow:hidden;background:transparent}";

export default async function OgPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const request = parseOgQuery(await searchParams);
  if (!request) notFound();

  const props = await loadGuestShare(request.podcastSlug, request.xHandle, request.toneId, request.customText);
  if (!props) notFound();

  return (
    <>
      <style dangerouslySetInnerHTML={{ __html: RESET }} />
      <GuestShareTemplate {...props} />
    </>
  );
}
