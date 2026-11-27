import { clearCustomSession, clearUserData } from "@/utils/userStorage";
import { frontendAuthService } from "@/services/frontendAuthService";
import { signOut } from "@/app/_shared/auth/actions";
import { forgetKeptViewer } from "@/app/_shared/islands/viewer/keptViewer";

/**
 * `hooks/useLogout`'s steps, minus its `next/router` redirect: clear the same
 * localStorage keys and the browser tier's kept viewer, the `signOut` action (clears the `dlogos_user`
 * identity cookie the server chrome reads), sign out of Supabase. The caller
 * then `router.refresh()`es. useLogout's "leave a protected route" push is not
 * carried over: no App Router route matches its patterns (/admin, petition
 * editing). Loaded on the click, so none of this is in the bar's chunk.
 */
export async function signOutViewer(): Promise<void> {
  clearUserData();
  clearCustomSession();
  forgetKeptViewer();

  try {
    await signOut();
  } catch {
    // Best-effort, as in useLogout — local state is already cleared.
  }

  try {
    await frontendAuthService.signOut();
  } catch (error) {
    console.error("[shell] supabase sign-out failed", error);
  }
}
