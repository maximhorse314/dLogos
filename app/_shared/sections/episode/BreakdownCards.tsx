import { ArrowRight, Quote, ShieldCheck, Sparkles } from "lucide-react";
import type { EpisodeClaim, EpisodeTakeaway } from "@/services/episodes";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { GLASS } from "./primitives";
import { VERDICT, VERDICT_ORDER } from "./verdicts";

/**
 * Ways into one part of the episode page, each a card with what's there, a glimpse
 * of it, and an arrow: the summary, the takeaways, the fact check. `href` is the
 * episode page with the section's anchor (`episodeSectionHref`).
 */

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const GLIMPSE = "line-clamp-2 text-xs leading-relaxed text-gray-500 dark:text-gray-400";

export function InsideCard({ href, icon, title, children }: { href: string; icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <SiteLink href={href} className={`${GLASS} group block p-4 transition hover:border-dld-violet/40`}>
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-sm font-semibold text-gray-900 dark:text-white">
          {icon}
          {title}
        </span>
        <ArrowRight className="h-4 w-4 shrink-0 text-gray-400 transition group-hover:translate-x-0.5 group-hover:text-dld-violet" aria-hidden />
      </div>
      <div className="mt-2">{children}</div>
    </SiteLink>
  );
}

/** "The episode in 30 seconds": the AI summary, clamped. */
export function SummaryCard({ href, summary }: { href: string; summary: string }) {
  return (
    <InsideCard href={href} icon={<Sparkles className="h-4 w-4 text-dld-goldInk" />} title="The episode in 30 seconds">
      <p className={GLIMPSE}>{summary}</p>
    </InsideCard>
  );
}

/** "N key takeaways": the first one, clamped. */
export function TakeawaysCard({ href, takeaways }: { href: string; takeaways: Pick<EpisodeTakeaway, "text">[] }) {
  return (
    <InsideCard href={href} icon={<Quote className="h-4 w-4 text-dld-goldInk" />} title={plural(takeaways.length, "key takeaway")}>
      <p className={GLIMPSE}>&ldquo;{takeaways[0].text}&rdquo;</p>
    </InsideCard>
  );
}

/** "N claims checked": the count per verdict. */
export function ClaimsCard({ href, claims }: { href: string; claims: Pick<EpisodeClaim, "verdict">[] }) {
  return (
    <InsideCard href={href} icon={<ShieldCheck className="h-4 w-4 text-dld-violet" />} title={`${plural(claims.length, "claim")} checked`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        {VERDICT_ORDER.map((verdict) => {
          const count = claims.filter((c) => c.verdict === verdict).length;
          if (count === 0) return null;
          const { icon: Icon, tone, label } = VERDICT[verdict];
          return (
            <span key={verdict} className={`inline-flex items-center gap-1 font-semibold ${tone}`} title={`${count} ${label.toLowerCase()}`}>
              <Icon className="h-3.5 w-3.5" />
              {count}
            </span>
          );
        })}
      </div>
    </InsideCard>
  );
}
