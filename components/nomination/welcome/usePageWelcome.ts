import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/router";
import { useAuthState } from "@/hooks/useAuthState";
import { isNominateFlowOpen } from "@/components/nominate/flowOpen";
import { peekPendingFlow } from "@/prototypes/nominate/components/pendingFlow";
import { PAGE_WELCOME_SEEN_KEY, pageWelcomeGate, type PageWelcomeKind } from "./pageWelcomeLogic";
import {
  markSeen,
  readSeen,
  readWelcomeVariant,
  storeWelcomeVariant,
  welcomeStageFor,
  welcomeVariantFor,
  type WelcomeSource,
  type WelcomeVariant,
} from "./welcomeLogic";
import { trackWelcomeView } from "./welcomeAnalytics";

/**
 * WHEN THE PODCAST OR SPEAKER PAGE'S WELCOME OPENS (Brian, 2026-09-28).
 *
 * The page hands over what the rules read (pageWelcomeLogic.ts owns them); this hook gathers
 * the rest and times it, the same way the nomination page does:
 *
 *   - the URL as the visitor landed on it (a deep link that already opens something wins);
 *   - a short settle after the page is ready, so a follow state or a sign-in that is still
 *     loading can close the door first, and a visitor who is already clicking or typing is
 *     left alone;
 *   - the visitor's design, drawn once and kept (the same draw as on nominations), unless
 *     ?welcome=1 / ?welcome=2 force one for review;
 *   - one seen mark per kind, so each kind greets a browser once.
 */

/** How long the page settles before the welcome decides, as on the nomination page. */
export const WELCOME_SETTLE_MS = 900;

export interface UsePageWelcomeOptions {
  kind: PageWelcomeKind;
  /** The page knows what the rules read (whether the visitor follows it, its counts). */
  ready: boolean;
  isAdmin: boolean;
  /** Follows this show or speaker, or owns this speaker page. */
  isInvolved: boolean;
  /** The page's vote total, for the view event's stage (null when unknown). */
  voteCount: number | null;
  podcastId?: string;
  profileId?: string;
}

export interface PageWelcomeState {
  source: WelcomeSource | null;
  variant: WelcomeVariant;
  open: boolean;
  setOpen: (open: boolean) => void;
}

type Landing = { query: Record<string, string | string[] | undefined>; hash: string };

export function usePageWelcome(options: UsePageWelcomeOptions): PageWelcomeState {
  const router = useRouter();
  const { isLoaded } = useAuthState();
  const [source, setSource] = useState<WelcomeSource | null>(null);
  const [variant, setVariant] = useState<WelcomeVariant>("classic");
  const [open, setOpen] = useState(false);

  const decidedRef = useRef(false);
  const interactedRef = useRef(false);
  const landingRef = useRef<Landing | null>(null);
  // Read at the moment of decision, so a follow state that arrives during the settle counts.
  const latestRef = useRef(options);
  latestRef.current = options;

  useEffect(() => {
    if (router.isReady && !landingRef.current) {
      landingRef.current = { query: { ...router.query }, hash: window.location.hash };
    }
  }, [router.isReady, router.query]);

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

  const { ready, kind } = options;
  useEffect(() => {
    if (decidedRef.current || !router.isReady || !isLoaded || !ready) return;
    const timer = window.setTimeout(() => {
      if (decidedRef.current) return;
      decidedRef.current = true;
      const latest = latestRef.current;
      const landing = landingRef.current ?? { query: {}, hash: "" };
      const key = PAGE_WELCOME_SEEN_KEY[kind];
      const pending = peekPendingFlow();
      const gate = pageWelcomeGate({
        query: landing.query,
        hash: landing.hash,
        isAdmin: latest.isAdmin,
        isInvolved: latest.isInvolved,
        seenBefore: readSeen(key).before,
        pendingFlow: !!pending && pending.path === window.location.pathname,
      });
      if (!gate) return;
      // Never stack on another takeover.
      if (isNominateFlowOpen() || document.querySelector("[role=dialog]")) return;
      if (gate !== "forced" && interactedRef.current) return;

      const design = welcomeVariantFor(landing.query, readWelcomeVariant(), Math.random());
      if (design.remember) storeWelcomeVariant(design.variant);
      markSeen(key, Date.now());
      setVariant(design.variant);
      setSource(gate);
      setOpen(true);
      trackWelcomeView({
        page: kind,
        source: gate,
        stage: welcomeStageFor(latest.voteCount ?? 0),
        variant: design.variant,
        podcastId: latest.podcastId,
        profileId: latest.profileId,
        voteCount: latest.voteCount ?? 0,
      });
    }, WELCOME_SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [router.isReady, isLoaded, ready, kind]);

  return { source, variant, open, setOpen };
}
