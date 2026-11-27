/**
 * When onboarding opens in the App Router. One URL param and one per-tab record:
 *
 * - `?auth=<method>` on a URL is the trigger: an `(app)` page that carries it
 *   opens onboarding over itself (`OnboardingLauncher`, mounted by `AppShell`),
 *   and it stays on the URL until the fan finishes or closes, so a refresh
 *   cannot skip it. The X / Google callbacks hand it back on their return URL;
 *   the nominate flow keeps it in its URL state and puts it on every exit
 *   (`app/(standalone)/nominate/_lib/state.ts`).
 * - The pending record (sessionStorage, per tab) carries a sign-up across
 *   navigations no link can carry it on: the browser's Back button out of the
 *   nominate flow, a hard-coded link, a page that strips it (`/spin`). The
 *   launcher puts it back on the URL when it opens.
 *
 * `(standalone)` pages never open onboarding: a sign-up there waits for the
 * first `(app)` page. Closing or finishing clears both, and marks the account
 * onboarded in this browser (localStorage), so a second tab still carrying the
 * param (the flow's "See news on your nomination" opens one) does not open it again.
 *
 * Writers: `SignInDialog` and the pledge step (a new email account), the
 * X / Google callbacks (`?auth=x|google`).
 */

export type OnboardingMethod = "email" | "x" | "google";

/** The URL param that opens onboarding. */
export const AUTH_PARAM = "auth";

/** Fired when a sign-in on the current page asks for onboarding. */
export const ONBOARDING_REQUEST_EVENT = "dlogos:onboarding-request";

/** Fired to open onboarding at a step (`openOnboardingAt`): the sidebar's Add favorites, the favorites prompt. */
export const OPEN_ONBOARDING_EVENT = "open_onboarding_flow";

/**
 * What the flow is opened for. `onboarding`: the whole of it, ending on the swipe deck (a sign-up, `/start`,
 * the favorites prompt). `favorites`: just the two pickers, podcasts then speakers, then Done (the sidebar's
 * "+", nominate's Favorites tab, the live panel's "Pick favorites"): picking favorites, not nominations.
 */
export type FlowPurpose = "onboarding" | "favorites";

/** What `openOnboardingAt` asks for. */
export interface OpenRequest {
  step: number;
  purpose: FlowPurpose;
}

/** A request someone made and no launcher has taken yet. */
let requested: OpenRequest | null = null;

/**
 * Opens onboarding at `step` over the page. The request is also kept until a launcher takes it
 * (`takeOpenRequest`): the launcher hydrates in its own boundary, so a button elsewhere on the page can be
 * clicked before it listens, and the event alone would be lost.
 */
export function openOnboardingAt(step: number, purpose: FlowPurpose = "onboarding"): void {
  requested = { step, purpose };
  window.dispatchEvent(new CustomEvent<OpenRequest>(OPEN_ONBOARDING_EVENT, { detail: { step, purpose } }));
}

/** The sidebar's "+": the podcast and speaker pickers, then Done. */
export function openFavoritesPicker(): void {
  openOnboardingAt(2, "favorites");
}

/** The request made and not yet taken, once: taking it clears it. */
export function takeOpenRequest(): OpenRequest | null {
  const request = requested;
  requested = null;
  return request;
}

const KEY = "dlogos_onboarding_pending";
/** A sign-up an hour ago is not a reason to interrupt this page. */
const MAX_AGE_MS = 60 * 60 * 1000;
const METHODS: readonly OnboardingMethod[] = ["email", "x", "google"];

/** The sign-up method a param value names, or null. */
export function asOnboardingMethod(value: unknown): OnboardingMethod | null {
  return typeof value === "string" && (METHODS as readonly string[]).includes(value) ? (value as OnboardingMethod) : null;
}

/** `href` (a same-site path) with `?auth=<method>` set; unchanged when there is no method. */
export function withOnboarding(href: string, method: OnboardingMethod | null): string {
  if (!method) return href;
  const url = new URL(href, "http://x");
  url.searchParams.set(AUTH_PARAM, method);
  return url.pathname + url.search + url.hash;
}

/** Records a sign-up for this tab without announcing it. */
export function rememberOnboarding(method: OnboardingMethod): void {
  try {
    sessionStorage.setItem(KEY, JSON.stringify({ method, at: Date.now() }));
  } catch {
    // Storage blocked: the URL param still carries it where a link can.
  }
}

/** Records a sign-up and tells the current page. */
export function requestOnboarding(method: OnboardingMethod): void {
  rememberOnboarding(method);
  window.dispatchEvent(new Event(ONBOARDING_REQUEST_EVENT));
}

export function pendingOnboarding(): OnboardingMethod | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const { method, at } = JSON.parse(raw) as { method?: unknown; at?: unknown };
    const known = asOnboardingMethod(method);
    if (known && typeof at === "number" && Date.now() - at < MAX_AGE_MS) return known;
    sessionStorage.removeItem(KEY);
  } catch {
    // Unreadable is the same as none.
  }
  return null;
}

export function clearOnboarding(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Nothing to clear.
  }
}

const ONBOARDED_KEY = "dlogos_onboarded";

function onboardedIds(): string[] {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(ONBOARDED_KEY) ?? "[]");
    return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

/** This account already finished or closed onboarding in this browser. */
export function wasOnboarded(profileId: string): boolean {
  return onboardedIds().includes(profileId);
}

export function markOnboarded(profileId: string): void {
  try {
    const ids = onboardedIds().filter((id) => id !== profileId);
    localStorage.setItem(ONBOARDED_KEY, JSON.stringify([...ids, profileId].slice(-20)));
  } catch {
    // Storage blocked: the worst case is onboarding once more in another tab.
  }
}

/**
 * For a `(standalone)` page whose own URL state would drop it (`/spin`, `/swipe`):
 * moves a callback's `?auth=<method>` into the pending record and takes it off the URL.
 */
export function adoptAuthParam(): void {
  const url = new URL(window.location.href);
  const value = url.searchParams.get(AUTH_PARAM);
  if (value === null) return;
  url.searchParams.delete(AUTH_PARAM);
  window.history.replaceState(null, "", url);
  const method = asOnboardingMethod(value);
  if (method) rememberOnboarding(method);
}
