"use client";

import { refreshPage } from "@/app/_shared/lib/viewer/refresh";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useDelegatedClicks } from "@/app/_shared/islands/useDelegatedClicks";
import { seekClick } from "@/app/_shared/sections/episode/islands/player";
import { runPodcastAction } from "../../_lib/pageActions";
import type { PodcastActionName, PodcastDialogName } from "../primitives/delegated";
import type { DialogProps, PodcastHostCtx } from "./dialogs/types";

/**
 * THE PODCAST PAGE'S ONE DELEGATED CLICK HANDLER — the shared
 * `useDelegatedClicks` bound to this page's actions (`_lib/pageActions.ts`) and
 * dialogs (each its own chunk, loaded on first open). Signed out, the favourite,
 * a topic upvote, an episode save, "Suggest a topic" and "Submit Highlight" open
 * the sign-in dialog; the favourite then goes through and the two forms open, as
 * the original's pending actions do.
 *
 * `#vote` on arrival opens the nominate flow on this show (the Pages route's
 * `useEngageHashTrigger`; the pair-only hashes don't apply to a show page).
 */

const DIALOGS: Record<PodcastDialogName | "auth", React.ComponentType<DialogProps>> = {
  share: dynamic(() => import("./dialogs/ShareDialog"), { ssr: false }),
  activity: dynamic(() => import("./dialogs/ActivityDialog"), { ssr: false }),
  claim: dynamic(() => import("./dialogs/ClaimDialog"), { ssr: false }),
  "suggest-topic": dynamic(() => import("./dialogs/SuggestTopicDialog"), { ssr: false }),
  "submit-highlight": dynamic(() => import("./dialogs/SubmitHighlightDialog"), { ssr: false }),
  voters: dynamic(() => import("./dialogs/VotersDialog"), { ssr: false }),
  auth: dynamic(() => import("./dialogs/AuthDialog"), { ssr: false }),
};

/** The dialogs the original opens only for a signed-in visitor, and the sign-in dialog's words (V3PodcastPage / CommunityHighlightsV2). */
const SIGN_IN_FIRST: Partial<Record<PodcastDialogName, (podcastName: string) => { title: string; description: string }>> = {
  "suggest-topic": (name) => ({
    title: "Sign in to suggest a topic",
    description: `Join the community to suggest and vote for guests you want to see on ${name}.`,
  }),
  "submit-highlight": (name) => ({
    title: "Sign in to submit a highlight",
    description: `Join the community to submit clips and posts for ${name}.`,
  }),
};

export function ActionHost({ ctx: cached, nominateHref }: { ctx: PodcastHostCtx; nominateHref: string }) {
  const router = useRouter();
  const retryRef = useRef<(() => void) | null>(null);
  // Sign-in just finished: the auth dialog's own close that follows must not drop a gated form.
  const justSignedIn = useRef(false);
  // Signed in from the page's viewer hole (the host is a viewer slot); a sign-in here counts at once.
  const [signedInNow, setSignedInNow] = useState(false);
  const signedIn = cached.isSignedIn || signedInNow;
  const ctx = { ...cached, isSignedIn: signedIn };

  const { dialog, openDialog, closeDialog } = useDelegatedClicks({
    runAction: (name, payload) => runPodcastAction(name as PodcastActionName, payload),
    hasDialog: (name) => name in DIALOGS,
    // `data-seek`: the featured episode's chapter times seek its player, as the episode page's do.
    onClick: seekClick,
    onAuthPrompt: (prompt, retry) => {
      retryRef.current = prompt.retry ? retry : null;
      openDialog({ name: "auth", data: { title: prompt.title, description: prompt.description } });
    },
  });

  useEffect(() => {
    if (window.location.hash !== "#vote") return;
    history.replaceState(null, "", window.location.pathname + window.location.search);
    router.push(nominateHref);
  }, [nominateHref, router]);

  // A form that needs a signed-in visitor shows the sign-in dialog in its place;
  // once they are signed in the same dialog state renders the form itself.
  const gate = dialog && !signedIn ? SIGN_IN_FIRST[dialog.name as PodcastDialogName] : undefined;
  const shown = gate && dialog ? { name: "auth", data: gate(ctx.podcast.name) } : dialog;
  const Dialog = shown ? DIALOGS[shown.name as keyof typeof DIALOGS] : null;

  const onSignedIn = () => {
    setSignedInNow(true);
    refreshPage(router);
    justSignedIn.current = true;
    window.setTimeout(() => (justSignedIn.current = false), 500);
    const retry = retryRef.current;
    retryRef.current = null;
    // An action's prompt is done; a gated form stays (it renders itself now).
    if (dialog?.name === "auth") closeDialog();
    retry?.();
  };
  const onClose = () => {
    if (gate && justSignedIn.current) return;
    closeDialog();
  };
  return <>{Dialog && shown && <Dialog data={shown.data} ctx={ctx} onClose={onClose} onSignedIn={onSignedIn} />}</>;
}
