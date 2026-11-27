"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, HandHeart } from "lucide-react";
import { V3SectionHeader } from "@/components/podcast/v3/V3SectionHeader";
import { AdminSectionControls } from "@/components/admin/AdminSectionControls";
import {
  EditableSectionHeading,
  type EditableSectionHeadingHandle,
} from "@/components/nomination/EditableSectionHeading";
import {
  EditableSectionSubheading,
  type EditableSectionSubheadingHandle,
} from "@/components/nomination/EditableSectionSubheading";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { HexagonFanStack, type HexagonFan } from "@/components/ui/molecules/HexagonFanStack";
import { formatCents } from "@/lib/pledging/shared";
import { getFOMOMilestone } from "@/lib/nomination/fomoMilestone";
import {
  HOW_PLEDGING_WORKS,
  PLEDGE_CHARGE_CONDITION_SHORT,
  PLEDGE_NOT_DEDUCTIBLE_SENTENCE,
} from "@/lib/pledging/copy";
import { BACKING_FILL_PLEDGE } from "@/components/nomination/backingButtonFill";
import { organizationDisplayName } from "@/lib/pledging/organizationLogo";
import { getAvatarImageUrl } from "@/utils/utils";
import { useNominationPledgeData } from "@/components/nomination/useNominationPledgeData";
import {
  useNominationBeneficiary,
  type NominationBeneficiary,
} from "@/components/podcast/pledging/useNominationBeneficiary";
import { NominationBeneficiaryCard } from "@/components/nomination/NominationBeneficiaryCard";
import {
  NominationBeneficiaryAdminControl,
  NominationBeneficiaryAdminSlot,
} from "@/components/nomination/NominationBeneficiaryAdminControl";
import { NOMINATION_PLEDGE_SECTION_COPY as COPY } from "@/components/nomination/nominationPledgeCopy";
import type { NominationSignature } from "@/hooks/useNominationSignatures";

/**
 * The Pledges section on a nomination page, in the approved register's composition: one card,
 * two columns. The CAUSE on the left, the MONEY on the right, sharing a border.
 *
 * P5-R1(a): THE PAGE'S OWN LANGUAGE, NOT DELPHI. The takeover replaces the page for its
 * duration and so owns its register; this sits among Tailwind/`dld-*` siblings on a page
 * whose only delphi contact is typographic and hand-copied, so a delphi island between
 * Supporters and Topics would read as a rendering fault. It goes through
 * `V3SectionHeader` + `EditableSectionHeading` like every sibling, which also earns the
 * admin title and subtitle editing for free.
 *
 * P5-R5: REAL AGGREGATES ONLY, AND THE GOAL RAIL IS NOT A COUNTER-EXAMPLE. What was
 * rejected in round 8 was a MILESTONE LADDER whose rungs promised dLogos CONDUCT -- press
 * pushes, booking effort, tiers nobody had agreed to perform. What ships here is the vote
 * meter's own device: `getFOMOMilestone` picks the next round number above the total and the
 * rail states how far it is. It promises nothing, it is client-only, and it is the SAME helper
 * the sign form and the voted card already read, so a fan meets one ladder on the page rather
 * than two that disagree. There is still no founding-spots counter: round 8 advertised "25
 * founding spots left" against a badge set only for the very first pledge, with no column and
 * no enforcement.
 *
 * D7: the total NEVER appears without its backer count. An amount on its own reads as one
 * whale, and the count is the thing that makes it a crowd.
 */

export interface NominationPledgesSectionProps {
  podcastId?: string | null;
  /** Canonical nominee identity. Both reads are keyed on this, so an X-less nominee works. */
  nomineeProfileId?: string | null;
  nomineeName: string;
  /** The show's `page_config.pledge_enabled`. Renders nothing when off. */
  pledgeEnabled: boolean;
  /**
   * The recipient, resolved in getServerSideProps, so the subtitle and the cause window
   * are in the SSR HTML instead of appearing a beat after hydration. Spent on the first
   * render only — see the hook.
   */
  initialBeneficiary?: NominationBeneficiary | null;
  /**
   * COMMENT-BEARING VOTES, for the recent-activity list.
   *
   * The page already holds them: `useNominationSignatures` runs a second, comments-only
   * stream (`with_comment=true`) for the Supporters section's Comments tab, and this is that
   * same array threaded down rather than a third read. Absent is a valid state -- the list
   * then shows pledges alone, which is what it did before this prop existed.
   *
   * A signature with `is_public` false never renders here. It is filtered in the merge below
   * rather than trusted to arrive filtered, because the stream it comes from does render
   * those rows (as "Anonymous") on the surface it was built for.
   */
  commentSignatures?: NominationSignature[];
  /**
   * EVERY signature, not only the ones carrying a comment — the source for the empty
   * board's vote rows. Optional: a caller that does not pass it simply gets a feed of
   * comments, never a broken one.
   */
  voteSignatures?: NominationSignature[];
  /** Opens the takeover (Track A's pledge FlowEntry). */
  onOpenPledge?: () => void;
  /**
   * Takes the reader to the full list — the Supporters section's Pledging tab. Absent when
   * the page cannot get them there, and the affordance is then absent too rather than
   * rendering a control that goes nowhere.
   */
  onSeeAllBackers?: () => void;
  /**
   * Is Track A's pledge takeover actually reachable?
   *
   * `useNominateFlowCutover`. With the flag OFF (the production default) the engage seam does
   * not route `ENGAGE_INTENTS.PLEDGE` to the nominate flow, so the intent falls through to the
   * old EngageModal -- whose four steps are vote / comment / rally / recommended and contain
   * no pledge step at all. A rendered Pledge button would then open the WRONG JOURNEY, which
   * is exactly the defect P5-R4 names about the dashboard's "Pledge more": the button lies.
   *
   * So the ACTION affordances gate on this and the PUBLIC READS do not. A total and a board
   * are facts about money already pledged and stay true whichever way the flag is set; only
   * the invitation to act has to be able to keep its promise.
   */
  pledgeFlowReady?: boolean;
  isAdmin?: boolean;
  customTitle?: string;
  onSaveHeading?: (next: string | null) => void;
  onResetHeading?: () => void;
  customSubtitle?: string;
  onSaveSubtitle?: (next: string | null) => void;
  onResetSubtitle?: () => void;
}

const DEFAULT_TITLE = COPY.title;

/**
 * THE DEFAULT SUBTITLE IS COMPUTED, because it names the beneficiary.
 *
 * There used to be none, on the reasoning that the money column already carries the charge
 * condition. User testing (2026-08-26) found the gap that left: a fan met a dollar figure with
 * no statement of where it goes, and the cause card beside it read as a separate object rather
 * than as the destination of the number. So the section says so before either column.
 *
 * A nomination with no beneficiary assigned gets the sentence WITHOUT the hole in it rather
 * than no sentence: the act is the same, only the recipient is not yet named. An admin's
 * `page_config` subtitle overrides whichever form this returns, exactly as it always has.
 *
 * NOTHING AT ALL WHILE THE READ IS IN FLIGHT, and that is the case worth stating. The
 * beneficiary is a client read, so returning the unnamed form during `loading` means a fan
 * watches the section's own subtitle REWRITE ITSELF the moment the read lands. Both sentences
 * are true, which is exactly why the flicker is indefensible: it buys nothing and moves the
 * heading under the reader. The card in the other column already works this way (it renders on
 * `ready` alone), so the two halves appear together.
 */
function defaultSubtitleFor(organizationName: string | null, pending: boolean): string | null {
  if (pending) return null;
  return organizationName ? COPY.subtitleWithBeneficiary(organizationName) : COPY.subtitle;
}

/* ── Motion, all of it opt-out ──────────────────────────────────────────── */

/** The reader's own setting, read after mount so the server render never guesses at it. */
function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const query = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!query) return;
    setReduced(query.matches);
    const onChange = (event: MediaQueryListEvent) => setReduced(event.matches);
    query.addEventListener?.("change", onChange);
    return () => query.removeEventListener?.("change", onChange);
  }, []);

  return reduced;
}

/**
 * Fires ONCE, the first time the element is in view.
 *
 * Once, because the money column's entrance is a reveal and not a loop: a rail that re-fills
 * every time it scrolls past is a toy. Defaults to TRUE when the browser has no observer, so
 * the total is never withheld from a reader whose environment cannot tell us it is visible.
 */
function useInViewOnce<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [seen, setSeen] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node || seen) return;
    if (typeof IntersectionObserver === "undefined") {
      setSeen(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setSeen(true);
          observer.disconnect();
        }
      },
      { threshold: 0.25 }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [seen]);

  return { ref, seen };
}

const COUNT_UP_MS = 1100;

/**
 * The total, counting up to itself on first sight.
 *
 * IT COUNTS IN WHOLE DOLLARS and lands on the exact figure. Animating raw cents makes the
 * numeral flicker through fractional amounts on its way up, which reads as a rounding fault on
 * the one number this section exists to state.
 */
function useCountUpCents(targetCents: number, start: boolean, reduced: boolean): number {
  /*
   * THE TRUE FIGURE IS THE INITIAL STATE, not zero.
   *
   * Zero was invisible in a browser and total on the server. `start` is false at mount
   * either way -- the money has not been scrolled to yet -- so on the client the effect
   * below immediately set the real value and nobody ever saw the zero. On the server no
   * effect runs at all, so the section rendered "$0 pledged" into the SSR HTML, and that
   * is the number a crawler keeps.
   *
   * Identical on the server and on the first client render, so there is nothing to
   * mismatch, and the count-up is unchanged: it still runs when `start` flips.
   */
  const [value, setValue] = useState(targetCents);

  useEffect(() => {
    if (!start || reduced) {
      setValue(targetCents);
      return;
    }
    let frame = 0;
    const began = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, (now - began) / COUNT_UP_MS);
      // Ease-out cubic: the figure arrives quickly and settles, rather than sliding linearly.
      const eased = 1 - Math.pow(1 - progress, 3);
      setValue(
        progress === 1 ? targetCents : Math.round((targetCents * eased) / 100) * 100
      );
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [targetCents, start, reduced]);

  return value;
}

/* ── Recent activity ────────────────────────────────────────────────────── */

/**
 * THE WINDOW, WHICH IS FIXED EVEN THOUGH THE ROWS ARE NOT.
 *
 * A pledge row is one line; a comment row is a person's sentence and runs to four before it
 * clamps. So the window is stated in pixels rather than rows -- about three short rows, or a
 * long comment and a pledge -- and it is what fills the gap the cycling line used to leave
 * above the charge condition.
 */
const ACTIVITY_VIEWPORT_PX = 150;
/** Slow enough to finish reading a row before it leaves. Px per second, MEASURED against the
 *  track's real height, so a list of long comments crawls at the same speed as a list of
 *  one-line pledges rather than racing through to finish in the same lap. */
const ACTIVITY_SCROLL_PX_PER_SEC = 15;
/** The beat after a manual scroll before the crawl picks up again. */
const ACTIVITY_SCROLL_RESUME_MS = 1800;
/** More than this and the list is a leaderboard with a timer, which the board below already is. */
const ACTIVITY_MAX_ROWS = 8;

interface ActivityItem {
  id: string;
  name: string;
  avatarUrl: string | null;
  /**
   * COPY.recentPledgeVerb, and ONLY a pledge row carries one. A comment row is a name and
   * what that person said; a verb wedged between the two only pushes the sentence further
   * from the person who wrote it.
   */
  verb: string | null;
  /** Pledges only. A vote has no amount and must not be given one. */
  amountLabel: string | null;
  comment: string | null;
  /** Epoch ms, which is what the merge sorts on. */
  at: number;
}

function ActivityRow({ item, echo }: { item: ActivityItem; echo?: boolean }) {
  // Same order as the board's rows: resolve the raw column BEFORE the proxy, or a bare
  // filename renders the podcast placeholder on a person's face (g66/g67).
  const avatar = getAvatarImageUrl(item.avatarUrl ?? undefined) || undefined;

  return (
    <li
      // The echo is the same rows a second time, present only so the crawl can loop without a
      // seam. Reading it aloud would announce every supporter twice.
      aria-hidden={echo || undefined}
      className="flex items-start gap-2.5 py-2"
    >
      <span className="mt-px shrink-0">
        <HexagonVoterAvatar
          src={avatar}
          alt={item.name}
          initials={(item.name || "?")[0]?.toUpperCase() || "?"}
          size="xs"
        />
      </span>
      {/* Four lines, then an ellipsis. A comment is the reason anyone reads this list, so it
          is shown whole where it fits rather than cut to a single line. */}
      <p className="line-clamp-4 min-w-0 flex-1 text-[13px] leading-5 text-[#6f677e] dark:text-gray-400">
        <span className="font-semibold text-[#251633] dark:text-white">{item.name}</span>
        {item.verb ? <> {item.verb}</> : null}
        {item.amountLabel ? (
          <>
            {" "}
            {/* Ink, like the reference's donation list: the amount is a fact in a
                sentence, not an accent (GoFundMe translation, round 2). */}
            <span className="font-semibold tabular-nums text-[#251633] dark:text-white">
              {item.amountLabel}
            </span>
          </>
        ) : null}
        {item.comment ? (
          <span className="text-gray-400 dark:text-gray-500">
            {" “"}
            {item.comment}
            {"”"}
          </span>
        ) : null}
      </p>
    </li>
  );
}

/**
 * THE LIST CRAWLS AND THE READER STILL OWNS IT.
 *
 * The crawl is a CSS transform on a track that holds the rows TWICE, looping by exactly one
 * set -- the compositor pattern the global activity ticker uses, so nothing is animated on
 * the main thread and a long list costs the same as a short one.
 *
 * DURATION COMES FROM THE MEASURED SET, not from the row count. Rows are not a fixed height
 * any more (a comment runs to four lines, a pledge to one), so counting them would make a
 * list of long comments cover far more pixels in the same lap -- the same crawl reading
 * visibly faster on the nominations whose backers had the most to say. The set is measured
 * with a `ResizeObserver`, which also re-times the loop when a webfont lands or the column
 * reflows, and the duration is that height divided by a fixed px-per-second.
 *
 * THE SCROLLER IS REAL. The box is `overflow-y: auto`, so a wheel, a trackpad, a touch drag
 * and the arrow keys all move it. The two motions cannot fight because they use DIFFERENT
 * MECHANISMS: the crawl is a transform, manual movement is `scrollTop`, and this component
 * never writes `scrollTop` itself -- so every scroll event that arrives is the reader's, and
 * it holds the crawl for a beat. Hover and focus hold it for as long as they last.
 *
 * The track's negative bottom margin is what stops the two from adding up to blank space: it
 * removes the duplicate set from the scrollable extent, so the furthest a reader can scroll
 * plus the furthest the crawl can translate lands exactly on the end of the track.
 *
 * REDUCED MOTION gets the rows once, no track, no animation, and the same scroller.
 */
function RecentActivity({
  items,
  reducedMotion,
  onSeeAllBackers,
}: {
  items: ActivityItem[];
  reducedMotion: boolean;
  /** Takes the reader to the Supporters section's Pledging tab. Absent when the page cannot
   *  get them there, and the link is then absent too rather than going nowhere. */
  onSeeAllBackers?: () => void;
}) {
  const [pointerHeld, setPointerHeld] = useState(false);
  const [scrollHeld, setScrollHeld] = useState(false);
  const [setHeight, setSetHeight] = useState(0);
  const resumeTimer = useRef<number | null>(null);
  const setRef = useRef<HTMLUListElement | null>(null);

  useEffect(
    () => () => {
      if (resumeTimer.current !== null) window.clearTimeout(resumeTimer.current);
    },
    []
  );

  // The measurement the loop is timed and clipped by. Read from the FIRST set only: the echo
  // is the same rows again, and halving the track would bake the duplication into a figure
  // that also has to work when there is no duplicate.
  useEffect(() => {
    const node = setRef.current;
    if (!node) return;
    const measure = () => setSetHeight(node.offsetHeight);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [items]);

  const holdForManualScroll = useCallback(() => {
    setScrollHeld(true);
    if (resumeTimer.current !== null) window.clearTimeout(resumeTimer.current);
    resumeTimer.current = window.setTimeout(
      () => setScrollHeld(false),
      ACTIVITY_SCROLL_RESUME_MS
    );
  }, []);

  // Nothing to loop when the rows already fit: a list that crawls past its own end is motion
  // for its own sake. Measured rather than counted, for the same reason the duration is.
  const loops = !reducedMotion && setHeight > ACTIVITY_VIEWPORT_PX;

  return (
    <div className="mt-6">
      <p className="mb-1.5 text-[10px] font-medium uppercase tracking-wider text-gray-500 dark:text-gray-400">
        {COPY.recentActivityLabel}
      </p>
      <div className="relative">
        <div
          tabIndex={0}
          role="group"
          aria-label={COPY.recentActivityLabel}
          onMouseEnter={() => setPointerHeld(true)}
          onMouseLeave={() => setPointerHeld(false)}
          onFocus={() => setPointerHeld(true)}
          onBlur={() => setPointerHeld(false)}
          onScroll={holdForManualScroll}
          className="overflow-y-auto overscroll-contain rounded-md outline-none [scrollbar-width:none] focus-visible:ring-2 focus-visible:ring-dld-gold2/50 [&::-webkit-scrollbar]:hidden"
          style={{ height: ACTIVITY_VIEWPORT_PX }}
        >
          <div
            className={loops ? "animate-scroll-y" : undefined}
            style={
              loops
                ? {
                    animationDuration: `${setHeight / ACTIVITY_SCROLL_PX_PER_SEC}s`,
                    animationPlayState: pointerHeld || scrollHeld ? "paused" : "running",
                    // Takes the echo back out of the scrollable extent, so the furthest a
                    // reader can scroll plus the furthest the crawl can translate lands on
                    // the end of the track rather than past it.
                    marginBottom: -setHeight,
                    willChange: "transform",
                  }
                : undefined
            }
          >
            <ul ref={setRef}>
              {items.map((item) => (
                <ActivityRow key={item.id} item={item} />
              ))}
            </ul>
            {loops && (
              <ul aria-hidden>
                {items.map((item) => (
                  <ActivityRow key={`echo-${item.id}`} item={item} echo />
                ))}
              </ul>
            )}
          </div>
        </div>
        {/* The rows leave and arrive through the paper rather than being cut off at the edge. */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 top-0 h-5"
          style={{ backgroundImage: "linear-gradient(to bottom, var(--pledge-surface), transparent)" }}
        />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 bottom-0 h-5"
          style={{ backgroundImage: "linear-gradient(to top, var(--pledge-surface), transparent)" }}
        />
      </div>
      {/* OUTSIDE the scroller, so the way to the full list never crawls out of reach. This is
          the affordance the ranked board below the card used to carry: it asks the page for
          the Supporters section's Pledging tab, and the page both scrolls there and selects
          the tab (a nonce, so pressing it twice still works after the reader changes tabs). */}
      {onSeeAllBackers && (
        <button
          type="button"
          onClick={onSeeAllBackers}
          className="mt-2 text-[13px] font-medium text-dld-violet underline-offset-4 hover:underline"
        >
          {COPY.seeAllBackers}
        </button>
      )}
    </div>
  );
}

/**
 * THE NEXT RUNG, and it is a marker rather than a promise.
 *
 * `getFOMOMilestone` takes a COUNT, so the total is handed to it in whole dollars: its iconic
 * ladder (250 / 500 / 1,000 / 2,500 ...) reads as money without a second table of rungs being
 * invented here. The two intermediate marks are quarter and half of that goal -- axis marks on
 * a scale, not tiers anybody has to honour.
 */
function GoalRail({
  totalCents,
  goalCents,
  animate,
}: {
  totalCents: number;
  /** Passed in rather than recomputed: the sub-line above the rail names the same figure, and
   *  two calls to the helper is two places for them to drift. */
  goalCents: number;
  animate: boolean;
}) {
  const fill = Math.max(0, Math.min(1, totalCents / goalCents));
  const remainingCents = Math.max(0, goalCents - totalCents);

  return (
    <div
      className="relative pb-[30px]"
      role="img"
      aria-label={COPY.goalRailLabel(formatCents(totalCents), formatCents(goalCents))}
    >
      <div className="relative h-[3px] rounded-sm bg-[#342249]/10 dark:bg-white/10">
        <div
          /* ONE GOLD, not a sweep across three (user testing, 2026-08-26). A 3px rail is far
             too thin to read as a ramp: the gradient only made the fill look like it faded
             out before its own end, which on a progress bar reads as an unfinished render. */
          className="absolute inset-0 origin-left rounded-sm bg-[#EAB655] transition-transform duration-[1300ms] ease-[cubic-bezier(0.2,0,0,1)] motion-reduce:transition-none dark:bg-[#FFCC5F]"
          style={{ transform: `scaleX(${animate ? fill : 0})` }}
        />
        <span className="absolute -top-1 h-[11px] w-px bg-[#342249]/[0.22] dark:bg-white/20" style={{ left: "25%" }} />
        <span className="absolute -top-1 h-[11px] w-px bg-[#342249]/[0.22] dark:bg-white/20" style={{ left: "50%" }} />
        <span
          className="absolute -top-1 h-[11px] w-0.5 bg-[#947845] dark:bg-[#e3bd6a]"
          style={{ left: "calc(100% - 2px)" }}
        />
      </div>
      <div className="absolute inset-x-0 top-4 text-[11px] text-[#6f677e] dark:text-gray-400">
        <span className="absolute -translate-x-1/2 tabular-nums" style={{ left: "25%" }}>
          {formatCents(goalCents * 0.25)}
        </span>
        <span className="absolute -translate-x-1/2 tabular-nums" style={{ left: "50%" }}>
          {formatCents(goalCents * 0.5)}
        </span>
      </div>
      {/* Grey like the tick labels beside it (GoFundMe translation, round 2): the
          remaining figure is wayfinding, not an event, and it was one of five gold
          strings competing on this half of the card. */}
      <div className="absolute right-0 top-4 text-right text-[11px] font-semibold tabular-nums text-[#6f677e] dark:text-gray-400">
        {COPY.goalRemaining(formatCents(remainingCents))}
      </div>
    </div>
  );
}


export function NominationPledgesSection({
  podcastId,
  nomineeProfileId,
  nomineeName,
  pledgeEnabled,
  initialBeneficiary = null,
  commentSignatures = [],
  voteSignatures = [],
  onOpenPledge,
  onSeeAllBackers,
  pledgeFlowReady = false,
  isAdmin = false,
  customTitle,
  onSaveHeading,
  onResetHeading,
  customSubtitle,
  onSaveSubtitle,
  onResetSubtitle,
}: NominationPledgesSectionProps) {
  const headingRef = useRef<EditableSectionHeadingHandle>(null);
  const subheadingRef = useRef<EditableSectionSubheadingHandle>(null);
  const [howOpen, setHowOpen] = useState(false);
  /** Bumped when an admin reassigns the beneficiary, which re-reads the card in place. */
  const [beneficiaryReload, setBeneficiaryReload] = useState(0);
  const reducedMotion = usePrefersReducedMotion();
  const { ref: moneyRef, seen: moneySeen } = useInViewOnce<HTMLDivElement>();

  const { stats, board, isLoading, isError, myPledgeCents, privateBackerCount, allBackersPrivate } =
    useNominationPledgeData({
      podcastId,
      nomineeProfileId,
      enabled: pledgeEnabled,
    });

  /**
   * AR-5's read, and it is the SAME hook the takeover's first step uses, so the two surfaces
   * cannot name different organizations.
   *
   * `podcastId` is passed as null when the show is not taking pledges, which is how the read is
   * switched off without editing a hook this round does not own: with no podcast id it resolves
   * to "unconfigured" and issues no request at all. Only the `ready` state renders anything
   * (see `NominationBeneficiaryCard`) -- absence reads as not-yet, and a failed read says
   * nothing rather than claiming the nomination is closed to pledges.
   */
  const beneficiaryState = useNominationBeneficiary({
    podcastId: pledgeEnabled ? podcastId : null,
    nomineeProfileId,
    reloadToken: beneficiaryReload,
    initialBeneficiary,
  });

  const hasBackers = stats.unique_backers > 0;
  /**
   * THE NEXT RUNG, from the app's own milestone helper.
   *
   * `getFOMOMilestone` takes a COUNT, so the total goes in as whole dollars: its iconic ladder
   * (250 / 500 / 1,000 / 2,500 ...) reads as money without a second table of rungs being
   * invented here, and it is the same helper the vote meter reads.
   */
  const goalCents = getFOMOMilestone(Math.floor(stats.total_amount_cents / 100)) * 100;
  const countedCents = useCountUpCents(
    stats.total_amount_cents,
    moneySeen && hasBackers,
    reducedMotion
  );

  /**
   * The backer stack: named backers in board order, then the people who chose privacy.
   *
   * PRESENCE ONLY for a private backer -- a striped hex and nothing else. Never a name, never
   * an amount, never a timestamp: `private_backer_count` is a count of a CHOICE, and rendering
   * anything beside the hex would be narrating it.
   */
  const fans: HexagonFan[] = useMemo(() => {
    const named = board.entries.map((entry) => ({
      id: entry.backer_id ?? `${entry.rank}-${entry.first_pledged_at}`,
      name: entry.display_name,
      imageUrl: entry.avatar_url,
      amountCents: entry.total_amount_cents,
    }));
    const anonymous = Array.from({ length: Math.max(0, privateBackerCount) }, (_, index) => ({
      id: `private-${index}`,
      name: "",
      isPrivate: true,
    }));
    return [...named, ...anonymous];
  }, [board.entries, privateBackerCount]);

  /**
   * WHAT JUST HAPPENED HERE, from the two reads that know: the pledge board and the
   * comment-bearing votes the page hands down.
   *
   * MERGED ON TIME, which is the only ordering that makes the list what it says it is. The
   * board arrives ranked by amount, so taking its top rows would put a large old pledge above
   * a comment from an hour ago and call the result recent.
   *
   * NO PRIVATE ROW EVER. The board only contains backers who chose to be named -- the RPC
   * leaves the rest out and the section counts them elsewhere without naming them -- and a
   * signature that is not public is dropped here.
   */
  const activityItems = useMemo<ActivityItem[]>(() => {
    const pledged: ActivityItem[] = board.entries.map((entry) => ({
      id: `pledge-${entry.backer_id ?? entry.rank}-${entry.first_pledged_at}`,
      name: entry.display_name,
      avatarUrl: entry.avatar_url,
      verb: COPY.recentPledgeVerb,
      amountLabel: formatCents(entry.total_amount_cents),
      comment: null,
      at: Date.parse(entry.first_pledged_at) || 0,
    }));

    const said: ActivityItem[] = commentSignatures.flatMap((signature) => {
      const comment = signature.comment?.trim();
      if (!comment || !signature.is_public) return [];
      const name =
        signature.display_name?.trim() ||
        `${signature.first_name ?? ""} ${signature.last_name ?? ""}`.trim();
      if (!name) return [];
      return [
        {
          id: `vote-${signature.id}`,
          name,
          avatarUrl: signature.signer?.avatar_url ?? null,
          // No verb: the row is the person and what they said.
          verb: null,
          amountLabel: null,
          comment,
          at: Date.parse(signature.created_at) || 0,
        },
      ];
    });

    return [...pledged, ...said].sort((a, b) => b.at - a.at).slice(0, ACTIVITY_MAX_ROWS);
  }, [board.entries, commentSignatures]);

  /*
   * THE EMPTY BOARD'S FEED, and it is a different list on purpose.
   *
   * With no pledges the column above was a headline over a great deal of paper. The room
   * is not empty in the way that space implied: people have voted, and some said why. So
   * the empty state carries the nomination's own activity — votes and comments, newest
   * first — and the money feed takes the slot back the moment a pledge exists.
   *
   * A VOTE ROW CARRIES NO AMOUNT AND NEVER CAN: `amountLabel` is null on every row built
   * here, so nothing in this list can read as money that was not pledged. Private
   * signatures are dropped exactly as they are above, and a signature with a comment is
   * rendered ONCE, as its comment — the same person is not both "voted" and quoted.
   */
  const emptyBoardActivityItems = useMemo<ActivityItem[]>(() => {
    const quoted = new Set(
      commentSignatures.filter((signature) => signature.comment?.trim()).map((signature) => signature.id)
    );

    const voted: ActivityItem[] = voteSignatures.flatMap((signature) => {
      if (!signature.is_public || quoted.has(signature.id)) return [];
      const name =
        signature.display_name?.trim() ||
        `${signature.first_name ?? ""} ${signature.last_name ?? ""}`.trim();
      if (!name) return [];
      return [
        {
          id: `voted-${signature.id}`,
          name,
          avatarUrl: signature.signer?.avatar_url ?? null,
          verb: COPY.recentVoteVerb,
          amountLabel: null,
          comment: null,
          at: Date.parse(signature.created_at) || 0,
        },
      ];
    });

    const said = activityItems.filter((item) => item.comment !== null);
    return [...said, ...voted].sort((a, b) => b.at - a.at).slice(0, ACTIVITY_MAX_ROWS);
  }, [activityItems, commentSignatures, voteSignatures]);

  const refreshBeneficiary = useCallback(() => setBeneficiaryReload((token) => token + 1), []);

  // The switch in the page has no `default:` branch, so returning null here is how the
  // section disappears for a show that is not taking pledges.
  if (!pledgeEnabled) return null;

  /*
   * THE ADMIN'S WAY TO SET THE RECIPIENT, ON THE CARD THAT NAMES IT.
   *
   * Needs both ids, because the assignment is keyed on (podcast, nominee) and the route takes
   * exactly that pair. Nothing extra gates it: the whole section is already behind the show's
   * `pledge_enabled`, and `isAdmin` is the same state the section header's pencil runs on.
   *
   * `frozen` is a FALLBACK, not the answer. The control reads the admin route's own
   * `freeze_active` (the trigger's predicate plus the non-production override) and renders
   * that; this stats-derived value is what it falls back to while that read has not
   * answered, and it is deliberately one-directional -- `pledge_count` counts confirmed
   * rows, a strict subset of the trigger's `NOT IN ('pending','failed')`, so a true here is
   * always right and a false is never a promise. The admin read lives in the CONTROL rather
   * than here because the control mounts for admins only, and this section renders for
   * every fan.
   */
  const canAdminBeneficiary = isAdmin && Boolean(podcastId) && Boolean(nomineeProfileId);
  const beneficiaryFallbackFrozen = stats.pledge_count > 0;
  const hasCause = beneficiaryState.status === "ready";

  /*
   * WHO RECEIVES THIS MONEY, resolved ONCE and read by both places that now name it: the
   * section's subtitle and the line under the figure. The card in the other column resolves
   * the same organization through the same helper, so all three cannot disagree.
   *
   * `organizationDisplayName` rather than `organization.name`: the admin's presentation name
   * is what a human reads everywhere on this page. The legal name stays what the consent step
   * and a remittance state, which is a different sentence for a different purpose.
   */
  const beneficiaryPending = beneficiaryState.status === "loading";
  const beneficiaryOrganization = hasCause ? beneficiaryState.beneficiary.organization : null;
  const beneficiaryName = beneficiaryOrganization
    ? organizationDisplayName(beneficiaryOrganization)
    : null;

  return (
    <section className="pt-10 sm:pt-16 border-t border-[#342249]/10 dark:border-white/10">
      <V3SectionHeader
        title={DEFAULT_TITLE}
        collapsible={false}
        subtitle={
          <EditableSectionSubheading
            ref={subheadingRef}
            defaultSubtitle={defaultSubtitleFor(beneficiaryName, beneficiaryPending)}
            customSubtitle={customSubtitle}
            onSave={onSaveSubtitle}
          />
        }
        titleNode={(isStuck) => (
          <EditableSectionHeading
            ref={headingRef}
            defaultTitle={DEFAULT_TITLE}
            customTitle={customTitle}
            onSave={onSaveHeading}
            className={isStuck ? "text-xl sm:text-2xl" : undefined}
          />
        )}
        rightContent={
          isAdmin ? (
            <AdminSectionControls
              isAdmin={isAdmin}
              onEditHeading={onSaveHeading ? () => headingRef.current?.enterEdit() : undefined}
              onResetHeading={onResetHeading}
              onEditSubheading={
                onSaveSubtitle ? () => subheadingRef.current?.enterEdit() : undefined
              }
              onResetSubheading={onResetSubtitle}
            />
          ) : undefined
        }
      >
        <div className="space-y-6">
          {/*
            THE REGISTER. One surface, two columns reading left to right — the money
            first, then the cause it flows into (Ankit, 2026-08-26 review: pledge value
            left, beneficiary right, no divider line). NOTHING LIVES ON THE SEAM: three
            connector treatments (a chevron, a dotted stream, a measured thread into the
            org's plate) all failed review as debris, so the link is carried by copy
            instead — the subtitle and the "for {org}" line under the figure both name
            the destination.
            `--pledge-surface` is declared here and read by the fan stack's mat, which has
            to match the paper underneath it or the cut-out illusion dies.
          */}
          <div className="grid overflow-hidden rounded-[28px] border border-[#342249]/10 bg-[#fffdf9] shadow-[0_1px_2px_rgba(37,22,51,0.05),0_12px_32px_rgba(37,22,51,0.07)] [--pledge-surface:#fffdf9] dark:border-white/10 dark:bg-[#171122] dark:shadow-none dark:[--pledge-surface:#171122] lg:grid-cols-[54fr_46fr]">
            {/* ── The money column ────────────────────────────────────────── */}
            <div
              ref={moneyRef}
              className="flex min-w-0 flex-col px-6 pb-7 pt-8 sm:px-11 sm:pb-9 sm:pt-10"
            >
              {isError ? (
                // A failed read says so. Rendering "no pledges yet" over a broken request is
                // the silent failure the envelope rule exists to prevent.
                <p className="text-sm text-gray-500 dark:text-gray-400">{COPY.readFailed}</p>
              ) : isLoading ? (
                <div className="h-14 w-48 animate-pulse rounded bg-gray-100 dark:bg-dld-white/[0.06]" />
              ) : hasBackers ? (
                <>
                  {/*
                   * INK, NOT GOLD (user testing round 2, 2026-08-26).
                   *
                   * Round 1 took this from a three-stop gradient to a solid amber, and the
                   * tester verdict against the GoFundMe reference was still "not clean". The
                   * reference explains why: their raised figure is set in near-black ink, and
                   * the one saturated colour on the card is the Donate button. A themed
                   * number is what made ours read as decoration; the biggest figure on the
                   * page carries itself, and the gold identity now lives in the bar and the
                   * CTA under it instead of in the glyphs.
                   *
                   * No eyebrow above the figure (Ankit, 2026-08-26): the section heading and
                   * the "for {org}" line beneath already say what the number is, so a label
                   * restating it was one more piece of gold with no job.
                   */}
                  <p className="font-author text-[63px] font-bold leading-[0.95] tracking-[-0.03em] tabular-nums text-[#251633] dark:text-white sm:text-[84px] lg:text-[112px]">
                    {formatCents(countedCents)}
                  </p>
                  {/*
                    WHAT THE FIGURE IS FOR, under the figure (user testing, 2026-08-26).
                    Words only -- the little logo plate that used to lead this line was cut in
                    review (2026-08-26), the card beside it already carries the mark. Absent
                    when no beneficiary is assigned: there is nothing to name, and a bare
                    "for" is worse than silence.
                  */}
                  {beneficiaryName ? (
                    <p className="mt-2.5 text-[14.5px] text-[#6f677e] dark:text-gray-400">
                      {COPY.beneficiaryForLead}{" "}
                      <span className="font-semibold text-[#251633] dark:text-white">
                        {beneficiaryName}
                      </span>
                    </p>
                  ) : null}
                  {/* The rung the rail is measured against, stated in words under the figure so
                      the bar is never the only place the goal appears. */}
                  <p className="mt-2.5 text-[15px] tabular-nums text-[#6f677e] dark:text-gray-400">
                    {COPY.nextGoalLine(formatCents(goalCents))}
                  </p>

                  <div className="mt-9">
                    <GoalRail totalCents={stats.total_amount_cents} goalCents={goalCents} animate={moneySeen} />
                  </div>

                  {/* D7: the count travels with the total, always, and it stands beside the faces
                      it counts. The private tally is appended only when someone made that
                      choice — counted, never named. */}
                  <div className="mt-7 flex flex-wrap items-center gap-4">
                    <HexagonFanStack
                      fans={fans}
                      size={44}
                      max={7}
                      totalCount={stats.unique_backers}
                      gapColor="var(--pledge-surface)"
                      ariaLabel={COPY.backerStackLabel}
                    />
                    <p className="text-[13.5px] text-[#6f677e] dark:text-gray-400">
                      {COPY.pledgedByLead}{" "}
                      <span className="font-semibold tabular-nums text-[#251633] dark:text-white">
                        {COPY.backerCountLabel(stats.unique_backers)}
                      </span>
                      {privateBackerCount > 0 ? (
                        <>{", "}{COPY.privateBackerTail(privateBackerCount)}</>
                      ) : null}
                    </p>
                  </div>

                  {activityItems.length > 0 && (
                    <RecentActivity
                      items={activityItems}
                      reducedMotion={reducedMotion}
                      onSeeAllBackers={onSeeAllBackers}
                    />
                  )}
                </>
              ) : (
                <>
                  <p className="font-author text-2xl font-bold leading-snug text-gray-900 dark:text-white sm:text-3xl">
                    {COPY.emptyHeadline}
                  </p>
                  <p className="mt-1.5 max-w-md text-sm leading-relaxed text-gray-600 dark:text-gray-300">
                    {COPY.emptyLead(nomineeName)}
                  </p>

                  {/* No `onSeeAllBackers`: there are none, and a link to an empty tab is
                      worse than no link. */}
                  {emptyBoardActivityItems.length > 0 && (
                    <RecentActivity
                      items={emptyBoardActivityItems}
                      reducedMotion={reducedMotion}
                    />
                  )}
                </>
              )}

              {/* The foot of the column: condition, the way in, and the mechanism behind a
                  chevron. `mt-auto` pins it to the bottom so the two columns end together. */}
              <div className="mt-auto pt-8">
                <p className="max-w-[38ch] text-[13px] text-[#6f677e] dark:text-gray-400">
                  {PLEDGE_CHARGE_CONDITION_SHORT}
                </p>

                {/* ONE CTA, FOR EVERYONE (AR-1).
                    This was a four-arm ladder: a signed-out visitor was told to sign in and vote,
                    a signed-in visitor who had not voted got a "Vote for this nomination first"
                    button, and only then did Pledge appear. Every one of those sentences is false
                    now. The takeover collects first name / last name / email when it holds no
                    identity and WRITES THE VOTE at its own submission, before it prepares the
                    pledge, so a signed-out fan who has never voted can pledge from here and the
                    server's has-voted gate is satisfied rather than worked around.

                    What still gates is `pledgeFlowReady`, and only that: with the cutover flag off
                    there is no takeover to open, so the reads stay and the invitation goes. An
                    affordance that cannot keep its promise is worse than an absent one. */}
                {!pledgeFlowReady ? null : myPledgeCents > 0 ? (
                  <p className="mt-4 text-sm font-medium text-gray-900 dark:text-white">
                    {COPY.yourPledge(formatCents(myPledgeCents))}
                  </p>
                ) : (
                  <button
                    type="button"
                    onClick={onOpenPledge}
                    className={`mt-4 inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-full px-11 text-base font-bold transition-transform duration-300 active:scale-[0.98] ${BACKING_FILL_PLEDGE}`}
                  >
                    {/* The same giving-heart the sign card's Pledge control wears, so the act
                        has one face wherever it is offered. */}
                    <HandHeart aria-hidden="true" className="h-5 w-5" />
                    {COPY.cta}
                  </button>
                )}

                <div className="mt-4">
                  <button
                    type="button"
                    onClick={() => setHowOpen((open) => !open)}
                    aria-expanded={howOpen}
                    className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-[#6f677e] transition-colors duration-300 hover:text-[#251633] dark:text-gray-400 dark:hover:text-white"
                  >
                    {COPY.disclosureToggle}
                    <ChevronDown
                      className={`h-3 w-3 transition-transform duration-300 ${howOpen ? "rotate-180" : ""}`}
                      aria-hidden
                    />
                  </button>

                  {/* Every sentence here comes from lib/pledging/copy.ts (D5). A retyped
                      mechanism sentence is how two surfaces end up describing one product
                      differently. The list is rendered WHOLE: the comp draws three bullets and
                      the canonical list has five, and condensing the mechanism is a copy
                      decision, not a layout one. */}
                  {howOpen && (
                    <div className="mt-3 border-t border-[#342249]/10 pt-3 dark:border-white/10">
                      <ul className="grid max-w-[46ch] gap-2 text-[13px] leading-[1.55] text-[#6f677e] dark:text-gray-400">
                        {HOW_PLEDGING_WORKS.map((line) => (
                          <li key={line} className="flex gap-2">
                            <span aria-hidden className="text-[#947845] dark:text-[#e3bd6a]">
                              &bull;
                            </span>
                            <span>{line}</span>
                          </li>
                        ))}
                      </ul>
                      <p className="mt-3 max-w-[46ch] text-[13px] leading-[1.55] text-gray-500 dark:text-gray-500">
                        {PLEDGE_NOT_DEDUCTIBLE_SENTENCE}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* ── Where the earmark goes (AR-5), downstream of the money. On mobile
                the halves stack and a hairline stands between them. */}
            {hasCause ? (
              <div className="relative min-w-0 border-t border-[#342249]/10 dark:border-white/10 lg:border-t-0">
                                <NominationBeneficiaryCard
                  beneficiary={beneficiaryState.beneficiary}
                  adminControl={
                    canAdminBeneficiary ? (
                      <NominationBeneficiaryAdminControl
                        podcastId={podcastId!}
                        nomineeProfileId={nomineeProfileId!}
                        currentOrganizationId={beneficiaryState.beneficiary.organization.id}
                        frozen={beneficiaryFallbackFrozen}
                        onSaved={refreshBeneficiary}
                      />
                    ) : undefined
                  }
                />
              </div>
            ) : canAdminBeneficiary ? (
              /* No card to hang it on, and that is the state most worth acting on: a fan is
                 told nothing here, and an admin is told the recipient is missing. No arrow
                 either — there is no destination to point at yet. */
              <div className="min-w-0 border-t border-[#342249]/10 p-6 dark:border-white/10 lg:border-t-0">
                <NominationBeneficiaryAdminSlot
                  podcastId={podcastId!}
                  nomineeProfileId={nomineeProfileId!}
                  frozen={beneficiaryFallbackFrozen}
                  onSaved={refreshBeneficiary}
                />
              </div>
            ) : null}

          </div>

          {/* Every backer chose not to be named: the total is real and nobody can be named,
              which without a sentence looks like a fault in the money column.
              GATED ON `allBackersPrivate`, not merely on an empty board: a board can also be
              empty because the only countable pledges are declined charges, and "every backer
              chose not to be named" would then be false about all of them. In that case
              nothing is said, which attributes nothing. */}
          {board.entries.length === 0 && allBackersPrivate && !isLoading && !isError && (
            <p className="text-[13px] text-gray-500 dark:text-gray-400">
              {COPY.allPrivate(stats.unique_backers)}
            </p>
          )}
        </div>
      </V3SectionHeader>
    </section>
  );
}
