"use client";

import { useCallback, useSyncExternalStore } from "react";
import { useTheme } from "next-themes";

/**
 * Which theme a fan wants their share cards in: light or dark.
 *
 * One choice for the whole tab, shared live by every deck that draws cards (the
 * Rally deck, the Spin deck, the page share carousels), so picking dark on one
 * shows dark on the next. Until the fan picks, the cards follow the site theme;
 * once they pick, the pick holds for the session even if the site theme moves.
 *
 * Only the picture on screen and the file a fan saves follow this. The stored
 * link-preview cards (og:image and its ?t= variants) stay light by design.
 */

export type CardTheme = "light" | "dark";

export const CARD_THEME_KEY = "dlogos:share-card-theme";

const listeners = new Set<() => void>();
let loaded = false;
let choice: CardTheme | null = null;

function parse(value: string | null): CardTheme | null {
  return value === "light" || value === "dark" ? value : null;
}

/** The fan's pick this session, or null when they have not picked. Never throws: private mode can refuse storage. */
export function readCardThemeChoice(): CardTheme | null {
  if (!loaded) {
    loaded = true;
    try {
      choice = parse(window.sessionStorage.getItem(CARD_THEME_KEY));
    } catch {
      choice = null;
    }
  }
  return choice;
}

export function writeCardThemeChoice(theme: CardTheme): void {
  choice = theme;
  loaded = true;
  try {
    window.sessionStorage.setItem(CARD_THEME_KEY, theme);
  } catch {
    // The pick still holds for this page; it just will not survive a reload.
  }
  listeners.forEach((fn) => fn());
}

/** For tests: forget the in-memory pick so the next read goes back to storage. */
export function resetCardThemeChoiceForTests(): void {
  loaded = false;
  choice = null;
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

/** The pick if there is one, else the site theme. Pure, so it is tested on its own. */
export function effectiveCardTheme(picked: CardTheme | null, siteTheme: string | undefined): CardTheme {
  if (picked) return picked;
  return siteTheme === "dark" ? "dark" : "light";
}

const noopSubscribe = () => () => {};

export function useCardTheme(): { theme: CardTheme; choose: (theme: CardTheme) => void } {
  const { resolvedTheme } = useTheme();
  // Both inputs live on the device, so the server and the hydration render read neither and draw
  // light; the real theme lands on the render right after. The pick is sessionStorage; the site
  // theme is next-themes, which reads localStorage (`theme`) during the browser's first render.
  const picked = useSyncExternalStore(subscribe, readCardThemeChoice, () => null);
  const hydrated = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const choose = useCallback((theme: CardTheme) => writeCardThemeChoice(theme), []);
  return { theme: effectiveCardTheme(picked, hydrated ? resolvedTheme : undefined), choose };
}
