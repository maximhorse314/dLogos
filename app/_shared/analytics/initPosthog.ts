import { getUserInfo } from "@/utils/userStorage";

type PostHog = typeof import("posthog-js").default;

let started: Promise<PostHog | null> | null = null;

/**
 * THE App Router PostHog init: lazy (the SDK stays out of first-load JS; so does
 * `utils/analytics`, which imports it statically), once per page load however
 * many providers ask.
 *
 * `loaded` is what makes custom events work at all: `captureEvent` holds every
 * event until `releaseEventsHeldUntilReady()` runs, and `pages/_app.tsx` was its
 * only caller. Session recording follows the stored user (test users are
 * excluded), as `_app` does.
 */
export function initPosthog(): Promise<PostHog | null> {
  // No project key (a local or preview environment without analytics): nothing to start.
  if (!process.env.NEXT_PUBLIC_POSTHOG_KEY) return Promise.resolve(null);
  started ??= Promise.all([import("posthog-js"), import("@/utils/analytics")])
    .then(([{ default: ph }, analytics]) => {
      ph.init(process.env.NEXT_PUBLIC_POSTHOG_KEY as string, {
        api_host: "https://us.i.posthog.com",
        person_profiles: "always",
        autocapture: true,
        loaded: () => {
          analytics.releaseEventsHeldUntilReady();
          const email = getUserInfo()?.email;
          if (email) analytics.configureSessionRecording(email);
        },
      });
      return ph;
    })
    .catch(() => null); // Analytics never breaks the page.
  return started;
}
