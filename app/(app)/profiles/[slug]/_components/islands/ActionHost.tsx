"use client";

import { refreshPage } from "@/app/_shared/lib/viewer/refresh";
import dynamic from "next/dynamic";
import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useDelegatedClicks } from "@/app/_shared/islands/useDelegatedClicks";
import { runPageAction } from "../../_lib/pageActions";
import type { ProfileActionName, ProfileDialogName } from "../primitives/delegated";
import type { DialogProps, ProfileHostCtx } from "./dialogs/types";

/**
 * THE PROFILE PAGE'S ONE DELEGATED CLICK HANDLER — the shared
 * `useDelegatedClicks` bound to this page's actions (`_lib/pageActions.ts`) and
 * dialogs (each its own chunk, loaded on first open), for both views. Signed
 * out, the speaker favourite opens the sign-in dialog and then goes through, as
 * the original's does. For a signed-in visitor it also fires the page view
 * (`profile_v1:details_view`) once.
 *
 * `data-capture` / `data-capture-props` on a clicked control fire that PostHog
 * event (the fan view's tab switch — a swap control, not an action), then let
 * the click carry on. The markup is cached, so the viewer's side is added here:
 * `data-capture-signed-in` fires only for a signed-in visitor, with
 * `is_own_profile`.
 */

const DIALOGS: Record<ProfileDialogName | "auth", React.ComponentType<DialogProps>> = {
  share: dynamic(() => import("./dialogs/ShareDialog"), { ssr: false }),
  shape: dynamic(() => import("./dialogs/ShapeDialog"), { ssr: false }),
  "add-podcast": dynamic(() => import("./dialogs/AddFavoriteDialogs").then((m) => m.AddPodcastDialog), { ssr: false }),
  "add-speaker": dynamic(() => import("./dialogs/AddFavoriteDialogs").then((m) => m.AddSpeakerDialog), { ssr: false }),
  auth: dynamic(() => import("./dialogs/AuthDialog"), { ssr: false }),
};

export function ActionHost({ ctx }: { ctx: ProfileHostCtx }) {
  const router = useRouter();
  const retryRef = useRef<(() => void) | null>(null);
  const isOwner = !!ctx.isOwner;

  // `ProfileLayout`'s one-per-visit `profile_v1:details_view`, for a signed-in visitor (the host
  // is a viewer slot: it knows from its first render).
  const viewEvent = ctx.detailsView;
  const signedIn = !!ctx.isSignedIn;
  useEffect(() => {
    if (!signedIn) return;
    void import("@/utils/analytics").then(({ captureEvent }) => captureEvent(viewEvent.event, { ...viewEvent.props, is_own_profile: isOwner }));
    // One per page view: the profile is the page's, so it never changes under this island.
  }, [viewEvent, signedIn, isOwner]);

  const { dialog, openDialog, closeDialog } = useDelegatedClicks({
    runAction: (name, payload) => runPageAction(name as ProfileActionName, payload),
    hasDialog: (name) => name in DIALOGS,
    onClick: (target) => {
      const el = target.closest<HTMLElement>("[data-capture]");
      const signedInOnly = el?.dataset.captureSignedIn !== undefined;
      if (el?.dataset.capture && (!signedInOnly || ctx.isSignedIn)) {
        let props: Record<string, unknown> = {};
        try {
          props = JSON.parse(el.dataset.captureProps ?? "{}");
        } catch {
          // A malformed payload still records the event.
        }
        if (signedInOnly) props.is_own_profile = ctx.isOwner;
        const event = el.dataset.capture;
        void import("@/utils/analytics").then(({ captureEvent }) => captureEvent(event, props));
      }
      return false;
    },
    onAuthPrompt: (prompt, retry) => {
      retryRef.current = prompt.retry ? retry : null;
      openDialog({ name: "auth", data: { title: prompt.title, description: prompt.description } });
    },
  });

  const Dialog = dialog ? DIALOGS[dialog.name as keyof typeof DIALOGS] : null;

  const onSignedIn = () => {
    refreshPage(router);
    const retry = retryRef.current;
    retryRef.current = null;
    closeDialog();
    retry?.();
  };
  return <>{Dialog && dialog && <Dialog data={dialog.data} ctx={ctx} onClose={closeDialog} onSignedIn={onSignedIn} />}</>;
}
