import { useEffect, useState } from "react";

/** The signed-in fan's access token once known, or null (no session): the pledge reads' key. */
export function useOptionalAccessToken() {
  const [accessToken, setAccessToken] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    import("@/utils/auth")
      .then(({ getFEAccessToken }) => getFEAccessToken())
      .then((token) => {
        if (!cancelled) setAccessToken(token);
      })
      .catch(() => {
        // No token means no request: the query stays disabled and the surface renders its
        // signed-out state rather than a failed fetch.
        if (!cancelled) setAccessToken(null);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return accessToken;
}
