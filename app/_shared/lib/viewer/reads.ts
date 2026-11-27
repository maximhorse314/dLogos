import { cache } from "react";
import { formatAddress } from "@/utils/utils";
import { profileUrl } from "@/lib/seo/profileUrl";
import type { ServerIdentity } from "@/utils/serverIdentity";
import { imageUrlOr } from "@/lib/images/renderable";
import { callService } from "@/lib/services/callService";
import { countUnread } from "@/services/notifications";
import { getViewerAccount, type ViewerAccount } from "@/services/profiles";

/**
 * The signed-in chrome's reads, made by the viewer's Server Action (`actions.ts`), never by a
 * render. Scoped by ids that come only from the verified identity cookie.
 */

/** The `profiles` columns production's chrome reads off `useAuthState().userInfo`
 *  (which is this row, as `/api/v2/auth` returned it at sign-in): `services/profiles` `getViewerAccount`. */
export type ViewerProfile = ViewerAccount;

/** The viewer's own account, or null when it is gone or the read failed (reported by `callService`). */
export const loadViewerProfile = cache(async (profileId: string): Promise<ViewerProfile | null> => {
  try {
    return (await callService(getViewerAccount, { profileId })).data;
  } catch {
    return null;
  }
});

/**
 * Unread notifications: `services/notifications` `countUnread` for the verified viewer's profile
 * (the bell's count, without the page of rows). 0 when the read fails (reported by `callService`).
 */
export const loadUnreadNotificationCount = cache(async (profileId: string): Promise<number> => {
  try {
    return (await callService(countUnread, { profileId })).data;
  } catch {
    return 0;
  }
});

/** What the chrome prints for the viewer, derived the way production does. */
export interface ViewerDisplay {
  /** TopNavbar dropdown header: "First Last" → first → email. */
  fullName: string;
  /** TopNavbar chip / mobile bar initial: first name → email → "U". */
  initial: string;
  /** Proxied avatar URL, or null for initials only. */
  avatarSrc: string | null;
  profileHref: string;
  /** Null without a profile slug: there is no settings page to link to, so the menu hides the row. */
  settingsHref: string | null;
  /** The viewer's profile slug, or null: what their own share cards are keyed by. */
  slug: string | null;
  /** MobileMenu's `getDisplayInfo` (name, initials, wallet). */
  menuName: string;
  menuInitials: string;
  walletAddress: string | null;
}

export function viewerDisplay(profile: ViewerProfile | null, identity: ServerIdentity): ViewerDisplay {
  const email = profile?.email || identity.email;
  const first = profile?.first_name || null;
  const last = profile?.last_name || null;
  const wallet = profile?.wallet_address || null;

  let menuName = "User";
  let menuInitials = "U";
  let menuAvatar = profile?.image_url || null;
  if (first && last) {
    menuName = `${first} ${last}`;
    menuInitials = `${first[0]}${last[0]}`.toUpperCase();
  } else if (email) {
    menuName = email.split("@")[0];
    menuInitials = menuName.slice(0, 2).toUpperCase();
  } else if (wallet) {
    menuName = formatAddress(wallet);
    menuInitials = menuName.slice(0, 2).toUpperCase();
    menuAvatar = menuAvatar || `https://cdn.stamp.fyi/avatar/${wallet}`;
  }

  const avatarSrc = menuAvatar ? imageUrlOr(menuAvatar, "") || null : null;

  return {
    fullName: first && last ? `${first} ${last}` : first || email,
    initial: (first?.[0] || email?.[0] || "U").toUpperCase(),
    avatarSrc,
    // Pages are keyed by the profile SLUG (`/profiles/[slug]`, rule 17), which every profile has; a username
    // is optional, so linking by it sent a fan without one to `/profiles` (no page) instead of their own.
    profileHref: profileUrl(profile?.slug),
    settingsHref: profile?.slug ? `/profiles/${encodeURIComponent(profile.slug)}/edit` : null,
    slug: profile?.slug || null,
    menuName,
    menuInitials,
    walletAddress: wallet,
  };
}
