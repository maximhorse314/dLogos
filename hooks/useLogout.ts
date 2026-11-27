import { clearUserData } from "@/utils/userStorage";
import { frontendAuthService } from "@/services/frontendAuthService";
import { signOut } from "@/app/_shared/auth/actions";
import { useRouter } from "next/router";
import { clearCustomSession } from "@/utils/userStorage";

const PROTECTED_ROUTE_PATTERNS = [
  /^\/petitions\/new/,
  /^\/petitions\/[^/]+\/edit/,
  /^\/petitions\/[^/]+\/schedule/,
  /^\/admin/,
];

const isProtectedRoute = (pathname: string): boolean => {
  return PROTECTED_ROUTE_PATTERNS.some((pattern) => pattern.test(pathname));
};

/**
 * Hook for handling user logout
 * Clears local storage and signs out from Supabase
 * Keeps user on current page unless it requires authentication
 */
export const useLogout = () => {
  const router = useRouter();

  return async () => {
    const currentPath = router.asPath;

    clearUserData();
    clearCustomSession();

    // Clear server-side identity cookie. Best-effort.
    try {
      await signOut();
    } catch {
      // ignore — local state is already cleared
    }

    await frontendAuthService.signOut();

    if (isProtectedRoute(currentPath)) {
      router.push("/");
    }
  };
};
