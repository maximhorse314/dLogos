import React from "react";
import { useEffect, useRef } from "react";
import { useRouter } from "next/router";
import { Profile } from "@/interfaces/petition";
import { isFanProfile, isKOLProfile } from "@/utils/utils";
import { FanProfileView } from "./FanProfileView";
import { KOLProfileView } from "./KOLProfileView";
import { DelphiProfileFooter } from "./DelphiProfileFooter";
// import { OrgProfileView } from "./OrgProfileView";
import { captureEvent } from "@/utils/analytics";
import { useAuthState } from "@/hooks/useAuthState";

interface ProfileLayoutProps {
  profile: Profile;
  onProfileUpdate?: (updatedProfile: Profile) => void;
  onActivityDataUpdate?: () => void;
  initialProfileMedia?: any[];
  initialProfileLinks?: any[];
}

export const ProfileLayout: React.FC<ProfileLayoutProps> = ({ profile, onProfileUpdate, onActivityDataUpdate, initialProfileMedia = [], initialProfileLinks = [] }) => {
  const { userInfo } = useAuthState();
  const router = useRouter();
  // `?view=fan` forces the fan profile view regardless of node_type. Used when
  // navigating from supporter/voter lists where the fan context is the intent.
  const forceFanView = router.query.view === "fan";
  const hasTrackedViewRef = useRef(false);

  useEffect(() => {
    if (!profile || !userInfo || hasTrackedViewRef.current) return;
    captureEvent("profile_v1:details_view", {
      profile_username: profile.username,
      profile_type: profile.node_type ?? "fan",
      source: "ProfileLayout",
      profile_id: profile.id,
      profile_x_handle: profile.x_handle,
      user_id: userInfo?.id,
      user_email: userInfo?.email,
      user_full_name: (`${userInfo?.first_name || ""} ${userInfo?.last_name || ""}`).trim() || undefined,
      user_x_handle: userInfo?.x_handle,
      is_own_profile: profile.id === userInfo?.id,
    });
    hasTrackedViewRef.current = true;
  }, [profile, userInfo]);

  // The /profiles/[username] page reuses the same React instance across
  // client-side route changes, so without a key the profile view keeps stale
  // per-profile state when navigating between people — e.g. the speaker
  // leaderboard's pagination page, search term and accumulated rows persist,
  // making it show the wrong list or "0 of N". Keying on profile identity forces
  // a remount (fresh state + refetch) whenever the profile changes.
  const profileKey = profile.id || profile.x_handle || profile.username;

  // Profile type factory pattern
  const renderProfileView = () => {
    // Force fan view when the URL carries ?view=fan (e.g., navigated from a
    // supporter/voter row). This shows the person's fan activity even if they
    // also happen to be a KOL.
    if (forceFanView) {
      return <FanProfileView key={profileKey} profile={profile} onActivityDataUpdate={onActivityDataUpdate} />;
    }

    if (isFanProfile(profile)) {
      return <FanProfileView key={profileKey} profile={profile} onActivityDataUpdate={onActivityDataUpdate} />;
    }

    if (isKOLProfile(profile)) {
      return <KOLProfileView key={profileKey} profile={profile} onProfileUpdate={onProfileUpdate} initialProfileMedia={initialProfileMedia} initialProfileLinks={initialProfileLinks} />;
    }
    
    // if (isOrgProfile(profile)) {
    //   return <OrgProfileView profile={profile} activityData={activityData} onProfileUpdate={onProfileUpdate} />;
    // }
    
    // Fallback for unknown types
    return <div>Unknown profile type</div>;
  };

  // Both views get the site footer, matching /explore, /podcasts, /speakers
  // and /polls. AppLayout stands its own footer down for this route,
  // so mounting it here rather than inside a view is what keeps the other view
  // from ending up with none (see DelphiProfileFooter).
  return (
    <>
      {renderProfileView()}
      <DelphiProfileFooter />
    </>
  );
};

