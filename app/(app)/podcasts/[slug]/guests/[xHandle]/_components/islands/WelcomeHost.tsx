"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import type { V3Activity } from "@/lib/podcast/v3Types";
import type { FlowContext } from "@/app/_shared/lib/flow";
import { peekPendingFlow } from "@/lib/nominate/pendingFlow";
import { trackWelcomeAction, trackWelcomeView } from "@/lib/welcome/welcomeAnalytics";
import {
  buildWelcome,
  markSeen,
  readSeen,
  readWelcomeVariant,
  storeWelcomeVariant,
  welcomeGate,
  welcomeSeenKey,
  welcomeStageFor,
  welcomeVariantFor,
  type WelcomeSource,
  type WelcomeVariant,
} from "@/lib/welcome/welcomeLogic";
import type { ChampionHubData } from "../../_lib/championHub";
import { loadInviter } from "../../_lib/actions";

// The landing welcome renders only for newcomers, so its code loads on demand.
const NominationWelcomeModal = dynamic(
  () => import("@/app/_shared/welcome/NominationWelcomeModal").then((m) => m.NominationWelcomeModal),
  { ssr: false },
);

/**
 * THE LANDING WELCOME (Brian, 2026-09-28) — the Pages route's inline welcome gate,
 * as one small island. One decision per page load, taken a beat after mount so a
 * vote this browser holds has been read: `lib/welcome/welcomeLogic.ts` owns every
 * rule; this only gathers what they read (the landing URL, seen flags, the
 * server's viewer answer, a pending sign-in flow, an open dialog, a visitor
 * already clicking) and hands the modal the page's own acts (the same the
 * Champion Hub runs: the nominate flow's entries, the scroll to Topics &
 * Questions). "Maya invited you" on a `?ref=` link is the public inviter route.
 */

/** How long after mount the gate waits (the Pages route waits this long after auth resolves). */
const WELCOME_SETTLE_MS = 900;
/** How long a shared-link arrival waits for "Maya invited you" before opening without it. */
const WELCOME_INVITER_WAIT_MS = 1200;

type Inviter = { name: string; avatarUrl: string | null };
type Query = Record<string, string | string[] | undefined>;

function landingQuery(): Query {
  const query: Query = {};
  new URLSearchParams(window.location.search).forEach((value, key) => {
    const prev = query[key];
    query[key] = prev === undefined ? value : Array.isArray(prev) ? [...prev, value] : [prev, value];
  });
  return query;
}

function hasLocalVote(keys: string[]): boolean {
  try {
    return keys.some((key) => window.localStorage.getItem(key) !== null);
  } catch {
    return false;
  }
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

export function WelcomeHost({
  data,
  nomineeKey,
  localVoteKeys,
  questionsCount,
  topicsCount,
  pageViews,
  activities,
  flowHrefs,
}: {
  data: ChampionHubData;
  /** The seen key's nominee segment (`core.nomineeCacheKey`). */
  nomineeKey: string;
  localVoteKeys: string[];
  questionsCount: number | null;
  topicsCount: number | null;
  pageViews: number | null;
  activities: V3Activity[];
  flowHrefs: FlowContext["flowHrefs"];
}) {
  // Never for an admin — asked client-side (honouring fan view), not handed down by the page.
  const { isAdmin } = useIsAdmin();
  const podcastId = data.podcast.id;
  const nomineeProfileId = data.nomineeProfileId;
  const welcomeKey = podcastId && nomineeKey ? welcomeSeenKey(podcastId, nomineeKey) : null;
  // The gate's one decision: the source, the design, and the moment it was taken (the chips' "2h ago").
  const [decision, setDecision] = useState<{ source: WelcomeSource; variant: WelcomeVariant; nowMs: number } | null>(null);
  const [open, setOpen] = useState(false);
  const [inviter, setInviter] = useState<{ settled: boolean; value: Inviter | null }>({ settled: false, value: null });
  const inviterWantedRef = useRef(false);
  const decidedRef = useRef(false);
  const shownRef = useRef(false);
  const interactedRef = useRef(false);
  const hasVoted = data.actionInput.hasVoted;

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

  // The gate: the URL as the visitor landed on it, decided once after the settle.
  useEffect(() => {
    if (decidedRef.current || !welcomeKey) return;
    const landing = { query: landingQuery(), hash: window.location.hash };
    const voted = hasVoted || hasLocalVote(localVoteKeys);
    const ref = typeof landing.query.ref === "string" ? landing.query.ref : null;

    // "Maya invited you": only a link that names its sender, only for a fan who has not voted.
    if (ref && !voted && podcastId && nomineeProfileId && !inviterWantedRef.current) {
      inviterWantedRef.current = true;
      loadInviter({ podcastId, nomineeProfileId, code: ref })
        .then((result) => setInviter({ settled: true, value: result.success ? result.data?.inviter ?? null : null }))
        .catch(() => setInviter({ settled: true, value: null }));
    }

    const timer = window.setTimeout(() => {
      if (decidedRef.current) return;
      decidedRef.current = true;
      const seen = readSeen(welcomeKey);
      const pending = peekPendingFlow();
      const gate = welcomeGate({
        query: landing.query,
        hash: landing.hash,
        hasVoted: voted,
        isAdmin,
        seenBefore: seen.before,
        seenThisSession: seen.session,
        pendingFlow: !!pending && pending.path === window.location.pathname,
      });
      if (!gate) return;
      // Never stack on another takeover.
      if (document.querySelector("[role=dialog]")) return;
      if (gate !== "forced" && interactedRef.current) return;
      const design = welcomeVariantFor(landing.query, readWelcomeVariant(), Math.random());
      if (design.remember) storeWelcomeVariant(design.variant);
      setDecision({ source: gate, variant: design.variant, nowMs: Date.now() });
    }, WELCOME_SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [welcomeKey, hasVoted, localVoteKeys, isAdmin, podcastId, nomineeProfileId]);

  const source = decision?.source ?? null;
  const variant = decision?.variant ?? "classic";

  // A shared link waits a beat for "Maya invited you", then opens either way.
  useEffect(() => {
    if (!source || shownRef.current || !welcomeKey) return;
    const inviterPending = inviterWantedRef.current && !inviter.settled;
    const show = () => {
      if (shownRef.current) return;
      shownRef.current = true;
      markSeen(welcomeKey, Date.now());
      setOpen(true);
      trackWelcomeView({
        source,
        stage: welcomeStageFor(data.voteCount),
        variant,
        podcastId,
        voteCount: data.voteCount,
        hasInviter: !!inviter.value,
      });
    };
    if (source === "ref" && inviterPending) {
      const timer = window.setTimeout(show, WELCOME_INVITER_WAIT_MS);
      return () => window.clearTimeout(timer);
    }
    show();
  }, [source, variant, inviter.settled, inviter.value, welcomeKey, data.voteCount, podcastId]);

  const model = useMemo(() => {
    if (!decision) return null;
    return buildWelcome({
      speakerName: data.speakerName,
      speakerFirstName: data.speakerFirstName,
      podcastName: data.podcast.name || "",
      voteCount: data.voteCount,
      milestone: data.nextMilestone,
      questionsCount,
      topicsCount,
      askAvailable: data.actionInput.questionsAvailable,
      activities,
      pageViews,
      inviter: inviter.value,
      nowMs: decision.nowMs,
    });
  }, [decision, data, questionsCount, topicsCount, activities, pageViews, inviter.value]);

  if (!model || !source) return null;

  return (
    <NominationWelcomeModal
      open={open}
      onOpenChange={setOpen}
      model={model}
      speakerName={data.speakerName}
      podcastName={data.podcast.name || ""}
      speakerImageUrl={data.speakerImageUrl}
      podcastImageUrl={data.podcast.image_url}
      inviter={inviter.value}
      variant={variant}
      hrefs={{ vote: flowHrefs.quick, voice: flowHrefs.voice, share: flowHrefs.rally }}
      onAsk={() => scrollToSection("shape")}
      onAction={(action) =>
        trackWelcomeAction({ action, source, stage: model.stage, variant, podcastId })
      }
    />
  );
}
