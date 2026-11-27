"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import type { StepId } from "@/app/_shared/onboarding/OnboardingFlow";
import {
  AUTH_PARAM,
  ONBOARDING_REQUEST_EVENT,
  OPEN_ONBOARDING_EVENT,
  asOnboardingMethod,
  clearOnboarding,
  markOnboarded,
  pendingOnboarding,
  rememberOnboarding,
  takeOpenRequest,
  wasOnboarded,
  type FlowPurpose,
  type OnboardingMethod,
  type OpenRequest,
} from "@/app/_shared/onboarding/trigger";
import { getUserInfo } from "@/utils/userStorage";

// ~2k lines + the search fields/the aha deck/framer-motion: fetched when
// onboarding opens, never with the shell.
const OnboardingHost = dynamic(() => import("./OnboardingHost").then((m) => m.OnboardingHost), {
  ssr: false,
  loading: () => null,
});

type Opening = { method: OnboardingMethod | null; initialStep: StepId; purpose: FlowPurpose };

/** Sets or removes `?auth=` on the current history entry, without a server round trip. */
function setAuthParam(method: OnboardingMethod | null) {
  const url = new URL(window.location.href);
  if (url.searchParams.get(AUTH_PARAM) === method) return;
  if (method) url.searchParams.set(AUTH_PARAM, method);
  else url.searchParams.delete(AUTH_PARAM);
  window.history.replaceState(null, "", url);
}

/**
 * Opens onboarding over the page, on every `(app)` page: `AppShell` mounts it
 * once, outside the signed-in/out fork, so it outlives the refresh a sign-in
 * triggers and a page the server drew signed-out before the identity cookie
 * landed.
 *
 * - A sign-up (`onboarding/trigger`): `?auth=<method>` on the URL, or the tab's
 *   pending record (Back out of the nominate flow), checked on every
 *   navigation and whenever a sign-in on this page asks. The method stays on
 *   the URL while the flow is open, so a refresh reopens it; finishing or
 *   closing takes it off and leaves the fan on this page.
 * - `openOnboardingAt` (the sidebar's "Add favorites", the favorites prompt), at its step and for its
 *   purpose (the "+" opens just the favorites pickers): on its event, or on mount for one made before
 *   this listened.
 *
 * A sign-up opens it once per account per browser (`markOnboarded`), so the
 * flow's new-tab exit and its other exits don't both show it.
 *
 * Only this file ships with the shell; the flow loads when it opens.
 */
export function OnboardingLauncher() {
  const [opening, setOpening] = useState<Opening | null>(null);
  const pathname = usePathname();
  const searchParams = useSearchParams();

  useEffect(() => {
    const check = () => {
      const fromUrl = asOnboardingMethod(new URL(window.location.href).searchParams.get(AUTH_PARAM));
      const method = fromUrl ?? pendingOnboarding();
      const user = getUserInfo();
      // Onboarding writes to the fan's profile: with no session there is no one to onboard.
      // Once per account per browser: a second tab carrying the param stays shut.
      if (!method || !user || wasOnboarded(user.id)) {
        clearOnboarding();
        return setAuthParam(null);
      }
      rememberOnboarding(method);
      setAuthParam(method);
      setOpening((cur) => cur ?? { method, initialStep: 0, purpose: "onboarding" });
    };
    check();
    window.addEventListener(ONBOARDING_REQUEST_EVENT, check);
    return () => window.removeEventListener(ONBOARDING_REQUEST_EVENT, check);
  }, [pathname, searchParams]);

  useEffect(() => {
    const openAt = (step: StepId, purpose: FlowPurpose) => setOpening((cur) => cur ?? { method: null, initialStep: step, purpose });
    const onOpen = (event: Event) => {
      takeOpenRequest();
      const detail = (event as CustomEvent<Partial<OpenRequest>>).detail;
      openAt((detail?.step as StepId | undefined) ?? 2, detail?.purpose ?? "onboarding");
    };
    // Asked for while this was still hydrating: the event went by unheard.
    const early = takeOpenRequest();
    if (early !== null) openAt(early.step as StepId, early.purpose);
    window.addEventListener(OPEN_ONBOARDING_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_ONBOARDING_EVENT, onOpen);
  }, []);

  if (!opening) return null;
  return (
    <OnboardingHost
      {...opening}
      onDone={() => {
        const user = getUserInfo();
        if (opening.method && user) markOnboarded(user.id);
        clearOnboarding();
        setAuthParam(null);
        setOpening(null);
      }}
    />
  );
}
