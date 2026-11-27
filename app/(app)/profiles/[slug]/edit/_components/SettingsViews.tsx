import { ArrowLeft, Settings } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { StatusMessage } from "@/app/_shared/primitives/StatusMessage";
import { Bone, skeletonId, skeletonTarget } from "@/app/_shared/primitives/SectionSkeleton";
import type { OwnProfile } from "@/services/profiles/writes";
import { SettingsGate } from "./SettingsGate";

/** The owner's settings (`SettingsGate`: `AuthProtectedPage`'s session checks, then the form). */
export function OwnerSettings({ slug, profileHref, profile }: { slug: string; profileHref: string; profile: OwnProfile }) {
  return (
    // At least a screen tall: the session check and the form load inside the card after it paints, so the footer
    // stays below the fold meanwhile (the skeleton keeps the same minimum).
    <div className="container mx-auto px-3 sm:px-4 py-4 sm:py-6 md:py-8 min-h-screen" {...skeletonTarget("settings")}>
      <div className="max-w-4xl mx-auto">
        <SiteLink href={profileHref} className="inline-block mb-4 sm:mb-6">
          <Button variant="ghost" size="sm" className="h-8 sm:h-9 px-2 sm:px-3 text-sm touch-manipulation">
            <ArrowLeft className="mr-1 sm:mr-2 h-4 w-4" />
            <span className="hidden xs:inline">Back to Profile</span>
            <span className="xs:hidden">Back</span>
          </Button>
        </SiteLink>

        <Card className="bg-white/80 dark:bg-slate-900/80 backdrop-blur-xl border-white/20 dark:border-slate-700/50">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Settings className="w-5 h-5" />
              Account Settings
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-gray-600 dark:text-gray-400 mb-6">Manage your account preferences and personal information</p>
            <SettingsGate slug={slug} profile={profile} />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

/**
 * Anyone else: the Pages route's "Access Denied" block, in a frame at least a screen tall like the owner's card, so
 * a denial in place of the card's skeleton (a hint whose session is gone) keeps the footer below the fold.
 */
export function SettingsAccessDenied({ profileHref }: { profileHref: string }) {
  return (
    <div className="container mx-auto px-4 py-8 min-h-screen" {...skeletonTarget("settings-denied")}>
      <div className="max-w-4xl mx-auto">
        <div className="text-center py-12">
          <h1 className="text-2xl font-bold mb-4">Access Denied</h1>
          <p className="text-gray-600 dark:text-gray-400 mb-6">You can only edit your own profile settings.</p>
          <SiteLink href={profileHref}>
            <Button>← Back to Profile</Button>
          </SiteLink>
        </div>
      </div>
    </div>
  );
}

/**
 * A denial answer's fit (page.md §5): the denial's box in place of the owner's card the sign-in hint picked
 * (a signed-in visitor on someone else's page, or a hint whose session is gone). It streams with the denial,
 * in the same chunk, so the switch is never painted on its own.
 */
const DENIED_FIT = "[data-skeleton=settings]{display:none!important}[data-skeleton=settings-denied]{display:block!important}";

/** Anyone but the owner, as the viewer hole or its signed-out default answers. */
export function SettingsDeniedView({ profileHref }: { profileHref: string }) {
  return (
    <>
      <style>{DENIED_FIT}</style>
      <SettingsAccessDenied profileHref={profileHref} />
    </>
  );
}

/** The owner's card when their own profile could not be read: the card's frame, a retry line in it. */
export function SettingsFailed({ profileHref }: { profileHref: string }) {
  return (
    <div className="container mx-auto px-3 sm:px-4 py-4 sm:py-6 md:py-8 min-h-screen" {...skeletonTarget("settings")}>
      <div className="max-w-4xl mx-auto">
        <SiteLink href={profileHref} className="inline-block mb-4 sm:mb-6">
          <Button variant="ghost" size="sm" className="h-8 sm:h-9 px-2 sm:px-3 text-sm touch-manipulation">
            <ArrowLeft className="mr-1 sm:mr-2 h-4 w-4" />
            Back
          </Button>
        </SiteLink>
        <StatusMessage title="Something went wrong" body="We couldn't load your settings. Please reload to try again." />
      </div>
    </div>
  );
}

const IN_ONLY = "hidden [html[data-auth=in]_&]:block";
const OUT_ONLY = "block [html[data-auth=in]_&]:hidden";

/**
 * Until the owner check answers, picked before paint by the sign-in hint (page.md §5): signed out, the denial's
 * box (a visitor is never the owner); signed in, the owner's card at the form's measured height (demo, 2026-10-21:
 * 1,330 px at 1440, 1,406 at 390), at least a screen tall like the card itself. The viewer hole's pending state;
 * a denial answer switches to the denial's box (`SettingsDeniedView`).
 */
export function SettingsSkeleton() {
  return (
    <>
      <div className={`container mx-auto px-4 py-8 min-h-screen ${OUT_ONLY}`} aria-busy="true" {...skeletonId("settings-denied")}>
        <div className="max-w-4xl mx-auto">
          <div className="flex flex-col items-center py-12">
            <Bone className="mb-4 h-8 w-48 rounded-md" />
            <Bone className="mb-6 h-6 w-80 max-w-full rounded-md" />
            <Bone className="h-9 w-40 rounded-md" />
          </div>
        </div>
      </div>
      <div className={`container mx-auto px-3 sm:px-4 py-4 sm:py-6 md:py-8 min-h-screen ${IN_ONLY}`} aria-busy="true" {...skeletonId("settings")}>
        <div className="max-w-4xl mx-auto">
          <Bone className="mb-4 sm:mb-6 h-8 sm:h-9 w-36 rounded-md" />
          <Bone className="h-[1326px] md:h-[1206px] w-full rounded-xl" />
        </div>
      </div>
    </>
  );
}
