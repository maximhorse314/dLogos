import { useEffect, useState } from "react";

/**
 * Whether a media query matches, kept current. Null until mounted: the server does not know the viewport, so a
 * caller that renders by breakpoint renders nothing until it does (never a guess the client then has to undo).
 */
export function useMediaQuery(query: string): boolean | null {
  const [matches, setMatches] = useState<boolean | null>(null);
  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return undefined;
    const mql = window.matchMedia(query);
    const update = () => setMatches(mql.matches);
    update();
    mql.addEventListener("change", update);
    return () => mql.removeEventListener("change", update);
  }, [query]);
  return matches;
}
