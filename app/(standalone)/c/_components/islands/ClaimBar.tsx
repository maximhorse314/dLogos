"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { useShare } from "@/hooks/useShare";
import { captureEvent } from "@/utils/analytics";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { CatalystClaimError, readXSession, startXClaim, startXLink } from "@/lib/catalysts/claimClient";
import { refreshPage } from "@/app/_shared/lib/viewer/refresh";
import { claimCatalystAction } from "../../_lib/actions";
import { isXInAppBrowser } from "@/lib/http/device";
import { getUserInfo } from "@/utils/userStorage";
import { formatTwitterHandle } from "@/utils/utils";
import { signOutViewer } from "@/app/(app)/_components/shell/islands/signOut";
import { ClaimAccountDialog, type AccountChoice } from "./ClaimAccountDialog";
import s from "../catalyst.module.css";

/**
 * The page's one action, pinned to the bottom on a phone and under the words on a
 * laptop. What it offers follows the page's mode:
 *
 *   invite   Champion this conversation. Back from X's sign-in on the same `?claim` link, it
 *            champions it by itself once (the X callback leaves a session behind).
 *            Championing also counts as their vote ("voting with X"): the claim action casts it.
 *   owner    Share the card; votes through it count toward them. Save the card image.
 *   claimed / public   Vote with @handle (the vote carries their rally code), or
 *            champion it if this is you.
 *
 * People read "champion it"; the code and the action call the same act a claim.
 *
 * Inside X's own in-app browser, signing in with X can fail, so the claim first offers
 * to open the page in the phone's browser. A browser signed in as anyone else (email,
 * Google, another X account) is never sent to the claim route, which would act for that
 * account. It gets a choice instead (`ClaimAccountDialog`): sign in with X as this person,
 * signing out first; or, while nobody has signed in as this handle yet, link it to the
 * signed-in account through the settings' "connect X" flow. Either way it comes back here
 * and champions it by itself.
 */
export type ClaimBarMode = "invite" | "owner" | "claimed" | "public";

export interface ClaimBarProps {
  mode: ClaimBarMode;
  /** `@handle`, or the person's name when they have no X handle. */
  handle: string;
  firstName: string;
  /** An open invite on the lead nomination and an X handle to check it against. Without a
   *  handle only ops can mark the claim. */
  canClaimWithX: boolean;
  /** Someone has signed in as the invited handle. Until then a visitor signed in as someone
   *  else may link the handle to their own account. */
  handleHasAccount: boolean;
  /** Their link carries a rally code, so a vote through this page counts toward them. */
  countsToward: boolean;
  /** `/c/<handle>` */
  pagePath: string;
  /** Their stored card (the registry's `nomination.catalyst-card`), to save and post; null without one. */
  cardImageUrl: string | null;
  /** The nominate flow on this nomination, carrying `?ref=<rally code>`. */
  voteHref: string;
  /** This page with `?ref=<rally code>`, absolute. */
  shareUrl: string;
  shareText: string;
  catalystId: string;
  /** An admin's preview of the page right after championing: starts on the success message, records nothing. */
  preview?: boolean;
}

const XMark = () => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden>
    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
  </svg>
);

const WON = "You're championing it. Your name is on the nomination now.";
const WON_VOTED = "You're championing it, and it counts as your vote.";

const noSubscribe = () => () => {};

const WON_KEY = (handle: string) => `dlogos:catalyst-claim-won:${handle.toLowerCase()}`;
const ATTEMPT_KEY = (handle: string) => `dlogos:catalyst-claim-attempt:${handle.toLowerCase()}`;
/** Set when this page sends someone to X, so the page knows they came back from it. */
const TRIP_KEY = (handle: string) => `dlogos:catalyst-claim-trip:${handle.toLowerCase()}`;

function openInSystemBrowser(): boolean {
  const href = window.location.href;
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/i.test(ua)) {
    // An app scheme that hands the page to Safari, not a page of ours.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.href = `x-safari-${href}`;
    return true;
  }
  if (/Android/i.test(ua)) {
    const url = new URL(href);
    window.location.href = `intent://${url.host}${url.pathname}${url.search}#Intent;scheme=https;end`;
    return true;
  }
  return false;
}

export function ClaimBar(props: ClaimBarProps) {
  const {
    mode,
    handle,
    firstName,
    canClaimWithX,
    handleHasAccount,
    countsToward,
    pagePath,
    cardImageUrl,
    voteHref,
    shareUrl,
    shareText,
    catalystId,
    preview = false,
  } = props;
  const router = useRouter();
  // X's own in-app browser, read from the browser after hydration (the server renders no request
  // headers into the page): the first paint is the ordinary bar, then the X-app one where it applies.
  const inXApp = useSyncExternalStore(noSubscribe, () => isXInAppBrowser(navigator.userAgent), () => false);
  const [busy, setBusy] = useState(false);
  const [won, setWon] = useState<string | null>(preview ? WON_VOTED : null);
  const [error, setError] = useState<string | null>(null);
  const [inAppHelp, setInAppHelp] = useState(false);
  /** Signed in as someone else: what they can do instead (`ClaimAccountDialog`). */
  const [choice, setChoice] = useState<AccountChoice | null>(null);
  /** The page root the dialog portals into, so it wears the page's tokens. */
  const [dialogRoot, setDialogRoot] = useState<HTMLElement | null>(null);
  const bar = useRef<HTMLDivElement | null>(null);
  const viewed = useRef(false);

  const { share, copied } = useShare({
    target: { kind: "content", contentType: "catalyst", contentId: catalystId, contentSlug: handle.replace(/^@/, ""), title: shareText, url: shareUrl },
    surface: "catalyst_page",
    url: shareUrl,
    text: shareText,
  });

  // The claim is a Server Action (`claimCatalystAction`), which captures its outcome on the server.
  const runClaim = async (accessToken: string) => {
    setError(null);
    setBusy(true);
    const result = await claimCatalystAction(accessToken, handle).catch(() => null);
    if (!result?.success || !result.data) {
      setError(result?.message || "We couldn't make you a champion just now. Please try again in a moment.");
      setBusy(false);
      return;
    }
    // The action also cast their vote, on the server, so the page comes back with it counted.
    const notice = result.message || (result.data.votesCounted > 0 ? WON_VOTED : WON);
    setWon(notice);
    setBusy(false);
    // The viewer's own page replaces this one (its swap re-reads), so the notice rides along.
    try {
      sessionStorage.setItem(WON_KEY(handle), notice);
    } catch {
      // Storage blocked: the owner's page still says what to do next.
    }
    // The server renders the claimed page; drop ?claim so a reload stays there.
    router.replace(pagePath, { scroll: false });
    refreshPage(router);
  };

  // Just championed it, on this bar or on the one the viewer's page replaced: once the page comes
  // back as theirs (owner), say so.
  useEffect(() => {
    if (mode !== "owner" || preview) return;
    let justWon: string | null = null;
    try {
      justWon = sessionStorage.getItem(WON_KEY(handle));
      if (justWon) sessionStorage.removeItem(WON_KEY(handle));
    } catch {
      // Storage blocked: no notice to carry.
    }
    // After the commit, not inside it: the notice is the outcome of a write elsewhere.
    if (justWon) void Promise.resolve(justWon).then(setWon);
  }, [mode, handle, preview]);

  /** Signed in as someone else (X as `xHandle`, or email / Google): offer the way through. */
  const offerChoice = (xHandle: string | null, cameBack: boolean) => {
    const viewer = getUserInfo();
    captureEvent(ANALYTICS_EVENTS.catalyst.claimRejected, { handle, reason: xHandle ? "other_x_account" : "signed_in_other" });
    setDialogRoot(bar.current?.closest<HTMLElement>(`.${s.root}`) ?? null);
    setChoice({
      // Linking goes through `PUT /api/v2/profiles`, which keeps the profile with an email; without
      // one it would fold the visitor's own account into the catalyst's (docs/tech-debt.md).
      kind: !handleHasAccount && !!viewer?.id && !!viewer.email ? "link" : "switch",
      who: xHandle ?? viewer?.email ?? formatTwitterHandle(viewer?.x_handle),
      cameBackAs: cameBack ? xHandle : null,
      replaces: formatTwitterHandle(viewer?.x_handle),
    });
  };

  useEffect(() => {
    if (viewed.current || preview) return;
    viewed.current = true;

    captureEvent(ANALYTICS_EVENTS.catalyst.pageViewed, {
      handle,
      invite: mode === "invite",
      claimed: mode === "owner" || mode === "claimed",
      owner: mode === "owner",
      in_x_app: isXInAppBrowser(navigator.userAgent),
    });
    if (mode !== "invite" || !canClaimWithX) return;
    // Back from X's sign-in: claim once if this browser is signed in as this handle.
    let attempted = false;
    let cameBack = false;
    try {
      attempted = sessionStorage.getItem(ATTEMPT_KEY(handle)) === "1";
      sessionStorage.setItem(ATTEMPT_KEY(handle), "1");
      cameBack = sessionStorage.getItem(TRIP_KEY(handle)) === "1";
      sessionStorage.removeItem(TRIP_KEY(handle));
    } catch {
      // Storage blocked: claim anyway; the route is idempotent.
    }
    if (attempted) return;
    void readXSession().then((session) => {
      if (session?.handle && session.handle === handle.toLowerCase()) {
        captureEvent(ANALYTICS_EVENTS.catalyst.claimStarted, { handle, path: "session" });
        void runClaim(session.accessToken);
      } else if (cameBack && session?.handle) {
        // Back from X signed in as someone else: say so, and offer the way through.
        offerChoice(session.handle, true);
      }
    });
    // Mount only: the props are the server's answer for this request.
  }, []);

  /** Off to X and back to the invite link, which then champions it by itself (once). */
  const leaveForX = async (path: "oauth" | "switch" | "link") => {
    captureEvent(ANALYTICS_EVENTS.catalyst.claimStarted, { handle, path });
    try {
      sessionStorage.removeItem(ATTEMPT_KEY(handle));
      sessionStorage.setItem(TRIP_KEY(handle), "1");
    } catch {
      // ignore
    }
    await (path === "link" ? startXLink : startXClaim)(`${pagePath}?claim`);
  };

  const failed = (err: unknown) => {
    setBusy(false);
    setError(err instanceof CatalystClaimError ? err.message : "We couldn't reach X. Please try again.");
  };

  const startClaim = async () => {
    if (inXApp) {
      captureEvent(ANALYTICS_EVENTS.catalyst.claimStarted, { handle, path: "open_in_browser" });
      if (!openInSystemBrowser()) setInAppHelp(true);
      return;
    }
    setError(null);
    setChoice(null);
    setBusy(true);
    try {
      const session = await readXSession();
      if (session?.handle && session.handle === handle.toLowerCase()) {
        captureEvent(ANALYTICS_EVENTS.catalyst.claimStarted, { handle, path: "session" });
        void runClaim(session.accessToken);
        return;
      }
      if (session || getUserInfo()?.id) {
        // Signed in as someone else. Claiming would act for that account.
        offerChoice(session?.handle ?? null, false);
        setBusy(false);
        return;
      }
      await leaveForX("oauth");
    } catch (err) {
      failed(err);
    }
  };

  /** The dialog's way through: sign out here (no navigation) then sign in with X, or link X to this account. */
  const continueWithX = async (path: "switch" | "link") => {
    setChoice(null);
    setError(null);
    setBusy(true);
    try {
      if (path === "switch") await signOutViewer();
      await leaveForX(path);
    } catch (err) {
      failed(err);
    }
  };

  const accountDialog = (
    <ClaimAccountDialog
      choice={choice}
      handle={handle}
      container={dialogRoot}
      busy={busy}
      xMark={<XMark />}
      onSwitch={() => void continueWithX("switch")}
      onLink={() => void continueWithX("link")}
      onClose={() => setChoice(null)}
    />
  );

  const voteLink = (label: string, quiet = false) => (
    <SiteLink
      className={quiet ? `${s.btn} ${s.btnQuiet}` : s.btn}
      href={voteHref}
      onClick={() => captureEvent(ANALYTICS_EVENTS.catalyst.voteClicked, { handle, catalyst_id: catalystId })}
    >
      {label}
    </SiteLink>
  );

  const notice = won ? (
    <div className={`${s.notice} ${s.noticeWin}`} role="status">
      <b>{won}</b>
      Share your card. Every vote through it counts toward you.
    </div>
  ) : error ? (
    <div className={s.notice} role="alert">
      {error}
    </div>
  ) : inAppHelp ? (
    <div className={s.notice} role="status">
      X&apos;s built-in browser can&apos;t sign in reliably. Tap ⋯ at the top and choose Open in browser, then champion it
      there.
    </div>
  ) : null;

  if (mode === "owner" || won) {
    return (
      <div className={s.bar0}>
        {notice}
        <div className={s.btnRow}>
          <button type="button" className={s.btn} onClick={() => share("x")}>
            <XMark />
            Share on X
          </button>
          <button type="button" className={`${s.btn} ${s.btnQuiet}`} onClick={() => share("copy_link")}>
            {copied ? "Copied" : "Copy link"}
          </button>
        </div>
        <p className={s.barFine}>
          Your link counts every vote it brings.
          {cardImageUrl && (
            <>
              {" "}
              {/* The stored card on our storage host: a new tab, since a cross-origin `download` is ignored. */}
              <a href={cardImageUrl} target="_blank" rel="noopener noreferrer" download={`dlogos-catalyst-${handle.replace(/^@/, "")}.jpg`}>
                Save your card
              </a>
            </>
          )}
        </p>
      </div>
    );
  }

  if (mode === "invite" && canClaimWithX) {
    return (
      <div className={s.bar0} ref={bar}>
        {accountDialog}
        {notice}
        <button type="button" className={s.btn} onClick={() => void startClaim()} disabled={busy}>
          <XMark />
          {busy ? "Checking with X" : inXApp ? "Open in your browser to champion it" : "Champion this conversation"}
        </button>
        <p className={s.barFine}>
          {inXApp ? (
            <>
              Signing in works best outside the X app.{" "}
              <button type="button" onClick={() => share("copy_link")}>
                {copied ? "Link copied" : "Copy the link"}
              </button>
            </>
          ) : (
            "We check it's you with X. Nothing posts without you."
          )}
        </p>
      </div>
    );
  }

  return (
    <div className={s.bar0} ref={bar}>
      {accountDialog}
      {notice}
      <div className={s.btnRow}>
        {voteLink(countsToward ? `Vote with ${firstName}` : "Vote for it")}
        <button type="button" className={`${s.btn} ${s.btnQuiet}`} onClick={() => share("copy_link")}>
          {copied ? "Copied" : "Share"}
        </button>
      </div>
      {mode === "public" && canClaimWithX ? (
        <p className={s.barFine}>
          Is this you, {handle}?{" "}
          <button type="button" onClick={() => void startClaim()} disabled={busy}>
            Champion it
          </button>
        </p>
      ) : countsToward ? (
        <p className={s.barFine}>Your vote counts toward {firstName}.</p>
      ) : null}
    </div>
  );
}
