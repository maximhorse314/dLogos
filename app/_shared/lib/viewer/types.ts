import type { SidebarFavorite, SidebarFavoritesAnswer } from "./favorites";
import type { ViewerDisplay } from "./reads";

/** `loadViewerAction`'s answer (one call per page load). */
export type ShellViewer =
  | { signedIn: false }
  | (Omit<SignedInViewer, "favorites"> & {
      favorites: Promise<SidebarFavoritesAnswer>;
      /** Seconds the identity has left: a hint the browser repairs lives this long, never longer. */
      sessionSecondsLeft: number;
    });

/** What the shell knows about the viewer (`ViewerProvider`): the kept copy until the answer, then
 *  the answer, its favourites resolved against the kept copy. */
export interface SignedInViewer {
  signedIn: true;
  profileId: string;
  isAdmin: boolean;
  /** "View as a fan" is on (lib/admin/viewAsFan). */
  viewAsFan: boolean;
  display: ViewerDisplay;
  /** Notifications are addressed to `auth.users.id`; null for a viewer without one (no bell). */
  supabaseUserId: string | null;
  unread: number;
  /** The rows at once (the browser tier's kept copy, or a patch), or a promise that streams after
   *  the rest of the answer (the sidebar's slowest read). */
  favorites: SidebarFavorite[] | Promise<SidebarFavorite[]>;
}

/** `pending` until the action answers; then the session's answer. */
export type ViewerStatus = "pending" | "in" | "out";
