/**
 * The readable layout hint that rides beside the HttpOnly identity cookie. It says only whether a
 * session exists, so the static app shell can show the right chrome before first paint. Never a
 * security check (docs/playbooks/caching.md §3, docs/features/auth/playbook.md).
 */
export const AUTH_HINT_COOKIE = "dlogos_signed_in";

/** The session's lifetime, in seconds: the identity cookie's (utils/serverIdentity.ts) and its token's. */
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;

/** The hint's lifetime is the identity's, the same constant: a hint never outlives its session by
 *  expiry. Only the server writes a signed-in hint, beside the identity cookie; the browser writes
 *  one only after the session answers, for the time the identity has left (`ViewerProvider`). */
export const AUTH_HINT_MAX_AGE = SESSION_MAX_AGE_SECONDS;

/** Runs in `<head>` before first paint: `html[data-auth]` from the hint cookie. */
export const AUTH_HINT_SCRIPT = `(function(){try{var d=document.documentElement;d.setAttribute("data-auth",/(?:^|; )${AUTH_HINT_COOKIE}=1(?:;|$)/.test(document.cookie)?"in":"out")}catch(e){}})()`;

/** The tab's last `/` → `/home` hop (`HOME_REDIRECT_SCRIPT`), in sessionStorage. */
export const HOME_REDIRECT_KEY = "dlogos_home_redirect";

/** A second hop within this window is skipped: the loop guard's backstop (the first is /home clearing a stale hint). */
export const HOME_REDIRECT_WINDOW_MS = 10_000;

/**
 * Runs on `/` as the landing's first node: a visitor the hint says is signed in goes to `/home`
 * (query and hash kept) before the landing renders. `/home` clears a hint whose session is gone and
 * sends the visitor back (`SignedOutHome`), so a stale hint costs one round trip, never a loop; a
 * second hop in the same tab within `HOME_REDIRECT_WINDOW_MS` is skipped as a backstop.
 */
export const HOME_REDIRECT_SCRIPT = `(function(){try{if(!/(?:^|; )${AUTH_HINT_COOKIE}=1(?:;|$)/.test(document.cookie))return;var n=Date.now();try{var s=window.sessionStorage;if(n-(+s.getItem("${HOME_REDIRECT_KEY}")||0)<${HOME_REDIRECT_WINDOW_MS})return;s.setItem("${HOME_REDIRECT_KEY}",String(n))}catch(e){}location.replace("/home"+location.search+location.hash)}catch(e){}})()`;

/**
 * Runs on `/home` and `/notifications` as their first node: a visitor the hint says is signed out goes
 * to the landing before the page's skeletons paint (both pages are the signed-in fan's only). A stale signed-in hint
 * is the dashboard's to clear: its viewer hole finds no session, clears the hint and sends the visitor
 * to `/` (`SignedOutHome`), so the landing does not send them back.
 */
export const SIGNED_OUT_HOME_SCRIPT = `(function(){try{if(/(?:^|; )${AUTH_HINT_COOKIE}=1(?:;|$)/.test(document.cookie))return;location.replace("/")}catch(e){}})()`;

/** Runs right after next-themes' own script: a signed-out visitor is pinned to light. The inline
 *  form of `pinSignedOutLight`; change both together. */
export const SIGNED_OUT_LIGHT_SCRIPT = "(function(){try{var d=document.documentElement;if(d.getAttribute(\"data-auth\")!==\"in\"){d.classList.remove(\"dark\");d.classList.add(\"light\");d.style.colorScheme=\"light\"}}catch(e){}})()";

/** In the browser, after hydration: `SIGNED_OUT_LIGHT_SCRIPT`'s pin (`useSignedOutLightTheme`). */
export function pinSignedOutLight(): void {
  const d = document.documentElement;
  if (d.getAttribute("data-auth") === "in") return;
  d.classList.remove("dark");
  d.classList.add("light");
  d.style.colorScheme = "light";
}

/** In the browser: whether the hint says signed in. */
export function readAuthHint(): boolean {
  return new RegExp(`(?:^|; )${AUTH_HINT_COOKIE}=1(?:;|$)`).test(document.cookie);
}

export function authHintCookie(signedIn: boolean): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return signedIn
    ? `${AUTH_HINT_COOKIE}=1; Path=/; SameSite=Lax; Max-Age=${AUTH_HINT_MAX_AGE}${secure}`
    : `${AUTH_HINT_COOKIE}=; Path=/; SameSite=Lax; Max-Age=0${secure}`;
}
