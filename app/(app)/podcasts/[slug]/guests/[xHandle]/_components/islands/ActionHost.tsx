"use client";

import { refreshPage } from "@/app/_shared/lib/viewer/refresh";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { OPEN_FLOW_EVENT, type FlowContext, type FlowKind, type FlowRequest } from "@/app/_shared/lib/flow";
import { useDelegatedClicks } from "@/app/_shared/islands/useDelegatedClicks";
import { runNominationAction, type PageActionName } from "../../_lib/pageActions";
import type { DialogName } from "../primitives/delegated";
import { requestedVideoId } from "../../_lib/videoPermalink";

/**
 * THE PAGE'S ONE DELEGATED CLICK HANDLER — the shared `useDelegatedClicks`
 * (shares, dialogs, Server Actions, carousels). The page's controls into the
 * nominate flow are links (`flowHrefs`), not delegated clicks.
 *
 * Deep-link hashes (`#pledge`, `#boost`, `#vote`, `#comment`, `#rally`) open the
 * flow on arrival, like the Pages route's `useEngageHashTrigger`.
 * `?video=<id>` (a featured video's permalink) opens that video's player once
 * its tile is on the page.
 *
 * Signed out, "Submit Highlight" opens the sign-in dialog first, and the form once
 * the fan is signed in (the original's `AuthenticationDialog` → `SubmitHighlightModal`),
 * as on the podcast page (finalization F6).
 */

export type DialogProps = {
  data: Record<string, string>;
  ctx: FlowContext;
  onClose: () => void;
  /** Sign-in finished (the auth dialog): the host refreshes and a gated form renders. */
  onSignedIn?: () => void;
};

const DIALOGS: Record<DialogName | "auth", React.ComponentType<DialogProps>> = {
  video: dynamic(() => import("./dialogs/VideoDialog"), { ssr: false }),
  "suggest-topic": dynamic(() => import("./dialogs/SuggestTopicDialog"), { ssr: false }),
  activity: dynamic(() => import("./dialogs/ActivityDialog"), { ssr: false }),
  "vote-sheet": dynamic(() => import("./dialogs/VoteSheet"), { ssr: false }),
  "submit-highlight": dynamic(() => import("./dialogs/SubmitHighlightDialog"), { ssr: false }),
  "champion-hub": dynamic(() => import("./dialogs/ChampionHubDialog"), { ssr: false }),
  auth: dynamic(() => import("./dialogs/AuthDialog"), { ssr: false }),
};

/** The dialogs the original opens only for a signed-in visitor, and the sign-in dialog's words. */
const SIGN_IN_FIRST: Partial<Record<DialogName, { title: string; description: string }>> = {
  "submit-highlight": {
    title: "Sign in to submit a highlight",
    description: "Join the community to submit clips and posts.",
  },
};

const HASH_TO_FLOW: Record<string, FlowKind> = {
  vote: "quick",
  comment: "voice",
  rally: "rally",
  pledge: "pledge",
  boost: "boost",
};

const ENGAGE_TO_FLOW: Record<string, FlowKind> = { voice: "voice", rally: "rally" };

/** The anonymous per-browser id the catalyst rally route dedupes on — the same
 *  localStorage key `hooks/useCatalystRally.ts` uses. */
function browserId(): string {
  try {
    let id = window.localStorage.getItem("dlogos_browser_id");
    if (!id) {
      id = crypto.randomUUID();
      window.localStorage.setItem("dlogos_browser_id", id);
    }
    return id;
  } catch {
    return "";
  }
}

export function ActionHost({ ctx, isSignedIn = false }: { ctx: FlowContext; isSignedIn?: boolean }) {
  const router = useRouter();
  // Sign-in just finished: the auth dialog's own close that follows must not drop the gated form.
  const justSignedIn = useRef(false);
  // The server-rendered flag is stale until the refresh after sign-in lands.
  const [signedInNow, setSignedInNow] = useState(false);
  const signedIn = isSignedIn || signedInNow;

  const { dialog, closeDialog } = useDelegatedClicks({
    runAction: (name, payload) => runNominationAction(name as PageActionName, payload),
    hasDialog: (name) => name in DIALOGS,
    actionPayload: () => ({ browserId: browserId() }),
    // The (i) inside a backing button explains it; it must not trigger it.
    onClick: (target) => Boolean(target.closest("[data-backing-info]")),
  });

  useEffect(() => {
    const onOpenEvent = (event: Event) => {
      const detail = (event as CustomEvent<FlowRequest>).detail;
      if (detail) router.push(ctx.flowHrefs[detail.kind]);
    };
    window.addEventListener(OPEN_FLOW_EVENT, onOpenEvent);

    const hashKind = HASH_TO_FLOW[window.location.hash.replace(/^#/, "")];
    if (hashKind && (hashKind !== "pledge" || ctx.pledgeReady)) {
      history.replaceState(null, "", window.location.pathname + window.location.search);
      router.push(ctx.flowHrefs[hashKind]);
    }
    // `?engage=voice|rally` (the fan dashboard's next-step rows) opens the same flows.
    const params = new URLSearchParams(window.location.search);
    const engageKind = ENGAGE_TO_FLOW[params.get("engage") ?? ""];
    if (!hashKind && engageKind) {
      params.delete("engage");
      const rest = params.toString();
      history.replaceState(null, "", window.location.pathname + (rest ? `?${rest}` : ""));
      router.push(ctx.flowHrefs[engageKind]);
    }
    return () => window.removeEventListener(OPEN_FLOW_EVENT, onOpenEvent);
  }, [ctx, router]);

  // A video permalink: the Featured Videos section streams in, so wait for the
  // tile (up to 15s), then open it through the same click a tap would make.
  useEffect(() => {
    const videoId = requestedVideoId(window.location.search);
    if (!videoId) return;
    const selector = `[data-video-id="${CSS.escape(videoId)}"]`;
    const open = () => {
      const tile = document.querySelector<HTMLElement>(selector);
      if (!tile) return false;
      tile.click();
      return true;
    };
    if (open()) return;
    const observer = new MutationObserver(() => {
      if (open()) stop();
    });
    const timer = window.setTimeout(() => stop(), 15_000);
    const stop = () => {
      observer.disconnect();
      window.clearTimeout(timer);
    };
    observer.observe(document.body, { childList: true, subtree: true });
    return stop;
  }, []);

  // A form that needs a signed-in visitor shows the sign-in dialog in its place;
  // once they are signed in the same dialog state renders the form itself.
  const gate = dialog && !signedIn ? SIGN_IN_FIRST[dialog.name as DialogName] : undefined;
  const shown = gate && dialog ? { name: "auth", data: gate } : dialog;
  const Dialog = shown ? DIALOGS[shown.name as keyof typeof DIALOGS] : null;

  const onSignedIn = () => {
    setSignedInNow(true);
    refreshPage(router);
    justSignedIn.current = true;
    window.setTimeout(() => (justSignedIn.current = false), 500);
    if (!gate) closeDialog();
  };
  const onClose = () => {
    if (gate && justSignedIn.current) return;
    closeDialog();
  };
  return <>{Dialog && shown && <Dialog data={shown.data} ctx={ctx} onClose={onClose} onSignedIn={onSignedIn} />}</>;
}
