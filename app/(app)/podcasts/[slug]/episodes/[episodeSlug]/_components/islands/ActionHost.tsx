"use client";

import { refreshPage } from "@/app/_shared/lib/viewer/refresh";
import dynamic from "next/dynamic";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useDelegatedClicks } from "@/app/_shared/islands/useDelegatedClicks";
import type { Envelope } from "@/types/api";
import { favoriteResult, type PageActionResult } from "@/app/_shared/lib/actionResult";
import { setEpisodeSave } from "@/app/_shared/episodes/actions";
import { setCommentLike } from "../../_lib/actions";
import { SIGN_IN, type EpisodeActionName, type EpisodeDialogName } from "../primitives/delegated";
import { registerDialogOpener } from "./hostBridge";
import { seekClick } from "@/app/_shared/sections/episode/islands/player";
import type { DialogProps, EpisodeHostCtx } from "./dialogs/types";

/**
 * THE EPISODE PAGE'S ONE DELEGATED CLICK HANDLER — the shared
 * `useDelegatedClicks` (shares, dialogs, Server Actions, the carousel's
 * arrows) bound to this page's actions (`_lib/actions.ts`) and dialogs (each
 * its own chunk, loaded on first open), plus this page's own kind:
 *
 * - `data-seek="<seconds>"` → the page's player (`player.ts`): every
 *   timestamp chip (takeaways, fact checks, chapters, comments) and the
 *   waveform's comment markers. The Pages route gives each its own
 *   `onClick={() => seekTo(…)}` through a context.
 *
 * Form islands open a dialog through `hostBridge.ts` (a signed-out submit).
 */

const DIALOGS: Record<EpisodeDialogName, React.ComponentType<DialogProps>> = {
  share: dynamic(() => import("./dialogs/ShareDialog"), { ssr: false }),
  "report-comment": dynamic(() => import("./dialogs/ReportCommentDialog"), { ssr: false }),
  auth: dynamic(() => import("./dialogs/AuthDialog"), { ssr: false }),
};

/**
 * The page's `data-action` clicks, each its own Server Action. Signed out (`sign_in`) opens the
 * sign-in dialog in that control's words; the filled control is the feedback on success, so only a
 * failure is toasted.
 */
async function runAction(name: EpisodeActionName, data: Record<string, string>): Promise<PageActionResult> {
  let result: Envelope<unknown>;
  let prompt: { title: string; description: string };
  if (name === "episode-save") {
    result = await setEpisodeSave({ episodeId: data.episodeId, kind: data.kind, saved: data.saved === "true", surface: data.surface });
    prompt = data.kind === "favorite" && data.surface !== "episode_card" ? SIGN_IN.favorite : SIGN_IN.save;
  } else {
    result = await setCommentLike({ commentId: data.commentId, liked: data.liked === "true" });
    prompt = SIGN_IN.discussion;
  }
  if (result.success) return name === "episode-save" && data.kind === "favorite" ? favoriteResult({ success: true }) : { success: true };
  if (result.error === "sign_in") return { success: false, message: result.message, error: result.error, authPrompt: prompt };
  return { success: false, message: result.message, error: result.error };
}

export function ActionHost({ ctx }: { ctx: EpisodeHostCtx }) {
  const router = useRouter();

  const { dialog, openDialog, closeDialog } = useDelegatedClicks({
    runAction: (name, payload) => runAction(name as EpisodeActionName, payload),
    hasDialog: (name) => name in DIALOGS,
    onClick: seekClick,
    onAuthPrompt: (prompt) => openDialog({ name: "auth", data: { title: prompt.title, description: prompt.description } }),
  });

  useEffect(() => registerDialogOpener(openDialog), [openDialog]);

  const Dialog = dialog ? DIALOGS[dialog.name as EpisodeDialogName] : null;
  const onSignedIn = () => {
    closeDialog();
    refreshPage(router);
  };
  return <>{Dialog && dialog && <Dialog data={dialog.data} ctx={ctx} onClose={closeDialog} onSignedIn={onSignedIn} />}</>;
}
