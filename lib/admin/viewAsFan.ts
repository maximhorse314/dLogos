import { useSyncExternalStore } from "react";
import { VIEW_AS_FAN_COOKIE, VIEW_AS_FAN_COOKIE_RE } from "./viewAsFanCookie";

/**
 * "View as a fan": an admin sees a page the way a fan does, with every admin
 * control hidden, until they leave the mode from the banner at the top.
 *
 * The mode lives in a cookie, not only in localStorage, because some admin
 * furniture renders on the server (the nomination page decides `ssrIsAdmin`
 * from the signed cookie; the App shell paints its admin chrome and exit banner
 * from it). The server reads the same cookie (`./viewAsFanCookie`), so the first
 * paint already matches the mode instead of flashing the controls. A
 * localStorage mirror exists only so other open tabs hear the change through
 * the `storage` event.
 *
 * This is presentation, never access: the admin routes and the admin hub keep
 * checking the real email, so an admin in fan view can still reach /admin.
 */
export { VIEW_AS_FAN_COOKIE, VIEW_AS_FAN_COPY, viewAsFanFromCookies } from "./viewAsFanCookie";
const STORAGE_KEY = "dlogos:view-as-fan";
/** Long enough to outlast a working session; the banner is the way out. */
const MAX_AGE_S = 60 * 60 * 24 * 30;

const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

function onStorage(event: StorageEvent) {
  if (event.key === STORAGE_KEY) emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1 && typeof window !== "undefined") window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && typeof window !== "undefined") window.removeEventListener("storage", onStorage);
  };
}

export function readViewAsFan(): boolean {
  if (typeof document === "undefined") return false;
  return VIEW_AS_FAN_COOKIE_RE.test(document.cookie);
}

export function setViewAsFan(on: boolean): void {
  if (typeof document === "undefined") return;
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = on
    ? `${VIEW_AS_FAN_COOKIE}=1; path=/; SameSite=Lax; Max-Age=${MAX_AGE_S}${secure}`
    : `${VIEW_AS_FAN_COOKIE}=; path=/; SameSite=Lax; Max-Age=0${secure}`;
  try {
    if (on) window.localStorage.setItem(STORAGE_KEY, "1");
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* private window: this tab still switches; others catch up on reload */
  }
  emit();
}

/**
 * False on the server and during hydration; the server paints from the cookie itself.
 * A Server Component that read the cookie passes what it read as `serverValue`, so
 * its island hydrates to the same answer instead of flashing the other one.
 */
export function useViewAsFan(serverValue = false): boolean {
  return useSyncExternalStore(subscribe, readViewAsFan, () => serverValue);
}
