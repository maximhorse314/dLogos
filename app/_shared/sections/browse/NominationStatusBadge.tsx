import { Check } from "lucide-react";
import { cn } from "@/utils/utils";
import { HoverTip } from "@/app/_shared/primitives/HoverTip";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { episodePath } from "@/app/_shared/sections/episode/model";
import type { NominationBadge, NominationBadgeKind } from "@/services/nominations";

/**
 * A NOMINATION'S STATUS, ONE BADGE FOR EVERY TABLE (the podcast leaderboard, the speaker board): what
 * `services/nominations` `nominationBadge` decided, as a small pill. "Appeared · Oct 3" opens our
 * episode page; an admin's "appeared" with only a URL opens it outside. `linked={false}` where the badge
 * sits inside another link (a board row's). Server-rendered; no clock: dates are formatted in UTC.
 */

const TONE: Record<NominationBadgeKind, string> = {
  appeared: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  scheduled: "bg-amber-500/10 text-amber-700 dark:text-amber-300",
  contacted: "bg-sky-500/10 text-sky-700 dark:text-sky-300",
  on_before: "bg-gray-500/10 text-gray-500 dark:text-gray-400",
};
const HOVER: Record<NominationBadgeKind, string> = {
  appeared: "hover:bg-emerald-500/20",
  scheduled: "hover:bg-amber-500/20",
  contacted: "hover:bg-sky-500/20",
  on_before: "hover:bg-gray-500/20",
};
const TIP: Record<NominationBadgeKind, string> = {
  appeared: "This guest has been on the show.",
  scheduled: "This guest is scheduled to be on the show. Send the topics and questions you want covered.",
  contacted: "The show has reached out to this guest.",
  on_before: "This guest was on the show before fans asked for them. They want them back.",
};

const utc = (iso: string, options: Intl.DateTimeFormatOptions) => new Date(iso).toLocaleDateString("en-US", { ...options, timeZone: "UTC" });

/** "Appeared · Oct 3", "On before · Mar 2024", "Scheduled", "Contacted". */
export function badgeLabel({ kind, on }: Pick<NominationBadge, "kind" | "on">): string {
  if (kind === "appeared") return on ? `Appeared · ${utc(on, { month: "short", day: "numeric" })}` : "Appeared";
  if (kind === "on_before") return on ? `On before · ${utc(on, { month: "short", year: "numeric" })}` : "On before";
  return kind === "scheduled" ? "Scheduled" : "Contacted";
}

export function NominationStatusBadge({ badge, linked = true, className }: { badge: NominationBadge | null; linked?: boolean; className?: string }) {
  if (!badge) return null;
  const label = badgeLabel(badge);
  const body = (
    <>
      {badge.kind === "appeared" ? <Check className="h-3 w-3" strokeWidth={2.5} aria-hidden /> : null}
      {label}
    </>
  );
  const pill = cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium", TONE[badge.kind]);
  const link = linked ? badge.link : null;
  const content = !link ? (
    <span className={pill}>{body}</span>
  ) : link.kind === "episode" ? (
    <SiteLink href={episodePath(link.podcastSlug, link.episodeSlug)} className={cn(pill, HOVER[badge.kind], "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40")}>
      {body}
    </SiteLink>
  ) : (
    <a href={link.url} target="_blank" rel="noopener noreferrer" className={cn(pill, HOVER[badge.kind], "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/40")}>
      {body}
    </a>
  );
  const tip = [TIP[badge.kind], badge.note].filter(Boolean).join(" ");
  return (
    <HoverTip className={className} label={<span className="block max-w-xs text-xs">{tip}</span>}>
      {content}
    </HoverTip>
  );
}
