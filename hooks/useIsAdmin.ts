import { useAuthState } from "@/hooks/useAuthState";
import { useViewAsFan } from "@/lib/admin/viewAsFan";
import { isDLogosEmail } from "@/utils/utils";

/**
 * Whether to show admin controls to the current user.
 *
 * Admin users are identified by an @dlogos.xyz email. An admin who switched to
 * "View as a fan" gets `isAdmin: false` (no controls) and `isRealAdmin: true`,
 * which is what the exit banner and the admin routes read. Gate CONTROLS on
 * `isAdmin`; gate ACCESS on `isRealAdmin` (or the server's own check).
 */
export function useIsAdmin(): { isAdmin: boolean; isRealAdmin: boolean; isLoaded: boolean } {
  const { userInfo, isLoaded } = useAuthState();
  const viewingAsFan = useViewAsFan();
  const isRealAdmin = isDLogosEmail(userInfo?.email);

  return { isAdmin: isRealAdmin && !viewingAsFan, isRealAdmin, isLoaded };
}
