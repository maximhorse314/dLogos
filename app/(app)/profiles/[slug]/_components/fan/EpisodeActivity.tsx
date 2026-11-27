import { ChevronRight } from "lucide-react";
import { StarRating } from "@/app/_shared/primitives/StarRating";
import { buildMomentPath } from "@/lib/episodes/momentParam";
import { formatMs } from "@/lib/episodes/time";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import type { SectionProps } from "../../_lib/sectionTypes";

/**
 * "Episode comments" and "Ratings & reviews" — the server copy of
 * `EpisodeActivitySections` (same markup). The collapsible header
 * (`V3SectionHeader`'s chevron) is a CSS checkbox; `GlassCard` (a client module)
 * is its class string. Nothing renders when the profile has neither.
 */

const GLASS_CARD =
  "rounded-xl bg-white shadow-sm dark:shadow-none dark:backdrop-blur-sm dark:bg-dld-white/[0.03] border border-gray-200 dark:border-dld-white/10 hover:bg-gray-50 dark:hover:bg-dld-white/[0.05] hover:border-dld-violet/20 hover:shadow-md dark:hover:shadow-none transition-all duration-300 p-4";

const episodeHref = (e: { slug: string; podcast?: { slug?: string } }) => `/podcasts/${e.podcast?.slug}/episodes/${e.slug}`;

export async function EpisodeActivity({ model }: SectionProps) {
  const { notes, ratings } = await model.data.episodeActivity();
  if (notes.length === 0 && ratings.length === 0) return null;

  return (
    <>
      {notes.length > 0 && (
        <section className="mb-8">
          <div className="rounded-xl border border-border bg-white dark:bg-dld-white/[0.02] p-6">
            <CollapsibleHeader
              id="episode-comments"
              title="Episode comments"
              right={<span className="rounded-full bg-teal-500/10 px-2 py-0.5 text-xs font-semibold text-teal-500">{notes.length}</span>}
            >
              <div className="space-y-3">
                {notes.map((n, i) => (
                  <div key={`${n.episode.id}-${i}`} className={GLASS_CARD}>
                    <div className="flex items-center gap-2 flex-wrap">
                      <SiteLink href={episodeHref(n.episode)} className="text-sm font-semibold hover:text-dld-violet">
                        {n.episode.title}
                      </SiteLink>
                      {n.timestamp_ms !== null && (
                        <SiteLink
                          href={buildMomentPath(n.episode.podcast.slug, n.episode.slug, Math.floor(n.timestamp_ms / 1000))}
                          className="font-mono text-xs text-teal-500 border border-teal-500/30 rounded px-1.5 py-0.5 hover:bg-teal-500/10 transition-colors"
                        >
                          @ {formatMs(n.timestamp_ms)}
                        </SiteLink>
                      )}
                    </div>
                    <p className="mt-1 text-sm text-gray-600 dark:text-gray-300">{n.content}</p>
                  </div>
                ))}
              </div>
            </CollapsibleHeader>
          </div>
        </section>
      )}

      {ratings.length > 0 && (
        <section className="mb-8">
          <div className="rounded-xl border border-border bg-white dark:bg-dld-white/[0.02] p-6">
            <CollapsibleHeader id="episode-ratings" title="Ratings & reviews">
              <div className="space-y-3">
                {ratings.map((r) => (
                  <div key={r.episode.id} className={GLASS_CARD}>
                    <SiteLink href={episodeHref(r.episode)} className="text-sm font-semibold hover:text-dld-violet">
                      {r.episode.title}
                    </SiteLink>
                    <StarRating value={r.stars} className="ml-2 align-middle" />
                    {r.review ? <p className="mt-1 text-sm text-gray-600 dark:text-gray-300">{r.review}</p> : null}
                  </div>
                ))}
              </div>
            </CollapsibleHeader>
          </div>
        </section>
      )}
    </>
  );
}

/** The dwarkesh `V3SectionHeader` these sections use: open by default, the chevron collapses (checked = closed). */
function CollapsibleHeader({ id, title, right, children }: { id: string; title: string; right?: React.ReactNode; children: React.ReactNode }) {
  const toggle = `collapse-${id}`;
  return (
    <div>
      <input id={toggle} type="checkbox" className="peer sr-only" aria-label={`Collapse ${title}`} />
      <div className="mb-5 sm:mb-8 peer-checked:[&_[data-when-open]]:hidden peer-checked:[&_svg[data-chevron]]:rotate-0">
        <div className="flex items-start justify-between gap-4">
          <label htmlFor={toggle} className="flex cursor-pointer items-start gap-2.5 sm:gap-3 group text-left min-w-0">
            <ChevronRight
              data-chevron
              className="w-5 h-5 text-gray-500 group-hover:text-gray-600 dark:group-hover:text-gray-300 flex-shrink-0 transition-transform duration-200 mt-1.5 sm:mt-2 rotate-90"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="font-author text-2xl sm:text-4xl font-bold text-gray-900 dark:text-white group-hover:text-gray-700 dark:group-hover:text-gray-200 transition-colors leading-tight">
                  {title}
                </h2>
              </div>
            </div>
          </label>
          {right && (
            <div data-when-open className="flex-shrink-0 hidden sm:block">
              {right}
            </div>
          )}
        </div>
        {right && (
          <div data-when-open className="mt-4 pl-[30px] sm:hidden">
            {right}
          </div>
        )}
      </div>
      <div className="peer-checked:hidden">{children}</div>
    </div>
  );
}
