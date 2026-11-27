"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import type { V3Activity } from "@/lib/podcast/v3Types";
import { peekPendingFlow } from "@/lib/nominate/pendingFlow";
import { trackWelcomeAction, trackWelcomeView } from "@/lib/welcome/welcomeAnalytics";
import { PAGE_WELCOME_SEEN_KEY, buildPodcastWelcome, buildSpeakerWelcome, pageWelcomeGate } from "@/lib/welcome/pageWelcomeLogic";
import {
  markSeen,
  readSeen,
  readWelcomeVariant,
  storeWelcomeVariant,
  welcomeStageFor,
  welcomeVariantFor,
  type WelcomeModel,
  type WelcomeSource,
  type WelcomeVariant,
} from "@/lib/welcome/welcomeLogic";

// The first-visit welcome renders only for newcomers, so its code loads on demand.
const PodcastWelcomeModal = dynamic(() => import("./PageWelcomeModals").then((m) => m.PodcastWelcomeModal), { ssr: false });
const SpeakerWelcomeModal = dynamic(() => import("./PageWelcomeModals").then((m) => m.SpeakerWelcomeModal), { ssr: false });

/** How long the page settles before the welcome decides, as on the nomination page. */
const WELCOME_SETTLE_MS = 900;

/**
 * Runs `decide` once the page is done loading: after the window's `load` event, when the main
 * thread is next idle, then the settle. The welcome is an overlay that loads its own code and
 * mascot, so it never competes with the page for the network or the main thread and never
 * becomes the page's largest paint (engineer's decision, 2026-10-14). Returns the cancel.
 */
function afterPageLoad(decide: () => void): () => void {
  let idle = 0;
  let timer = 0;
  const settle = () => {
    timer = window.setTimeout(decide, WELCOME_SETTLE_MS);
  };
  const onLoad = () => {
    if (typeof window.requestIdleCallback === "function") idle = window.requestIdleCallback(settle);
    else settle();
  };
  if (document.readyState === "complete") onLoad();
  else window.addEventListener("load", onLoad, { once: true });
  return () => {
    window.removeEventListener("load", onLoad);
    if (idle) window.cancelIdleCallback(idle);
    window.clearTimeout(timer);
  };
}

interface Common {
  /** Follows this show or speaker, or owns this speaker page: they know the page already. */
  isInvolved: boolean;
  /** The page's vote total, or null when the read failed (never shown as 0). */
  voteCount: number | null;
  askAvailable: boolean;
  boardAvailable: boolean;
  activities: V3Activity[];
  /** The page's own share dialog (its delegated `data-*` attributes). */
  shareAttrs: Record<string, string>;
}

export type PageWelcomeHostProps =
  | (Common & {
      kind: "podcast";
      podcastId: string;
      podcastName: string;
      podcastImageUrl: string | null;
      guestCount: number | null;
      askedCount: number | null;
      /** "Nominate a guest": the nominate flow on this show. */
      nominateHref: string;
    })
  | (Common & {
      kind: "speaker";
      profileId: string;
      speakerName: string;
      speakerFirstName: string;
      speakerImageUrl: string | null;
      showCount: number | null;
      fanCount: number | null;
      /** "Vote for <speaker>": the nominate flow with the speaker held. */
      voteHref: string;
    });

type Query = Record<string, string | string[] | undefined>;

function landingQuery(): Query {
  const query: Query = {};
  new URLSearchParams(window.location.search).forEach((value, key) => {
    const prev = query[key];
    query[key] = prev === undefined ? value : Array.isArray(prev) ? [...prev, value] : [prev, value];
  });
  return query;
}

/** Same scroll as the page's own anchors (`PageEffects` handles `a[href^='#']`). */
function scrollToSection(id: string) {
  const a = document.createElement("a");
  a.href = `#${id}`;
  a.hidden = true;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/** The modal's content, built once when the welcome decides (the chips' "2h ago" is from that moment). */
function modelFor(p: PageWelcomeHostProps, nowMs: number): WelcomeModel {
  return p.kind === "podcast"
    ? buildPodcastWelcome({
        podcastName: p.podcastName,
        voteCount: p.voteCount,
        guestCount: p.guestCount,
        askedCount: p.askedCount,
        askAvailable: p.askAvailable,
        boardAvailable: p.boardAvailable,
        activities: p.activities,
        nowMs,
      })
    : buildSpeakerWelcome({
        speakerName: p.speakerName,
        speakerFirstName: p.speakerFirstName,
        voteCount: p.voteCount,
        showCount: p.showCount,
        fanCount: p.fanCount,
        askAvailable: p.askAvailable,
        boardAvailable: p.boardAvailable,
        activities: p.activities,
        nowMs,
      });
}

/**
 * THE PODCAST AND SPEAKER PAGES' FIRST-VISIT WELCOME (Brian, 2026-09-28) — the App Router copy of
 * `usePageWelcome` + the pages' `PodcastWelcomeModal` / `SpeakerWelcomeModal` mounts. Once on the first podcast
 * page and once on the first speaker page a browser opens. `lib/welcome/pageWelcomeLogic.ts` owns the rules and
 * the copy; this island owns the timing: the URL as the visitor landed on it, opening only once the page has loaded (`afterPageLoad`), never over another
 * dialog or a visitor already clicking, the visitor's design drawn once and kept (`?welcome=1|2` forces one).
 *
 * The page streams it in with the counts it needs (stats, follow state, activity), so it never opens on a
 * placeholder 0. Each act runs the page's own path: the nominate flow, a scroll to the board or to Topics, the
 * page's share dialog.
 */
export function PageWelcomeHost(props: PageWelcomeHostProps) {
  // Never for an admin. Asked here, client-side (and honouring fan view), so the
  // page's HTML does not depend on who is looking.
  const { isAdmin } = useIsAdmin();
  const adminRef = useRef(isAdmin);
  useEffect(() => {
    adminRef.current = isAdmin;
  });
  const [decision, setDecision] = useState<{ source: WelcomeSource; variant: WelcomeVariant; model: WelcomeModel } | null>(null);
  const [open, setOpen] = useState(false);
  const decidedRef = useRef(false);
  const interactedRef = useRef(false);
  const shareRef = useRef<HTMLButtonElement | null>(null);
  // Read at the moment of decision, so a count or follow state that changes during the settle counts.
  const latest = useRef(props);
  useEffect(() => {
    latest.current = props;
  });

  // Someone who is already clicking or typing is using the page; a modal would interrupt them.
  useEffect(() => {
    const mark = () => {
      interactedRef.current = true;
    };
    window.addEventListener("pointerdown", mark, true);
    window.addEventListener("keydown", mark, true);
    return () => {
      window.removeEventListener("pointerdown", mark, true);
      window.removeEventListener("keydown", mark, true);
    };
  }, []);

  const kind = props.kind;
  useEffect(() => {
    if (decidedRef.current) return undefined;
    const landing = { query: landingQuery(), hash: window.location.hash };
    return afterPageLoad(() => {
      if (decidedRef.current) return;
      decidedRef.current = true;
      const p = latest.current;
      const key = PAGE_WELCOME_SEEN_KEY[kind];
      const pending = peekPendingFlow();
      const gate = pageWelcomeGate({
        query: landing.query,
        hash: landing.hash,
        isAdmin: adminRef.current,
        isInvolved: p.isInvolved,
        seenBefore: readSeen(key).before,
        pendingFlow: !!pending && pending.path === window.location.pathname,
      });
      if (!gate) return;
      // Never stack on another takeover.
      if (document.querySelector("[role=dialog]")) return;
      if (gate !== "forced" && interactedRef.current) return;

      const design = welcomeVariantFor(landing.query, readWelcomeVariant(), Math.random());
      if (design.remember) storeWelcomeVariant(design.variant);
      markSeen(key, Date.now());
      setDecision({ source: gate, variant: design.variant, model: modelFor(p, Date.now()) });
      setOpen(true);
      trackWelcomeView({
        page: kind,
        source: gate,
        stage: welcomeStageFor(p.voteCount ?? 0),
        variant: design.variant,
        podcastId: p.kind === "podcast" ? p.podcastId : undefined,
        profileId: p.kind === "speaker" ? p.profileId : undefined,
        voteCount: p.voteCount ?? 0,
      });
    });
  }, [kind]);

  // The page's share dialog opens from its own delegated click host; this hidden button carries its attributes.
  const shareButton = <button ref={shareRef} type="button" hidden aria-hidden tabIndex={-1} {...props.shareAttrs} />;
  if (!decision) return shareButton;
  const { model } = decision;

  const onAction = (action: Parameters<typeof trackWelcomeAction>[0]["action"]) =>
    trackWelcomeAction({
      page: props.kind,
      action,
      source: decision.source,
      stage: model.stage,
      variant: decision.variant,
      ...(props.kind === "podcast" ? { podcastId: props.podcastId } : { profileId: props.profileId }),
    });
  const board = () => scrollToSection("nominations");
  const share = () => shareRef.current?.click();

  return (
    <>
      {shareButton}
      {props.kind === "podcast" ? (
        <PodcastWelcomeModal
          open={open}
          onOpenChange={setOpen}
          model={model}
          variant={decision.variant}
          podcastName={props.podcastName}
          podcastImageUrl={props.podcastImageUrl}
          handlers={{ board, ask: () => scrollToSection("shape"), share }}
          nominateHref={props.nominateHref}
          onAction={onAction}
        />
      ) : (
        <SpeakerWelcomeModal
          open={open}
          onOpenChange={setOpen}
          model={model}
          variant={decision.variant}
          speakerName={props.speakerName}
          speakerImageUrl={props.speakerImageUrl}
          handlers={{ board, ask: () => scrollToSection("topics"), share }}
          voteHref={props.voteHref}
          onAction={onAction}
        />
      )}
    </>
  );
}
