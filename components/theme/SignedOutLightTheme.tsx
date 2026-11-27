import { ThemeProvider } from "next-themes";
import type { ReactNode } from "react";
import { useAuthState } from "@/hooks/useAuthState";
import { useBrand } from "@/contexts/BrandContext";

/**
 * The app's ThemeProvider. Light is the default everywhere, and a signed-out
 * visitor gets light with no way to leave it.
 *
 * Two separate things, both deliberate:
 *
 *  - `defaultTheme` is light. It used to be dark, which is what put every
 *    public surface — the landing, /explore, /podcasts, /speakers, a
 *    nomination page opened from a share link — into dark for someone who had
 *    never expressed a preference.
 *  - `forcedTheme` pins signed-out visitors there, so no stale stored value
 *    from an earlier session puts a first impression back into dark.
 *
 * Dark is not gone: it is a choice a signed-in visitor makes, and the toggle
 * comes back the moment we know there is a session. `forcedTheme` is then
 * `undefined` rather than "light", so their stored choice is honoured.
 *
 * The auth signal follows the pattern AppShell and AppLayout already use, and
 * for the same reason: `/` is CDN-cached (s-maxage=300), so the server cannot
 * fork on a session without pinning one visitor's variant into the cache. It
 * renders from the `dlogos_signed_in` cookie, then re-syncs from the live auth
 * state once that has loaded — a mismatched cache hit corrects on the client.
 */
export function SignedOutLightTheme({
  initialAuthSignal,
  children,
}: {
  initialAuthSignal: boolean;
  children: ReactNode;
}) {
  const { userSignedIn, isLoaded } = useAuthState();
  const brand = useBrand();
  const signedIn = isLoaded ? userSignedIn : initialAuthSignal;

  // Podcast Shaper is a dark brand — its own `forceDarkMode` outranks this,
  // or the rule would repaint someone else's product. dLogos is the only
  // brand this applies to today.
  const forceLight = !signedIn && !brand.forceDarkMode;

  return (
    <ThemeProvider
      attribute="class"
      defaultTheme="light"
      // undefined, not "light": a signed-in visitor keeps whatever they chose.
      forcedTheme={forceLight ? "light" : undefined}
      disableTransitionOnChange
    >
      {children}
    </ThemeProvider>
  );
}
