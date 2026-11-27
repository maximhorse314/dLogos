"use client";

import { refreshPage } from "@/app/_shared/lib/viewer/refresh";
import { FAVORITES_CHANGED_EVENT } from "@/constants/favoritesEvents";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { scrollBackTo } from "../primitives/delegated";
import { patchSidebarFavorites, readSidebarPatch } from "./viewer/keptViewer";
import type { PageActionResult } from "../lib/actionResult";

/**
 * THE ONE DELEGATED CLICK LISTENER every App Router page's `ActionHost` is built on.
 *
 * Secondary controls are plain server markup tagged with a `data-*` attribute
 * (`primitives/delegated.ts`); none of them hydrate. This hook listens once at
 * the document and:
 *
 * - `data-share="<platform>"` + `data-share-spec` → the share chokepoint's
 *   `runShare` (`hooks/useShare.ts`): same intent / copy / native sheet, same
 *   `share_v1:*` event. Warmed on idle so a popup stays inside the gesture
 *   window. A copy flips `data-copied` for 2s (the markup styles it).
 * - `data-dialog="<name>"` → the page's dialog of that name, with the
 *   element's `data-*` as its data.
 * - `data-action="<name>"` → the page's Server Action with the element's
 *   `data-*` payload; `data-pending` while it runs, then its toast, its auth
 *   prompt or follow-up dialog, and `refreshPage(router)`. The action captures
 *   itself on the server (rule 13); nothing is captured here. A favourite star's
 *   `data-sidebar-favorite` patches the sidebar before the write (optimistic) and
 *   the write's settle reads the lists again (reconcile, a failure included).
 * - scroll-snap carousel arrows / dots, and "Show less" labels that scroll
 *   back (`label[data-collapse-scroll]`).
 *
 * What differs per page — its dialogs, its actions, its own click kinds — comes
 * in as options.
 */

const loadShare = () => import("@/hooks/useShare");

export interface DelegatedClicksOptions {
  runAction: (
    name: string,
    payload: Record<string, string>,
  ) => Promise<PageActionResult>;
  hasDialog: (name: string) => boolean;
  /** The page's own click kinds, tried first; return true when the click is handled. */
  onClick?: (target: Element, event: MouseEvent) => boolean;
  /** Extra fields merged into every action's payload. */
  actionPayload?: () => Record<string, string>;
  /** Signed out where the original opens its sign-in dialog (`retry` re-runs the action,
   *  for a prompt that asks for it). Without it the message is toasted. */
  onAuthPrompt?: (
    prompt: NonNullable<PageActionResult["authPrompt"]>,
    retry: () => void,
  ) => void;
}

export type OpenDialog = { name: string; data: Record<string, string> };

/** Arrows/dots of a scroll-snap carousel: step by one slide width (or, on a
 *  `data-carousel-viewport` track — the browse shelves — by most of the
 *  viewport), or jump to a slide. */
function stepCarousel(el: HTMLElement) {
  const track = el
    .closest("[data-carousel]")
    ?.querySelector<HTMLElement>("[data-carousel-track]");
  if (!track) return;
  if (track.hasAttribute("data-carousel-viewport")) {
    track.scrollBy({
      left: Number(el.dataset.carouselStep) * track.clientWidth * 0.8,
      behavior: "smooth",
    });
    return;
  }
  const slide = track.querySelector<HTMLElement>("[role=group]");
  if (!slide) return;
  const width = slide.offsetWidth;
  if (el.dataset.carouselTo !== undefined) {
    track.scrollTo({
      left: Number(el.dataset.carouselTo) * width,
      behavior: "smooth",
    });
  } else {
    track.scrollBy({
      left: Number(el.dataset.carouselStep) * width,
      behavior: "smooth",
    });
  }
}

/** Embla's canScrollPrev/canScrollNext, from the scroll position. */
function syncCarouselArrows(event: Event) {
  const track = event.target as HTMLElement | null;
  if (
    !(track instanceof HTMLElement) ||
    !track.hasAttribute("data-carousel-track")
  )
    return;
  const root = track.closest("[data-carousel]");
  const atStart = track.scrollLeft <= 1;
  const atEnd = track.scrollLeft + track.clientWidth >= track.scrollWidth - 1;
  root
    ?.querySelectorAll<HTMLButtonElement>("[data-carousel-step]")
    .forEach((btn) => {
      btn.disabled = btn.dataset.carouselStep === "-1" ? atStart : atEnd;
    });
}

export function useDelegatedClicks(options: DelegatedClicksOptions) {
  const router = useRouter();
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const [, startTransition] = useTransition();
  // The listener is attached once; it reads the page's latest options.
  const optionsRef = useRef(options);
  useEffect(() => {
    optionsRef.current = options;
  });

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const target = event.target as Element | null;
      if (!target?.closest) return;
      const opts = optionsRef.current;
      if (opts.onClick?.(target, event)) return;

      const collapse = target.closest<HTMLLabelElement>(
        "label[data-collapse-scroll]",
      );
      if (collapse) {
        const box = collapse.htmlFor
          ? document.getElementById(collapse.htmlFor)
          : null;
        // Checked now = about to collapse.
        if (box instanceof HTMLInputElement && box.checked)
          scrollBackTo(collapse);
        return;
      }
      const stepper = target.closest<HTMLElement>(
        "[data-carousel-step],[data-carousel-to]",
      );
      if (stepper) {
        stepCarousel(stepper);
        return;
      }

      const el = target.closest<HTMLElement>(
        "[data-dialog],[data-action],[data-share]",
      );
      if (!el || el.hasAttribute("disabled") || el.dataset.pending === "true")
        return;

      if (el.dataset.share && el.dataset.shareSpec) {
        event.preventDefault();
        // "native" degrades to a copy where there's no share sheet (desktop).
        const platform =
          el.dataset.share === "native" && !navigator.share
            ? "copy_link"
            : el.dataset.share;
        const spec = JSON.parse(el.dataset.shareSpec);
        const toastText = el.dataset.shareToast;
        void loadShare().then(async ({ runShare, resolveShareUrl }) => {
          // The entity's /d/ link when it is known (warmed on idle below).
          const shared = resolveShareUrl(spec.target, spec.url);
          const res = await runShare({ ...spec, ...shared, platform });
          if (platform === "copy_link" && !res.copied) {
            (await import("sonner")).toast.error(
              "Couldn't copy link — try again",
            );
          }
          if (res.copied) {
            el.dataset.copied = "true";
            setTimeout(() => delete el.dataset.copied, 2000);
            if (toastText) (await import("sonner")).toast.success(toastText);
          }
        });
        return;
      }

      if (el.dataset.dialog && opts.hasDialog(el.dataset.dialog)) {
        event.preventDefault();
        // iOS opens the keyboard only for a focus inside the tap; a lazy sheet
        // mounts later, so warm it now (the canonical `keyboardWarmerRef`).
        if (el.hasAttribute("data-focus-warmer"))
          document
            .querySelector<HTMLElement>("[data-keyboard-warmer]")
            ?.focus();
        setDialog({
          name: el.dataset.dialog,
          data: { ...el.dataset } as Record<string, string>,
        });
        return;
      }

      const action = el.dataset.action;
      if (action) {
        // A link-shaped action (a rally that opens X) keeps its navigation — it
        // has to happen inside this click or the popup blocker eats it.
        if (el.tagName !== "A") event.preventDefault();
        runAction(action, el, {
          ...el.dataset,
          ...(opts.actionPayload?.() ?? {}),
        } as Record<string, string>);
      }
    };

    const runAction = (
      action: string,
      el: HTMLElement,
      payload: Record<string, string>,
    ) => {
      const opts = optionsRef.current;
      const sidebar = readSidebarPatch(payload.sidebarFavorite);
      delete payload.sidebarFavorite;
      if (sidebar) patchSidebarFavorites(sidebar);
      el.dataset.pending = "true";
      startTransition(async () => {
        let result: PageActionResult;
        try {
          result = await opts.runAction(action, payload);
        } catch (error) {
          console.error("[app] page action failed", action, error);
          result = {
            success: false,
            message: "Something went wrong — please try again.",
            error: "action_threw",
          };
        }
        delete el.dataset.pending;
        // A failed toggle: the sidebar reads its lists again, which undoes the patch.
        if (sidebar && !result.success) window.dispatchEvent(new Event(FAVORITES_CHANGED_EVENT));
        if (result.authPrompt && optionsRef.current.onAuthPrompt) {
          optionsRef.current.onAuthPrompt(result.authPrompt, () =>
            runAction(action, el, payload),
          );
          return;
        }
        if (result.message) {
          const { toast } = await import("sonner");
          if (result.success) toast.success(result.message);
          else toast.error(result.message);
        }
        if (result.success) {
          refreshPage(router);
          if (result.favoritesChanged) window.dispatchEvent(new Event(FAVORITES_CHANGED_EVENT));
          if (
            result.openDialog &&
            optionsRef.current.hasDialog(result.openDialog.name)
          )
            setDialog(result.openDialog);
        }
      });
    };

    document.addEventListener("click", onClick);
    document.addEventListener("scroll", syncCarouselArrows, {
      capture: true,
      passive: true,
    });
    const idle =
      window.requestIdleCallback ?? ((cb: () => void) => setTimeout(cb, 1500));
    idle(() =>
      void loadShare().then(({ warmShareLink }) => {
        document.querySelectorAll<HTMLElement>("[data-share-spec]").forEach((el) => {
          try {
            warmShareLink(JSON.parse(el.dataset.shareSpec ?? "").target);
          } catch {
            // A malformed spec just shares the page URL.
          }
        });
      }),
    );
    return () => {
      document.removeEventListener("click", onClick);
      document.removeEventListener("scroll", syncCarouselArrows, {
        capture: true,
      });
    };
  }, [router]);

  return { dialog, openDialog: setDialog, closeDialog: () => setDialog(null) };
}
