import { ExternalLink, Link2, Quote, Share2 } from "lucide-react";
import { formatMs } from "@/lib/episodes/time";
import type { EpisodeClaim, EpisodeTakeaway } from "@/services/episodes";
import { ChapterList } from "@/app/_shared/sections/episode/ChapterList";
import { SEEK_CHIP } from "@/app/_shared/sections/episode/primitives";
import { VERDICT } from "@/app/_shared/sections/episode/verdicts";
import type { SectionProps } from "../../_lib/sectionTypes";
import { EpisodeSectionHeader, GLASS } from "../sectionHeader";
import { seek, share } from "../primitives/delegated";

/**
 * Key takeaways, the fact check and chapters — the server copies of
 * `EpisodeBreakdownSections` (split, as the Pages route calls it twice to put
 * the fact check between them) and `EpisodeFactChecksSection`. All three read
 * the one `breakdown()` promise. Each renders nothing when it has no rows.
 * Timestamps are `data-seek` controls; a takeaway's share row is the delegated
 * `share()` (the `useShare` chokepoint, `share_v1:content_share`).
 */

function XGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden>
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24h-6.66l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231 5.45-6.231Zm-1.161 17.52h1.833L7.084 4.126H5.117L17.083 19.77Z" />
    </svg>
  );
}

/** A takeaway card's and a fact card's one height (the skeleton fit reads them, `_lib/skeletonFit.ts`). */
export const TAKEAWAY_CARD_HEIGHT = "h-[228px]";
export const FACT_CARD_HEIGHT = "h-[243px]";

const SHARE_BTN = "rounded-md p-1.5 text-gray-400 transition hover:bg-gray-100 hover:text-dld-violet dark:hover:bg-dld-white/[0.06]";

function TakeawayCard({ item, model }: { item: EpisodeTakeaway } & SectionProps) {
  const { episode, podcast } = model;
  // A timestamped takeaway shares its moment (?t=) — the og pipeline upgrades it.
  const url = item.start_ms !== null ? `${model.canonicalUrl}?t=${Math.floor(item.start_ms / 1000)}` : model.canonicalUrl;
  const spec = {
    target: { kind: "content" as const, contentType: "takeaway", contentId: episode.id, title: episode.title, url },
    surface: "episode_takeaways",
    url,
    text: `“${item.text}” — ${episode.title} (${podcast.name})`,
  };
  return (
    // One height for every card (the quote clamps at six lines), so the section's skeleton can be fitted to its count.
    <div className={`${GLASS} flex ${TAKEAWAY_CARD_HEIGHT} flex-col overflow-hidden p-4`}>
      <div className="flex shrink-0 items-start justify-between gap-2">
        <Quote className="h-4 w-4 flex-shrink-0 text-dld-goldInk" />
        {item.tags.length > 0 && (
          <div className="flex flex-wrap items-center justify-end gap-1.5">
            {item.tags.map((tag) => (
              <span key={tag} className="rounded-full border border-dld-violet/20 bg-dld-violet/10 px-2 py-0.5 text-[10px] font-medium text-dld-violet">
                {tag}
              </span>
            ))}
          </div>
        )}
      </div>
      <p className="mt-2 line-clamp-6 min-h-0 flex-1 text-sm leading-snug text-gray-800 dark:text-gray-100" title={item.text}>
        &ldquo;{item.text}&rdquo;
      </p>
      <div className="mt-3 flex shrink-0 items-center justify-between border-t border-gray-100 pt-2.5 dark:border-dld-white/5">
        <div className="flex items-center">
          {item.start_ms !== null && (
            <button type="button" {...seek(item.start_ms / 1000)} aria-label={`Play from ${formatMs(item.start_ms)}`} className={SEEK_CHIP}>
              ▶ {formatMs(item.start_ms)}
            </button>
          )}
        </div>
        <div className="flex items-center gap-0.5">
          <button type="button" aria-label="Post on X" {...share("x", spec)} className={SHARE_BTN}>
            <XGlyph className="h-3.5 w-3.5" />
          </button>
          <button type="button" aria-label="Copy link" {...share("copy_link", spec)} className={`${SHARE_BTN} data-[copied=true]:text-dld-violet`}>
            <Link2 className="h-3.5 w-3.5" />
          </button>
          {/* The original shows the native sheet only where one exists; a touch device is the server's best guess. */}
          <button type="button" aria-label="Share" {...share("native", spec)} className={`${SHARE_BTN} hidden [@media(hover:none)]:inline-flex`}>
            <Share2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}

export async function TakeawaysSection({ model }: SectionProps) {
  const { takeaways } = await model.data.breakdown();
  if (takeaways.length === 0) return null;
  return (
    <EpisodeSectionHeader id="takeaways" title="Key takeaways">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {takeaways.map((item, idx) => (
          <TakeawayCard key={idx} item={item} model={model} />
        ))}
      </div>
    </EpisodeSectionHeader>
  );
}

function FactCard({ claim }: { claim: EpisodeClaim }) {
  const v = VERDICT[claim.verdict] ?? VERDICT.context;
  const Icon = v.icon;
  return (
    // One height for every card (the claim clamps at three lines, the explanation at four), as the takeaways.
    <div className={`${GLASS} flex ${FACT_CARD_HEIGHT} flex-col overflow-hidden p-4`}>
      <span className={`inline-flex shrink-0 items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] ${v.tone}`}>
        <Icon className="h-3.5 w-3.5" />
        {v.label}
      </span>
      <p className="mt-2 line-clamp-3 shrink-0 text-sm font-semibold leading-snug text-gray-900 dark:text-white" title={claim.claim}>
        &ldquo;{claim.claim}&rdquo;
      </p>
      <p className="mt-1.5 line-clamp-4 min-h-0 flex-1 text-xs leading-relaxed text-gray-500 dark:text-gray-400" title={claim.explanation}>
        {claim.explanation}
      </p>
      {(claim.source_url || claim.start_ms !== null) && (
        <div className="mt-3 flex shrink-0 items-center justify-between gap-2 border-t border-gray-100 pt-2.5 dark:border-dld-white/5">
          {claim.source_url ? (
            <a
              href={claim.source_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-w-0 items-center gap-1 text-[11px] font-semibold text-gray-600 transition hover:text-dld-violet dark:text-gray-300"
            >
              <span className="truncate">{claim.source_name || "Source"}</span>
              <ExternalLink className="h-3 w-3 flex-shrink-0" />
            </a>
          ) : (
            <span />
          )}
          {claim.start_ms !== null && (
            <button type="button" {...seek(claim.start_ms / 1000)} aria-label={`Play from ${formatMs(claim.start_ms)}`} className={`${SEEK_CHIP} flex-shrink-0`}>
              ▶ {formatMs(claim.start_ms)}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export async function FactCheckSection({ model }: SectionProps) {
  const { claims } = await model.data.breakdown();
  if (claims.length === 0) return null;
  return (
    <EpisodeSectionHeader
      id="fact-check"
      title="Episode claims, checked"
      subtitle="Automatically checked with AI. Verify important claims against the linked sources."
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {claims.map((claim, idx) => (
          <FactCard key={idx} claim={claim} />
        ))}
      </div>
    </EpisodeSectionHeader>
  );
}

export async function ChaptersSection({ model }: SectionProps) {
  const { chapters } = await model.data.breakdown();
  if (chapters.length === 0) return null;
  return (
    <EpisodeSectionHeader id="chapters" title="Chapters" subtitle="Jump to a moment">
      <ChapterList chapters={chapters} />
    </EpisodeSectionHeader>
  );
}
