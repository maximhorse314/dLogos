import { connection } from "next/server";
import type { PageHoleRenderer } from "@/app/_shared/lib/viewer/slots";
import { rethrowNextErrors } from "@/lib/errors/next";
import { callService } from "@/lib/services/callService";
import { getOwnProfile } from "@/services/profiles";
import { decodeSegment } from "../../_lib/legacyAddress";
import { OwnerSettings, SettingsDeniedView, SettingsFailed } from "../_components/SettingsViews";
import { settingsGate } from "./gate";

/**
 * THE SETTINGS PAGE'S VIEWER HOLE (docs/playbooks/page.md §6a; docs/routes/account-pages.md): `settings`,
 * the whole card, read on the server in the page's own response. OWNER ONLY, as the Pages route
 * (`userInfo.id === profile.id`, no admin bypass): the verified identity cookie's profile against the
 * gate's. The owner gets the form filled with their own profile (`getOwnProfile`); anyone else the
 * denial. The gate and the viewer's own profile are read at once (one wave). Signed out, the slot keeps
 * its default (the denial, `page.tsx`). Request time only (`connection()` before the reads): a runtime
 * prerender would abort the uncached read it started.
 */
export function settingsViewerHoles(params: Promise<{ slug: string }>): PageHoleRenderer {
  return async function settingsHole(hole, viewer) {
    if (hole.id !== "settings" || !viewer.identity) return null;
    await connection();
    const routeSlug = decodeSegment((await params).slug);
    const profileId = viewer.identity.profile_id;
    // One wave: the gate and the viewer's own profile at once (the form's values, used only when they own the page).
    const own = callService(getOwnProfile, { profileId });
    own.catch(() => undefined);
    const { profile: page, slug, profileHref } = await settingsGate(routeSlug);
    if (page.id !== profileId) return <SettingsDeniedView profileHref={profileHref} />;
    try {
      const { data: profile } = await own;
      return <OwnerSettings slug={slug} profileHref={profileHref} profile={profile} />;
    } catch (error) {
      rethrowNextErrors(error);
      console.error("[settings] own profile read failed", error);
      return <SettingsFailed profileHref={profileHref} />;
    }
  };
}
