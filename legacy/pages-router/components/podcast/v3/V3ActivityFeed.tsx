"use client";

import React, { useState, useEffect, useRef, useLayoutEffect } from "react";
import { ChevronUp, Wand2, Lightbulb, HelpCircle, Share2, DollarSign, MessageSquare, Zap } from "lucide-react";
import type { V3Activity } from "./types";
import type { ShareContext } from "./V3ShareModal";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { TimeAgoDisplay } from "@/components/ui/atoms/TimeAgoDisplay";
import { formatCents } from "@/lib/pledging/shared";
import { firstChar } from "@/utils/utils";

const POPOVER_WIDTH = 288; // w-72

type FeedTone = "default" | "live";
const POPOVER_GAP = 8;

/**
 * GOLD IS PLEDGE, BLUE IS BOOST — the same pairing as the backing-row buttons
 * (`components/nomination/backingButtonFill.ts`) and the money chips in the
 * supporters rail. The feed used to paint a pledge emerald and a boost gold, so
 * the ticker taught one colour language and the rest of the page another.
 */
const ACTIVITY_CONFIG: Record<string, { icon: React.ElementType; badgeBg: string; verb: string; label: string }> = {
  vote: { icon: Wand2, badgeBg: "bg-dld-violet", verb: "voted for", label: "Vote" },
  topic: { icon: Lightbulb, badgeBg: "bg-amber-500", verb: "suggested", label: "Topic" },
  question: { icon: HelpCircle, badgeBg: "bg-cyan-500", verb: "asked", label: "Question" },
  share: { icon: Share2, badgeBg: "bg-green-500", verb: "shared", label: "Share" },
  pledge: { icon: DollarSign, badgeBg: "bg-dld-gold2", verb: "pledged for", label: "Pledge" },
  comment: { icon: MessageSquare, badgeBg: "bg-orange-500", verb: "commented", label: "Comment" },
};

// Boost activity is injected client-side and flagged via `item.boosted` (rather
// than a `type`) so the shared V3Activity union stays compatible everywhere.
const BOOST_CONFIG = { icon: Zap, badgeBg: "bg-sky-600", verb: "boosted", label: "Boost" };

/** Teal is a vote, gold a pledge, blue a boost. One resolver so the chip and its
 *  popover can never disagree about what kind of support a row states. */
function ringVariantFor(item: V3Activity): "teal" | "gold" | "blue" {
  if (item.boosted) return "blue";
  return item.type === "pledge" ? "gold" : "teal";
}

/**
 * The money on a row, in cents, or null when there is none to state.
 *
 * The two amount fields stay separate (see `V3Activity`): a boost row is
 * `{ type: "pledge", boosted: true }`, so reading one field for both kinds would
 * make a boost and a pledge indistinguishable. A row with no amount returns null
 * rather than 0 — an amount we were not given is not an amount of zero.
 */
function moneyFor(item: V3Activity): { cents: number; verb: string; isBoost: boolean } | null {
  if (item.boosted) {
    return typeof item.boostAmountCents === "number" && item.boostAmountCents > 0
      ? { cents: item.boostAmountCents, verb: "boosted", isBoost: true }
      : null;
  }
  if (item.type !== "pledge") return null;
  return typeof item.pledgeAmountCents === "number" && item.pledgeAmountCents > 0
    ? { cents: item.pledgeAmountCents, verb: "pledged", isBoost: false }
    : null;
}

function activityToShareContext(item: V3Activity): ShareContext {
  switch (item.type) {
    case "vote":
      return { type: "nominee", name: item.target || "", xHandle: "", field: "", voteCount: 0, rank: 0 };
    case "topic":
      return { type: "topic", text: item.detail || item.target || "", topicType: "statement", upvotes: 0, submitter: item.actor.name };
    case "question":
      return { type: "topic", text: item.detail || item.target || "", topicType: "question", upvotes: 0, submitter: item.actor.name };
    case "comment":
      return { type: "commentary", text: item.detail || item.target || "", authorName: item.actor.name, upvotes: 0, tags: [] };
    case "pledge":
      return { type: "podcast" };
    case "share":
    default:
      return { type: "podcast" };
  }
}

function ActivityItem({
  item,
  onHover,
  onShare,
  disablePopover,
  hideVoteTarget,
  verbOverrides,
  tone = "default",
}: {
  item: V3Activity;
  onHover: (item: V3Activity | null, element: HTMLElement | null) => void;
  onShare?: (context: ShareContext) => void;
  disablePopover?: boolean;
  hideVoteTarget?: boolean;
  verbOverrides?: Partial<Record<string, string>>;
  tone?: FeedTone;
}) {
  const [isHovered, setIsHovered] = useState(false);
  const live = tone === "live";
  const chipRef = useRef<HTMLDivElement>(null);
  const config = item.boosted ? BOOST_CONFIG : (ACTIVITY_CONFIG[item.type] || ACTIVITY_CONFIG.vote);
  const Icon = config.icon;
  const isVote = item.type === "vote";
  const overriddenVerb = verbOverrides?.[item.type];
  const verb = overriddenVerb ?? (isVote && hideVoteTarget ? "voted" : config.verb);
  const showTarget = item.target && !(isVote && hideVoteTarget);
  const money = moneyFor(item);
  return (
    <div
      ref={chipRef}
      // The amount also rides a native title, so the value is reachable on hover
      // even where the popover is switched off (and for a keyboard/AT reader).
      title={money ? `${item.actor.name} ${money.verb} ${formatCents(money.cents)}` : undefined}
      className={
        live
          ? "flex h-10 items-center gap-2.5 pl-1.5 pr-3.5 rounded-full bg-gray-100 border border-gray-200 flex-shrink-0 transition-colors duration-200 hover:bg-gray-200/70 hover:border-gray-300 dark:bg-white/[0.06] dark:border-white/[0.09] dark:hover:bg-white/[0.12] dark:hover:border-white/25"
          : "flex items-center gap-2 pl-2 pr-3 py-1.5 rounded-full dark:backdrop-blur-sm bg-white shadow-sm dark:shadow-none dark:bg-dld-white/[0.04] border border-gray-200 dark:border-dld-white/10 flex-shrink-0 transition-all duration-200 hover:bg-gray-100 dark:hover:bg-dld-white/[0.08] hover:border-gray-300 dark:hover:border-dld-white/20"
      }
      onMouseEnter={() => { setIsHovered(true); if (!disablePopover) onHover(item, chipRef.current); }}
      onMouseLeave={() => { setIsHovered(false); if (!disablePopover) onHover(null, null); }}
    >
      {/* Avatar with icon badge */}
      <div className="relative flex-shrink-0">
        <HexagonVoterAvatar
          // The raw stored value: the avatar resolves and proxies it itself (proxying it here would proxy twice).
          src={item.actor.avatar || undefined}
          alt={item.actor.name}
          initials={firstChar(item.actor.name)}
          size={live ? "sm" : "xs"}
          variant={ringVariantFor(item)}
        />
        {/* Icon badge overlapping bottom-right */}
        <div className={`absolute -bottom-0.5 -right-1 w-3.5 h-3.5 rounded-full ${config.badgeBg} flex items-center justify-center ring-[1.5px] ${live ? "ring-gray-100 dark:ring-gray-900" : "ring-white dark:ring-[#0e0b16]"}`}>
          <Icon className="w-2 h-2 text-white" />
        </div>
      </div>

      {/* Content — single line */}
      <span className={live ? "text-[13px] text-gray-600 dark:text-white/55 whitespace-nowrap" : "text-[11px] text-gray-500 dark:text-gray-400 whitespace-nowrap"}>
        <span className={live ? "font-semibold text-gray-900 dark:text-white" : "font-medium text-gray-800 dark:text-gray-200"}>{item.actor.name}</span>
        {" "}{verb}
        {showTarget && (
          <>
            {" "}<span className={live ? "font-semibold text-dld-goldInk" : "text-gray-700 dark:text-gray-300"}>{item.target}</span>
          </>
        )}
      </span>

      {/* Boosted pill — blue, matching the boost buttons and the rail's boost chip. */}
      {item.boosted && (
        <span className="inline-flex shrink-0 items-center rounded-full bg-[#E3EEF7] px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide text-[#215D86] dark:bg-[rgba(56,189,248,0.14)] dark:text-[#8FCDF0]">
          Boosted
        </span>
      )}

      {/* Time / Share — overlaid so pill size doesn't change. A feed with no share handler keeps the time. */}
      <span className="relative flex-shrink-0 flex items-center">
        <TimeAgoDisplay
          timestamp={item.createdAt}
          className={`${live ? "text-[11px] text-gray-500 dark:text-white/40 tabular-nums" : "text-[10px] text-gray-400 dark:text-gray-600"} whitespace-nowrap transition-opacity ${isHovered && onShare ? "opacity-0" : "opacity-100"}`}
          skeletonClassName="inline-block h-2 w-7 rounded-full bg-gray-200 dark:bg-white/10 animate-pulse"
        />
        {onShare && (
          <button
            onClick={(e) => { e.stopPropagation(); onShare(activityToShareContext(item)); }}
            className={`absolute inset-0 flex items-center justify-center text-gray-500 dark:text-gray-400 hover:text-dld-violet transition-opacity ${isHovered ? "opacity-100" : "opacity-0 pointer-events-none"}`}
            title="Share"
          >
            <Share2 className="w-3 h-3" />
          </button>
        )}
      </span>
    </div>
  );
}

interface V3ActivityFeedProps {
  activities: V3Activity[];
  onShare?: (context: ShareContext) => void;
  speed?: number; // px/s, default 30
  disablePopover?: boolean;
  hideVoteTarget?: boolean;
  hideFades?: boolean;
  /** Override the verb for specific activity types — e.g. `{ pledge: "backed" }`. */
  verbOverrides?: Partial<Record<string, string>>;
  /** "live" is the larger chip on the live band's own card (V3LiveActivityBand); the default sits on the page itself. */
  tone?: FeedTone;
}

export function V3ActivityFeed({ activities, onShare, speed = 30, disablePopover, hideVoteTarget, hideFades, verbOverrides, tone = "default" }: V3ActivityFeedProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [isPaused, setIsPaused] = useState(false);
  // Duration (s) for the marquee to travel one content set at `speed` px/s. Measured
  // from layout once (and on resize), NOT computed per frame -- see the CSS-animation
  // note on the scroll container below.
  const [durationS, setDurationS] = useState<number | null>(null);
  const [hoveredItem, setHoveredItem] = useState<V3Activity | null>(null);
  const [hoveredElement, setHoveredElement] = useState<HTMLElement | null>(null);
  const [popoverStyle, setPopoverStyle] = useState<{ left: number; bottom: number } | null>(null);

  // Stop the rAF loop when the feed is scrolled out of view.
  // Without this the animation burns CPU at 60fps even when invisible.
  const isVisibleRef = useRef(true);
  const [isVisible, setIsVisible] = useState(true);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        isVisibleRef.current = entry.isIntersecting;
        setIsVisible(entry.isIntersecting);
      },
      { threshold: 0 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const duplicatedActivities =
    activities.length < 3
      ? activities
      : [...activities, ...activities, ...activities];

  // Marquee is a CSS transform animation (compositor-driven), NOT a per-frame rAF loop.
  // The old rAF version wrote a translateX every frame and so pinned the main thread at
  // ~60fps forever -- even while the page sat idle (profiler-flagged). Here we measure
  // one content set's width once (and on resize) to derive the duration for a constant
  // `speed` px/s; the browser animates it off the main thread. Hover / off-screen just
  // toggle animation-play-state, and reduced-motion is honored via the @media override.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el || activities.length < 3) {
      setDurationS(null); // <3 items aren't triplicated, so there's nothing to loop
      return;
    }
    const measure = () => {
      const singleSetWidth = el.scrollWidth / 3; // duplicatedActivities renders 3 copies
      setDurationS(singleSetWidth > 0 ? singleSetWidth / speed : null);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [activities.length, speed]);

  const handleItemHover = (item: V3Activity | null, element: HTMLElement | null) => {
    setHoveredItem(item);
    setHoveredElement(element);
    setIsPaused(Boolean(item));
  };

  useLayoutEffect(() => {
    if (!hoveredItem || !hoveredElement || !containerRef.current) {
      setPopoverStyle(null);
      return;
    }
    const container = containerRef.current;
    const chip = hoveredElement;
    const containerRect = container.getBoundingClientRect();
    const chipRect = chip.getBoundingClientRect();

    const chipCenterX = chipRect.left - containerRect.left + chipRect.width / 2;
    let left = chipCenterX - POPOVER_WIDTH / 2;
    left = Math.max(0, Math.min(containerRect.width - POPOVER_WIDTH, left));

    const chipTop = chipRect.top - containerRect.top;
    const bottom = containerRect.height - chipTop + POPOVER_GAP;

    setPopoverStyle({ left, bottom });
  }, [hoveredItem, hoveredElement]);

  if (activities.length === 0) return null;

  return (
    <div>
      {/* Marquee keyframe. -33.3333% == exactly one of the three duplicated content
          sets, so the loop is seamless. Global (not scoped) so the inline animationName
          on the scroll container resolves it. Reduced-motion users get a no-op. */}
      <style jsx global>{`
        @keyframes v3-activity-marquee {
          from { transform: translateX(0); }
          to { transform: translateX(-33.3333%); }
        }
        @media (prefers-reduced-motion: reduce) {
          @keyframes v3-activity-marquee {
            from { transform: translateX(0); }
            to { transform: translateX(0); }
          }
        }
      `}</style>
      <div className="relative">
        {/* Hover detail card — positioned over the hovered chip, clamped to container */}
        {!disablePopover && hoveredItem && popoverStyle && (() => {
          const hConfig = hoveredItem.boosted ? BOOST_CONFIG : (ACTIVITY_CONFIG[hoveredItem.type] || ACTIVITY_CONFIG.vote);
          const HIcon = hConfig.icon;
          const hMoney = moneyFor(hoveredItem);
          return (
            <div
              className="pointer-events-none absolute z-50"
              style={{ left: popoverStyle.left, bottom: popoverStyle.bottom }}
            >
              <div
                className={
                  tone === "live"
                    ? "w-72 bg-white p-3.5 rounded-xl shadow-[0_24px_60px_-20px_rgba(26,20,40,0.35)] border border-gray-200 dark:bg-[#17122a] dark:shadow-[0_24px_60px_-20px_rgba(0,0,0,0.8)] dark:border-white/10"
                    : "w-72 dark:backdrop-blur-md bg-white dark:shadow-none dark:bg-dld-white/[0.05] p-3.5 rounded-xl shadow-2xl border border-gray-200 dark:border-dld-white/10"
                }
              >
                <div className="space-y-2.5">
                  <div className="flex items-center gap-2.5">
                    <div className="relative flex-shrink-0">
                      <HexagonVoterAvatar src={hoveredItem.actor.avatar || undefined} alt={hoveredItem.actor.name} initials={firstChar(hoveredItem.actor.name)} size="sm" variant={ringVariantFor(hoveredItem)} />
                      <div className={`absolute -bottom-0.5 -right-1 w-3.5 h-3.5 rounded-full ${hConfig.badgeBg} flex items-center justify-center ring-[1.5px] ring-white dark:ring-gray-900`}>
                        <HIcon className="w-2 h-2 text-white" />
                      </div>
                    </div>
                    <div className="flex-1 min-w-0">
                      <span className="text-sm font-semibold text-gray-900 dark:text-white truncate block">{hoveredItem.actor.name}</span>
                      <span className="text-[11px] text-gray-500">
                        {hConfig.verb}{hoveredItem.target ? ` ${hoveredItem.target}` : ""}
                      </span>
                    </div>
                    <TimeAgoDisplay timestamp={hoveredItem.createdAt} className="text-[10px] text-gray-400 dark:text-gray-600 flex-shrink-0" />
                  </div>

                  {/*
                    THE MONEY, ON HOVER. The chip itself stays one line at a fixed
                    size — a permanent amount would resize every money row in a
                    marquee whose duration is measured from content width — so the
                    value lives here, gold for a pledge and blue for a boost.
                  */}
                  {hMoney && (
                    <div className="flex items-center gap-1.5">
                      <span
                        className={
                          hMoney.isBoost
                            ? "inline-flex items-center rounded-full border border-[rgba(2,132,199,0.28)] bg-[#E3EEF7] px-2 py-0.5 text-[11px] font-semibold tabular-nums text-[#215D86] dark:border-[rgba(56,189,248,0.3)] dark:bg-[rgba(56,189,248,0.14)] dark:text-[#8FCDF0]"
                            : "inline-flex items-center rounded-full border border-[rgba(148,120,69,0.4)] bg-gradient-to-r from-dld-gold1/20 via-dld-gold2/20 to-dld-gold3/20 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-dld-goldInk"
                        }
                      >
                        {formatCents(hMoney.cents)} {hMoney.verb}
                      </span>
                    </div>
                  )}

                  {(hoveredItem.detail || hoveredItem.target) && (
                    <div className="pt-2 border-t border-gray-100 dark:border-dld-white/5">
                      {hoveredItem.detail && (
                        <p className="text-xs leading-relaxed text-gray-700 dark:text-gray-300">
                          {hoveredItem.detail}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })()}

        {/* Scrolling carousel */}
        <div ref={containerRef} className="relative overflow-hidden">
          {/* Left fade */}
          {!hideFades && <div className={`absolute left-0 top-0 bottom-0 w-12 bg-gradient-to-r ${tone === "live" ? "from-white dark:from-gray-900" : "from-white dark:from-[#0e0b16]"} to-transparent z-10 pointer-events-none`} />}
          {/* Right fade */}
          {!hideFades && <div className={`absolute right-0 top-0 bottom-0 w-12 bg-gradient-to-l ${tone === "live" ? "from-white dark:from-gray-900" : "from-white dark:from-[#0e0b16]"} to-transparent z-10 pointer-events-none`} />}

          {/* `w-max` IS LOAD-BEARING, not a tidy-up.
              The keyframe travels `translateX(-33.3333%)`, and a percentage translate resolves
              against the element's OWN border-box width. Without `w-max` this is a block-level
              flex row, so its box is clamped to the parent (measured 342px on a 390px phone,
              924px at 1440) while ~19,000px of chips overflow it. The animation therefore moved
              33% of 342px instead of 33% of the content: 114px over the full 565s duration, or
              0.2px/s against the 30px/s the duration was computed for -- about 165x too slow,
              and NARROWER VIEWPORTS WERE PROPORTIONALLY SLOWER, which is why this read as
              "scrolls on desktop, frozen on mobile". Sizing the box to its content makes
              -33.3333% exactly one of the three copies again, so `durationS` (= oneSetWidth /
              speed) finally means px/s and both viewports run at the same real speed. */}
          <div
            ref={scrollRef}
            className="flex w-max items-center gap-2.5 py-1 px-4"
            style={
              durationS
                ? {
                    willChange: "transform",
                    animationName: "v3-activity-marquee",
                    animationDuration: `${durationS}s`,
                    animationTimingFunction: "linear",
                    animationIterationCount: "infinite",
                    animationPlayState: isPaused || !isVisible ? "paused" : "running",
                  }
                : undefined
            }
          >
            {duplicatedActivities.map((activity, idx) => (
              <ActivityItem
                key={`${activity.id}-${idx}`}
                item={activity}
                onHover={handleItemHover}
                onShare={onShare}
                disablePopover={disablePopover}
                hideVoteTarget={hideVoteTarget}
                verbOverrides={verbOverrides}
                tone={tone}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
