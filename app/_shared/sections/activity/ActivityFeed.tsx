import { Fragment } from "react";
import { DollarSign, HelpCircle, Lightbulb, MessageSquare, Share2, Wand2, Zap } from "lucide-react";
import type { V3Activity } from "@/lib/podcast/v3Types";
import { formatCents } from "@/lib/pledging/shared";
import { firstChar, formatRelativeTime } from "@/utils/utils";
import { HexagonVoterAvatar, type HexVariant } from "../../primitives/avatars";
import { FeedHover } from "./FeedHover";
import type { FeedCardData } from "./FeedHoverCard";
import styles from "./ActivityFeed.module.css";

/**
 * THE ACTIVITY TICKER — the server copy of `components/podcast/v3/V3ActivityFeed.tsx`,
 * shared by the nomination page's Pulse block and the podcast page's hero.
 *
 * The marquee is the global `.ticker-marquee` keyframe (translateX(-50%)) over an
 * even number of copies of the row set, so -50% is a whole number of sets and
 * the loop is seamless. Chip styles live in `ActivityFeed.module.css` because
 * the chip repeats dozens of times and server markup is paid twice. The
 * original measures one set's width to run at `speed` px/s; with no JS here the
 * width is estimated from the chip text (see `estimateSetWidth`) and the
 * duration set inline. The hover card is drawn on demand (`FeedHover`).
 *
 * `shareAttrs` wires a chip's hover share button to the page's own share
 * dialog (delegated `data-*` attributes); without it there is no button and
 * the time stays on hover, as the original draws a feed with no share handler.
 *
 * `tone="live"` is the larger chip the live band (`sections/play/LiveBand`)
 * sets on its own card: the original's `tone` prop.
 */

export type FeedTone = "default" | "live";

type IconKey = FeedCardData["icon"];
const ACTIVITY_CONFIG: Record<string, { icon: IconKey; badgeBg: string; verb: string }> = {
  vote: { icon: "vote", badgeBg: "bg-dld-violet", verb: "voted for" },
  topic: { icon: "topic", badgeBg: "bg-amber-500", verb: "suggested" },
  question: { icon: "question", badgeBg: "bg-cyan-500", verb: "asked" },
  share: { icon: "share", badgeBg: "bg-green-500", verb: "shared" },
  pledge: { icon: "pledge", badgeBg: "bg-dld-gold2", verb: "pledged for" },
  comment: { icon: "comment", badgeBg: "bg-orange-500", verb: "commented" },
};
const BOOST_CONFIG = { icon: "boost" as IconKey, badgeBg: "bg-sky-600", verb: "boosted" };

/*
 * The chip icons are drawn once, as <symbol>s, and every chip <use>s them: the
 * same lucide glyphs, ~100 bytes a chip instead of ~450 (paid twice).
 */
const ICON_GLYPHS: Record<IconKey, React.ElementType> = {
  vote: Wand2,
  topic: Lightbulb,
  question: HelpCircle,
  share: Share2,
  pledge: DollarSign,
  comment: MessageSquare,
  boost: Zap,
};

function IconDefs({ keys }: { keys: IconKey[] }) {
  return (
    <svg width="0" height="0" className="absolute" aria-hidden focusable="false">
      <defs>
        {keys.map((key) => {
          const Glyph = ICON_GLYPHS[key];
          return (
            <symbol key={key} id={`activity-icon-${key}`} viewBox="0 0 24 24">
              <Glyph />
            </symbol>
          );
        })}
      </defs>
    </svg>
  );
}

function Icon({ name, className }: { name: IconKey; className: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden>
      <use href={`#activity-icon-${name}`} />
    </svg>
  );
}

const configFor = (item: V3Activity) => (item.boosted ? BOOST_CONFIG : ACTIVITY_CONFIG[item.type] || ACTIVITY_CONFIG.vote);

function ringVariantFor(item: V3Activity): HexVariant {
  if (item.boosted) return "blue";
  return item.type === "pledge" ? "gold" : "teal";
}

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

const timeAgo = (ts: string) => (ts ? formatRelativeTime(ts) : "");

function chipVerb(item: V3Activity, hideVoteTarget: boolean) {
  const isVote = item.type === "vote";
  return {
    verb: isVote && hideVoteTarget ? "voted" : configFor(item).verb,
    showTarget: !!item.target && !(isVote && hideVoteTarget),
  };
}

/*
 * One set's rendered width, estimated. Chip = pl-2 + pr-3 + 2px border (22) +
 * avatar (24) + gap-2 between each child (8); 11px text at ~5.9px/char; the
 * Boosted pill ~52px; the 10px timestamp at ~5.3px/char; gap-2.5 (10) between
 * chips. Measured against the original's chips this lands within ~5%, so the
 * speed is `speed` px/s to that tolerance.
 */
function estimateSetWidth(items: V3Activity[], hideVoteTarget: boolean, live: boolean): number {
  if (live) return estimateLiveSetWidth(items, hideVoteTarget);
  return items.reduce((sum, item) => {
    const { verb, showTarget } = chipVerb(item, hideVoteTarget);
    const chars = item.actor.name.length + 1 + verb.length + (showTarget ? 1 + (item.target?.length ?? 0) : 0);
    const pill = item.boosted ? 8 + 52 : 0;
    const time = 8 + timeAgo(item.createdAt).length * 5.3;
    return sum + 22 + 24 + 8 + chars * 5.9 + pill + time + 10;
  }, 0);
}

/*
 * The live chip: pl-1.5 + pr-3.5 + 2px border (22) + avatar (32) + gap-2.5
 * between each child (10); 13px text at ~7px/char; the 11px timestamp at
 * ~5.9px/char; gap-2.5 (10) between chips.
 */
function estimateLiveSetWidth(items: V3Activity[], hideVoteTarget: boolean): number {
  return items.reduce((sum, item) => {
    const { verb, showTarget } = chipVerb(item, hideVoteTarget);
    const chars = item.actor.name.length + 1 + verb.length + (showTarget ? 1 + (item.target?.length ?? 0) : 0);
    const pill = item.boosted ? 10 + 52 : 0;
    const time = 10 + timeAgo(item.createdAt).length * 5.9;
    return sum + 22 + 32 + 10 + chars * 7 + pill + time + 10;
  }, 0);
}

type ShareAttrs = (item: V3Activity) => Record<string, string>;

function ActivityChip({
  item,
  index,
  hideVoteTarget,
  shareAttrs,
  live,
}: {
  item: V3Activity;
  index?: number;
  hideVoteTarget: boolean;
  shareAttrs?: ShareAttrs;
  live: boolean;
}) {
  const config = configFor(item);
  const { verb, showTarget } = chipVerb(item, hideVoteTarget);
  const money = moneyFor(item);
  const time = timeAgo(item.createdAt);

  return (
    <div
      data-i={index}
      title={money ? `${item.actor.name} ${money.verb} ${formatCents(money.cents)}` : undefined}
      className={live ? styles.chipLive : styles.chip}
    >
      <div className={styles.avatarWrap}>
        {/* The raw stored value: the avatar resolves and proxies it itself. */}
        <HexagonVoterAvatar src={item.actor.avatar || null} initials={firstChar(item.actor.name)} size={live ? "sm" : "xs"} variant={ringVariantFor(item)} />
        <div className={`${live ? styles.badgeLive : styles.badge} ${config.badgeBg}`}>
          <Icon name={config.icon} className={styles.badgeIcon} />
        </div>
      </div>

      <span className={live ? styles.textLive : styles.text}>
        <span className={live ? styles.actorLive : styles.actor}>{item.actor.name}</span> {verb}
        {showTarget && (
          <>
            {" "}
            <span className={live ? styles.targetLive : styles.target}>{item.target}</span>
          </>
        )}
      </span>

      {item.boosted && <span className={styles.boosted}>Boosted</span>}

      {/* Time / Share, overlaid so the pill never resizes. A feed with no share handler keeps the time. */}
      <span className={styles.timeWrap}>
        <span className={`${live ? styles.timeLive : styles.time}${shareAttrs ? ` ${styles.timeHides}` : ""}`}>{time}</span>
        {shareAttrs && (
          <button type="button" {...shareAttrs(item)} className={styles.share} title="Share">
            <Icon name="share" className="w-3 h-3" />
          </button>
        )}
      </span>
    </div>
  );
}

/** What the hover card (`FeedHover`) shows for one activity. */
function cardFor(item: V3Activity, live: boolean): FeedCardData {
  const config = configFor(item);
  const money = moneyFor(item);
  return {
    name: item.actor.name,
    initial: firstChar(item.actor.name),
    image: item.actor.avatar || null,
    live,
    variant: ringVariantFor(item),
    icon: config.icon,
    badgeBg: config.badgeBg,
    verb: `${config.verb}${item.target ? ` ${item.target}` : ""}`,
    time: timeAgo(item.createdAt),
    money: money ? { text: `${formatCents(money.cents)} ${money.verb}`, isBoost: money.isBoost } : null,
    detail: item.detail || null,
    showDetail: !!(item.detail || item.target),
  };
}

export function ActivityFeed({
  activities,
  speed,
  disablePopover = false,
  hideVoteTarget = false,
  hideFades = false,
  shareAttrs,
  tone = "default",
}: {
  activities: V3Activity[];
  speed: number;
  disablePopover?: boolean;
  hideVoteTarget?: boolean;
  hideFades?: boolean;
  shareAttrs?: ShareAttrs;
  tone?: FeedTone;
}) {
  if (activities.length === 0) return null;
  const live = tone === "live";
  const fade = live ? "from-white dark:from-gray-900" : "from-white dark:from-[#0e0b16]";
  const loops = activities.length >= 3;
  // The .ticker-marquee keyframe shifts the track by -50%, so it holds an EVEN
  // number of sets: the fewest that still fill the widest lane (~1000px) with
  // no gap at the loop point. Usually two — every extra copy is paid twice,
  // in the HTML and again in the RSC payload.
  const setWidth = estimateSetWidth(activities, hideVoteTarget, live);
  const copies = loops ? 2 * Math.max(1, Math.ceil(1000 / Math.max(setWidth, 1))) : 1;
  // One set of chips, rendered `copies` times: the same element array in every copy, so the RSC
  // payload sends the set once and each further copy as a reference (the HTML still has them all).
  const set = activities.map((activity, idx) => (
    <ActivityChip
      key={`${activity.id}-${idx}`}
      item={activity}
      index={disablePopover ? undefined : idx}
      hideVoteTarget={hideVoteTarget}
      shareAttrs={shareAttrs}
      live={live}
    />
  ));
  const durationS = loops && speed > 0 ? ((copies / 2) * setWidth) / speed : null;
  const inner = (
    <>
      {!hideFades && (
        <div className={`absolute left-0 top-0 bottom-0 w-12 bg-gradient-to-r ${fade} to-transparent z-10 pointer-events-none`} />
      )}
      {!hideFades && (
        <div className={`absolute right-0 top-0 bottom-0 w-12 bg-gradient-to-l ${fade} to-transparent z-10 pointer-events-none`} />
      )}
      <div
        className={`flex w-max items-center gap-2.5 py-1 px-4${durationS ? " ticker-marquee" : ""}`}
        style={
          durationS
            ? {
                animationDuration: `${durationS.toFixed(1)}s`,
                // Only the popover variant pauses on hover in the original.
                ...(disablePopover ? { animationPlayState: "running" } : {}),
              }
            : undefined
        }
      >
        {Array.from({ length: copies }, (_, copy) => (
          <Fragment key={copy}>{set}</Fragment>
        ))}
      </div>
    </>
  );
  const iconKeys = Array.from(new Set<IconKey>([...activities.map((a) => configFor(a).icon), "share"]));

  return (
    <div>
      <IconDefs keys={iconKeys} />
      <div className="relative">
        {disablePopover ? (
          <div className="relative overflow-hidden">{inner}</div>
        ) : (
          // x-clip, not overflow-hidden: the hover card has to escape upward.
          <FeedHover cards={activities.map((a) => cardFor(a, live))} className="relative overflow-x-clip">
            {inner}
          </FeedHover>
        )}
      </div>
    </div>
  );
}
