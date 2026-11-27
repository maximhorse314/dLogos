import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/router";
import { X } from "lucide-react";
import { NominateFlow } from "@/prototypes/nominate/components/NominateFlow";
import {
  identityToSpeaker,
  podcastObjectToShow,
} from "@/prototypes/nominate/components/liveData";
import { toUserIdentity } from "@/prototypes/nominate/components/commit";
import type { FlowEntry } from "@/prototypes/nominate/components/logic";
import type { LiveShow, LiveSpeaker } from "@/prototypes/nominate/components/liveData";
import type { SignaturePostData } from "@/lib/nomination/postNominationSignature";
import type { EngageOpenConfig } from "@/components/nominate/nominateOpenConfig";
import { ENGAGE_INTENTS } from "@/components/nominate/nominateOpenConfig";
import { retainOpenFlow } from "@/components/nominate/flowOpen";
import type { LocalPledgeMirror } from "@/lib/pledging/commitPledge";
import type { PledgeContract } from "@/interfaces/pledge";

/**
 * The nominate flow as a modal over any surface.
 *
 * This is what lets the flow replace the engage modal without moving every
 * caller to a page: same journey, same data layer, mounted as a dialog.
 *
 * Deliberately NOT V3ResponsiveModal. That primitive renders its children
 * TWICE — once for desktop and once into a hidden mobile drawer — which is
 * harmless for a static panel and wrong here: the flow owns network queries,
 * a step machine and a vote commit, so a second hidden copy would run all of
 * it in parallel, double-fire the rails' requests, and give focus to controls
 * nobody can see. One instance, one flow.
 *
 * No QueryClientProvider either: inside the app the provider is already mounted
 * in _app.tsx. Only the bare /nominate page has to bring its own.
 */
export interface NominateModalProps {
  open: boolean;
  onClose: () => void;
  /** The engage config this was opened with, for the pre-seeded pair. */
  config: EngageOpenConfig | null;
  /**
   * How the flow opens. Derived from the config's intent when omitted
   * (SHARE_NOMINATION → rally, ADD_VOICE → voice, QUICK_VOTE → a card's quick
   * vote, else the full journey); a direct page mount passes it explicitly to
   * carry what a config cannot, e.g. the Featured Videos CTA's locked "record"
   * view, or a vote a caller has already cast (`voted`).
   */
  entry?: FlowEntry;
  /**
   * For direct mounts (a page owning its own modal): the committed pair, and the
   * signature the flow wrote for it where there is one. The third argument is
   * appended rather than folded in so existing two-argument callers still compile;
   * it is what lets a card set its own hasSigned state without waiting on a read.
   */
  onVoteCommitted?: (
    speaker: LiveSpeaker,
    show: LiveShow,
    signature?: SignaturePostData
  ) => void;
  /** A voice entry's saved comment — the page refreshes its own caches. */
  onVoiceSaved?: (comment: string) => void;
  /** A confirmed pledge, so a page can refresh its own totals. */
  onPledgeCommitted?: (pledge: PledgeContract) => void;
  /** A confirmed boost (t123), so a page can refresh its own totals. */
  onBoostCommitted?: (boost: { amountCents: number; boostId: string }) => void;
  /** Track B's `localPledge` writer (S7), threaded to the commit chokepoint. */
  recordLocalPledge?: (entry: LocalPledgeMirror) => void;
  /**
   * How the flow leaves for ANOTHER PAGE (the deck's "Explore more nominations"
   * and "Go to your dashboard").
   *
   * Closing and navigating are one act with an order to it, and the owner is the
   * only one who knows that order. An owner whose `onClose` is a plain state flip
   * can leave this out and take the default below; the engage provider passes its
   * own, because it pushed a synthetic history entry when it opened and its close
   * is a `history.back()` — which would race the navigation and then undo it.
   */
  onNavigateAway?: (href: string) => void;
}

/** Everything focusable inside the dialog, in document order. */
const FOCUSABLE =
  "a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex='-1'])";

export function NominateModal({
  open,
  onClose,
  config,
  entry,
  onVoteCommitted,
  onVoiceSaved,
  onPledgeCommitted,
  onBoostCommitted,
  recordLocalPledge,
  onNavigateAway,
}: NominateModalProps) {
  const router = useRouter();
  /*
   * Adapted once per open. The caller hands over whatever it holds — a
   * UserIdentity and a Podcast — and an unusable one becomes null rather than a
   * half-filled socket, so the flow opens on the side the fan still owes.
   */
  const seed = useMemo(() => {
    const speaker = config?.initialSpeaker ? identityToSpeaker(config.initialSpeaker) : null;
    const show = config?.initialPodcast ? podcastObjectToShow(config.initialPodcast) : null;
    return { speaker, show };
  }, [config?.initialSpeaker, config?.initialPodcast]);

  /*
   * The intent decides the entry when the caller has not: the seam routes
   * SHARE_NOMINATION and ADD_VOICE here precisely because the flow now has a
   * rally and a voice entry for them. NominateFlow's own resolveEntry degrades
   * either to the full journey if the seeded pair did not survive adaptation,
   * so a half-usable config opens a picker instead of a broken locked step.
   */
  const resolvedEntry = useMemo<FlowEntry>(() => {
    if (entry) return entry;
    if (config?.intent === ENGAGE_INTENTS.SHARE_NOMINATION) {
      return { kind: "rally", inviteCode: config.inviteCode ?? null };
    }
    if (config?.intent === ENGAGE_INTENTS.ADD_VOICE) return { kind: "voice" };
    if (config?.intent === ENGAGE_INTENTS.PLEDGE) return { kind: "pledge" };
    if (config?.intent === ENGAGE_INTENTS.BOOST) return { kind: "boost" };
    /*
     * A card's Vote button. The pair is the card, so the entry is locked and opens
     * on Comment — where the vote is written. `resolveEntry` degrades it to the
     * journey when a side did not survive adaptation, which is the honest answer
     * for a card that carries no podcast id or no usable nominee identifier.
     */
    if (config?.intent === ENGAGE_INTENTS.QUICK_VOTE) return { kind: "quick" };
    return { kind: "nominate" };
  }, [entry, config?.intent, config?.inviteCode]);

  /*
   * ── The a11y set the shell owed (S2) ──────────────────────────────────
   *
   * This dialog had `role`, `aria-modal`, an `aria-label` and backdrop-only close
   * and NONE of Escape, a focus trap, initial focus, focus restoration or a scroll
   * lock, while `V3ResponsiveModal` and `UniversalShare` have all of them. §8.3-13
   * makes it P5's, and the pledge entry is what makes it urgent: a keystroke must
   * not be able to abandon a confirmed SetupIntent.
   */
  const surfaceRef = useRef<HTMLDivElement | null>(null);
  /** The control that opened the dialog, so focus can go back to it. */
  const openerRef = useRef<Element | null>(null);
  /**
   * False while a submission is in flight or the card is saved and the pledge is
   * still being recorded. The FLOW knows; the shell owns the dismissal.
   */
  const [interruptible, setInterruptible] = useState(true);
  const interruptibleRef = useRef(true);
  const onInterruptibleChange = useCallback((next: boolean) => {
    interruptibleRef.current = next;
    setInterruptible(next);
  }, []);

  /*
   * `onClose` held in a REF, and the reason is subtle enough to write down: several call
   * sites pass an inline arrow, so its identity changes on every parent render. With it
   * in this effect\'s dependency list the effect re-ran on those renders, and each run
   * re-captured `document.activeElement` as "the opener" — by then a control INSIDE the
   * dialog — and called `focus()` on the surface again, stealing focus from whatever the
   * fan was typing into. The effect now depends on `open` alone.
   */
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  /** Dismissal, with the mid-payment guard applied once for every route out. */
  const requestClose = useCallback(() => {
    if (!interruptibleRef.current) return;
    onCloseRef.current();
  }, []);

  /*
   * Leaving the takeover FOR ANOTHER PAGE.
   *
   * The deck's exits used to be plain `<Link>`s, and a plain Link cannot work
   * from in here: this dialog is `fixed inset-0` and is mounted ABOVE the page,
   * so the route changed behind it and the fan went on looking at the flow.
   * Verified in a browser on /explore — after the push the dialog was still
   * `position: fixed`, still covering the viewport, with its own textarea the
   * element painted at the centre of the screen.
   *
   * NAVIGATE FIRST, CLOSE ON ARRIVAL. Closing up front leaves a gap where the
   * takeover is gone and the destination has not landed (the legacy modal's
   * `handleFlowCompleteNavigate` says the same), and on the provider mount
   * closing first is a `history.back()` that would race the push and cancel it
   * (j109). Owners that push their own history entry override this entirely.
   *
   * The rejection handler is not decoration: Next rejects this promise when a
   * navigation is superseded, and a bare `.then` would leave the dialog open
   * over a page the fan never asked to stay on, with nothing on screen saying so.
   */
  const navigateAway = useCallback(
    (href: string) => {
      if (!interruptibleRef.current) return;
      if (onNavigateAway) {
        onNavigateAway(href);
        return;
      }
      const close = () => onCloseRef.current();
      void router.push(href).then(close, close);
    },
    [onNavigateAway, router]
  );

  /*
   * Tell the chrome a flow is open, so signing in from inside it does not swap
   * the page's own tree (the landing for the dashboard, the delphi Nav for the
   * TopNavbar) and unmount whatever owns this modal (see flowOpen.ts).
   */
  useEffect(() => {
    if (!open) return;
    return retainOpenFlow();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    openerRef.current = document.activeElement;

    // Scroll lock. Restored to whatever it was, not to "", so a page that had its
    // own overflow set does not silently lose it.
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    // Initial focus on the dialog itself rather than its first control: the first
    // control is the close button, and opening a flow with "Close" focused invites
    // exactly one keystroke to undo the thing the fan just asked for.
    surfaceRef.current?.focus();

    return () => {
      document.body.style.overflow = previousOverflow;
      // Focus back to the control that opened it. Without this, a fan who closes
      // the dialog lands at the top of the document and has to find their place
      // again.
      const opener = openerRef.current;
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, [open]);

  /*
   * Escape and the focus trap, with the nested-dialog problem solved by DOM CONTAINMENT
   * rather than by where the handler is attached.
   *
   * The flow opens `AuthenticationDialog` at its commit — a Radix dialog with its own
   * Escape handling. One press was closing the sign-in dialog AND the whole takeover,
   * losing the comment the fan was signing in to save, and regressing the three pre-P5
   * entries too since they open the same dialog.
   *
   * MOVING THE LISTENER OFF `document` ONTO THIS SURFACE DID NOT FIX IT, and the reason
   * is this repo's own g135: REACT PORTAL EVENTS BUBBLE ALONG THE REACT TREE, NOT THE DOM
   * TREE. The dialog is a React descendant of this div, so its keystrokes reach this
   * handler even though `createPortal` puts its DOM node under `document.body`. The DOM
   * says the two are unrelated; React says one contains the other; and a handler attached
   * to the surface hears both.
   *
   * So the guard asks the DOM directly. `event.target` is the focused node INSIDE the
   * portal, which `surface.contains()` answers false for — the one signal that
   * distinguishes what React bubbling deliberately blurs. A keystroke on the surface or
   * on a control genuinely inside it still passes.
   */
  const onSurfaceKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLDivElement>) => {
      const surfaceNode = surfaceRef.current;
      if (!surfaceNode || !surfaceNode.contains(event.target as Node)) return;

      if (event.key === "Escape") {
        // Guarded, not swallowed: `requestClose` is a no-op while the payment is in
        // flight, and the flow states why on screen.
        event.stopPropagation();
        requestClose();
        return;
      }
      if (event.key !== "Tab") return;

      /*
       * NOT filtered by `offsetParent !== null`, which was the first attempt and is
       * wrong twice over: `offsetParent` is null for any `position: fixed` element,
       * so it would have excluded this dialog's own close button in a real browser,
       * and it is null for everything in jsdom, so the trap silently did nothing.
       * Its own test caught the second half.
       *
       * The selector already excludes disabled controls and `tabindex="-1"`, and
       * this shell renders exactly one copy of the flow — the reason it is not
       * `V3ResponsiveModal`, which renders its children twice and would need a
       * visibility filter here.
       */
      const focusable = Array.from(surfaceNode.querySelectorAll<HTMLElement>(FOCUSABLE));
      if (focusable.length === 0) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      }
    },
    [requestClose]
  );

  if (!open) return null;

  const ariaLabel =
    resolvedEntry.kind === "rally"
      ? "Rally support for this nomination"
      : resolvedEntry.kind === "voice"
        ? "Add your voice"
        : resolvedEntry.kind === "pledge"
        ? "Back this nomination"
        : resolvedEntry.kind === "boost"
        ? "Boost this nomination"
        : /*
           * A card's Vote button. The vote has not been written yet — this dialog is
           * where it is — so the label names the act about to happen rather than one
           * already done.
           */
          resolvedEntry.kind === "quick"
          ? "Cast your vote"
          : // The page's own vote continuing here opened with a vote already cast, so
            // "Start a nomination" would name the wrong act to anyone who cannot see it.
            resolvedEntry.kind === "voted"
            ? "Continue after your vote"
            : "Start a nomination";

  /*
   * Portalled to document.body, not rendered inline where `useNominateFlow`
   * happened to be called. `position: fixed` only escapes to the true
   * viewport as long as nothing between here and <html> creates a new
   * containing block/stacking context (a transform, a filter, `isolation:
   * isolate`, an ancestor with its own non-auto z-index...) — AppLayout's
   * tree has exactly that, so a caller like the landing hero's <main> sits
   * BELOW LeftSidebar's explicit z-50 in the outer stacking context (an
   * element with z-index: auto always loses to one with an explicit
   * z-index, regardless of DOM order or of any z-index declared further
   * down inside it), and no z-index on this dialog could out-rank the
   * sidebar from in there. Every other real modal in this codebase
   * (V3ResponsiveModal, AuthenticationDialog, UniversalShare, ...) already
   * portals for this exact reason.
   */
  return createPortal(
    <div
      ref={surfaceRef}
      tabIndex={-1}
      className="fixed inset-0 z-[100] overflow-y-auto bg-black/60 backdrop-blur-sm outline-none"
      onKeyDown={onSurfaceKeyDown}
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel}
      data-nominate-modal
      data-interruptible={interruptible ? "true" : "false"}
      onClick={(e) => {
        // Backdrop only: a click that started inside the flow must not close it.
        // Same guard as Escape, so a stray click cannot abandon a live payment.
        if (e.target === e.currentTarget) requestClose();
      }}
    >
      <button
        type="button"
        onClick={requestClose}
        aria-label="Close"
        disabled={!interruptible}
        className="fixed right-4 top-4 z-[101] grid h-10 w-10 place-items-center rounded-full bg-white/90 text-gray-900 shadow-lg transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-40"
      >
        <X size={18} aria-hidden="true" />
      </button>

      {/*
       * Keyed on the seeded pair AND the entry, so opening the modal for a
       * DIFFERENT pairing — or the same one through a different door — remounts
       * the flow instead of resuming a half-finished one pointing elsewhere.
       * Reopening the same entry for the same pair keeps the fan's progress.
       */}
      <NominateFlow
        key={`${resolvedEntry.kind}:${seed.speaker?.key ?? ""}:${seed.show?.slug ?? ""}`}
        initialSpeaker={seed.speaker}
        initialShow={seed.show}
        entry={resolvedEntry}
        surface="engage_modal"
        onRequestClose={onClose}
        onVoiceSaved={onVoiceSaved}
        onPledgeCommitted={onPledgeCommitted}
        onBoostCommitted={onBoostCommitted}
        recordLocalPledge={recordLocalPledge}
        onNavigateAway={navigateAway}
        onInterruptibleChange={onInterruptibleChange}
        onVoteCommitted={(speaker, show, signature) => {
          onVoteCommitted?.(speaker, show, signature);
          /*
           * The engage caller's success hook — the podcast page uses it to pin
           * the fresh vote onto its leaderboard with a "New" badge and refresh
           * its SWR cache. Fired ONLY when the committed show is the one the
           * caller seeded: a seeded side stays swappable here, and pinning a
           * vote cast for a DIFFERENT show onto this page's leaderboard would
           * put a claim on the board that the data does not back.
           */
          const seeded = config?.initialPodcast;
          if (!config?.onAutoVoteSuccess || !seeded?.id || seeded.id !== show.id) return;
          const identity = toUserIdentity(speaker);
          if (identity) config.onAutoVoteSuccess(identity, seeded);
        }}
      />
    </div>,
    document.body
  );
}
