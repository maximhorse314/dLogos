"use client";

import { Suspense, type ReactNode } from "react";
import { useViewer } from "@/app/_shared/islands/viewer/ViewerProvider";
import { HideInFanView, ViewAsFanBanner } from "./islands/ViewAsFan";
import { AdminMenu } from "./topbar/AdminMenu";
import { NotificationBell, NotificationBellFallback } from "./topbar/NotificationBell";
import { ProfileChipSkeleton } from "./topbar/ProfileChipSkeleton";
import { ProfileMenu } from "./topbar/ProfileMenu";
import { FavoritesSkeleton, SidebarFavorites } from "./sidebar/SidebarFavorites";
import {
  BarProfileLink,
  BarProfileLinkSkeleton,
  MenuAvatar,
  MenuAvatarSkeleton,
  MenuName,
  MenuNameSkeleton,
  MenuProfileRow,
  MenuRowSkeleton,
  MobileAdminRows,
} from "./mobile/MobileViewer";

/**
 * The app shell's viewer slots. The static HTML is the same for every visitor: each slot renders
 * a skeleton of its final size until the viewer is known (`ViewerProvider`: the browser tier's kept
 * copy before the first paint after hydration, else `loadViewerAction`, asked only when the hint
 * says signed in), then the viewer's own UI. While a kept copy is on its way the skeleton keeps
 * its box but is invisible (`Pending`), so a reload shows no skeleton. A signed-out visitor never
 * sees these: the signed-in chrome they sit in is hidden by the hint before first paint, and
 * nothing is asked (docs/playbooks/caching.md §3, "browser tier").
 */

/** A slot's skeleton, invisible (same box) while `html[data-viewer-kept]` says the kept copy will
 *  draw it (`KEPT_VIEWER_SCRIPT`). */
function Pending({ children }: { children: ReactNode }) {
  return <div className="contents [html[data-viewer-kept]_&]:invisible">{children}</div>;
}

export function ViewAsFanSlot() {
  const { viewer } = useViewer();
  return viewer ? <ViewAsFanBanner initial={viewer.viewAsFan} /> : null;
}

export function AdminMenuSlot() {
  const { viewer } = useViewer();
  if (!viewer?.isAdmin) return null;
  return (
    <HideInFanView initial={viewer.viewAsFan}>
      <AdminMenu />
    </HideInFanView>
  );
}

export function NotificationBellSlot() {
  const { status, viewer } = useViewer();
  if (status === "pending") return <NotificationBellFallback />;
  return viewer?.supabaseUserId ? <NotificationBell supabaseUserId={viewer.supabaseUserId} unread={viewer.unread} /> : null;
}

export function ProfileMenuSlot() {
  const { status, viewer } = useViewer();
  if (status === "pending") return <Pending><ProfileChipSkeleton /></Pending>;
  return viewer ? <ProfileMenu display={viewer.display} /> : null;
}

export function SidebarFavoritesSlot() {
  const { status, viewer } = useViewer();
  if (status === "pending") return <Pending><FavoritesSkeleton /></Pending>;
  if (!viewer) return null;
  return (
    <Suspense fallback={<FavoritesSkeleton />}>
      <SidebarFavorites favorites={viewer.favorites} />
    </Suspense>
  );
}

export function BarProfileLinkSlot() {
  const { status, viewer } = useViewer();
  if (status === "pending") return <Pending><BarProfileLinkSkeleton /></Pending>;
  return viewer ? <BarProfileLink display={viewer.display} /> : null;
}

export function MenuAvatarSlot() {
  const { status, viewer } = useViewer();
  if (status === "pending") return <Pending><MenuAvatarSkeleton /></Pending>;
  return viewer ? <MenuAvatar display={viewer.display} /> : null;
}

export function MenuNameSlot() {
  const { status, viewer } = useViewer();
  if (status === "pending") return <Pending><MenuNameSkeleton /></Pending>;
  return viewer ? <MenuName display={viewer.display} /> : null;
}

export function MenuProfileRowSlot({ className }: { className: string }) {
  const { status, viewer } = useViewer();
  if (status === "pending") return <Pending><MenuRowSkeleton /></Pending>;
  return viewer ? <MenuProfileRow display={viewer.display} className={className} /> : null;
}

export function MobileAdminRowsSlot({ rowClassName }: { rowClassName: string }) {
  const { viewer } = useViewer();
  return viewer?.isAdmin ? <MobileAdminRows viewAsFan={viewer.viewAsFan} rowClassName={rowClassName} /> : null;
}
