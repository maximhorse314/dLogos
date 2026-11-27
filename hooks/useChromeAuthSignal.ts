import { useEffect, useState } from "react";
import { useAuthState } from "@/hooks/useAuthState";
import { useNominateFlowOpen } from "@/components/nominate/flowOpen";

/**
 * The signed-in signal that chrome forks on: "/" (landing vs dashboard),
 * AppLayout (delphi Nav vs TopNavbar) and AppShell (shell or not).
 *
 * Cookie-derived first (`initialAuthSignal`, injected app-wide by
 * MyApp.getInitialProps), so the server render and the first client render
 * agree, then the live `useAuthState` value once it has loaded. Gated on
 * `isLoaded` so it never syncs to useAuthState's initial `false` before that
 * has read localStorage.
 *
 * HELD WHILE A NOMINATE FLOW IS OPEN. Email sign-in happens in place and the
 * flow replays the vote from memory once the fan is signed in; swapping the
 * tree at that moment unmounts whatever owns the modal (the landing's hero, the
 * delphi Nav) and drops the fan on the dashboard mid-flow. The swap applies
 * when the flow closes instead.
 */
export function useChromeAuthSignal(initialAuthSignal: boolean): boolean {
  const { userSignedIn, isLoaded } = useAuthState();
  const flowOpen = useNominateFlowOpen();
  const [signedIn, setSignedIn] = useState(initialAuthSignal);
  useEffect(() => {
    if (!isLoaded || flowOpen) return;
    setSignedIn(userSignedIn);
  }, [userSignedIn, isLoaded, flowOpen]);
  return signedIn;
}
