
/**
 * Opens OnboardingFlow for a just-created email OTP user. Adds `?auth=email`
 * to the current route (OnboardingFlow's post-auth gate requires it) and
 * dispatches `trigger_onboarding_check`, since a shallow route change doesn't
 * always trigger the effect that reads it. Call this from wherever an OTP
 * sign-in completes with `isNewUser: true` - the OAuth callbacks already set
 * `?auth` themselves and don't need this (see components/auth/OnboardingFlow.tsx).
 */
export function triggerOnboardingForNewUser(router: { replace: (href: string) => unknown }): void {
  const url = new URL(window.location.href);
  url.searchParams.set("auth", "email");
  router.replace(`${url.pathname}${url.search}${url.hash}`);
  setTimeout(() => {
    window.dispatchEvent(new Event("trigger_onboarding_check"));
  }, 100);
}
