import type { Metadata } from "next";
import { SITE_URL } from "@/lib/seo";
import { pageMetadata } from "@/app/_shared/lib/metadata";
import { ViewerHoles, ViewerSlot } from "@/app/_shared/lib/viewer/slots";
import { SAVED_PAGES } from "@/app/_shared/lib/savedPages";
import { decodeSegment } from "../_lib/legacyAddress";
import { SettingsDeniedView, SettingsSkeleton } from "./_components/SettingsViews";
import { settingsGate } from "./_lib/gate";
import { settingsViewerHoles } from "./_lib/viewerHoles";

/**
 * ACCOUNT SETTINGS, served at `/profiles/<slug>/edit` (architecture: docs/routes/account-pages.md).
 *
 * Keyed by the profile SLUG, beside the profile page (`../page.tsx`), with the same one-read gate
 * (`settingsGate`): an unknown slug is a real 404 (`generateMetadata` runs the gate), a username or X
 * handle in the slug position is one permanent hop to the slug's settings page, a failed read throws
 * to `error.tsx`.
 *
 * OWNER ONLY. The card is one viewer hole (`_lib/viewerHoles.tsx`): it reads the session on the server
 * and streams the owner's form, or the denial, in the page's own response, behind the card's skeleton
 * (picked by the sign-in hint). Signed out, the slot's default is the denial. The form's own reads and
 * writes still need the fan's Supabase session in the browser (`SettingsGate`).
 */

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  // Same argument as the hole, so `cache()` makes it one read.
  const { slug } = await settingsGate(decodeSegment((await params).slug));
  return pageMetadata({
    title: "Account Settings | dLogos",
    url: `${SITE_URL}/profiles/${encodeURIComponent(slug)}/edit`,
    robots: "noindex, nofollow",
  });
}

/** One real slug prerendered at build: the shell (frame, nav, skeleton) is the same for every
 *  visitor, and the shell's nav reads the pathname, which a build without a sample slug cannot
 *  know (`SAVED_PAGES`, docs/playbooks/caching.md §4). */
export async function generateStaticParams() {
  return SAVED_PAGES.profile.params();
}

export default function ProfileSettingsPage({ params }: Props) {
  return (
    <ViewerHoles render={settingsViewerHoles(params)}>
      <ViewerSlot id="settings" pending={<SettingsSkeleton />}>
        <SignedOutSettings params={params} />
      </ViewerSlot>
    </ViewerHoles>
  );
}

/** The slot's default, for a visitor with no session: the gate, then the denial (a visitor is never the owner). */
async function SignedOutSettings({ params }: Props) {
  const { profileHref } = await settingsGate(decodeSegment((await params).slug));
  return <SettingsDeniedView profileHref={profileHref} />;
}
