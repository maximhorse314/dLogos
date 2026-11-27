import { ArrowRight } from "lucide-react";
import { SectionShell } from "@/app/_shared/primitives/SectionShell";
import { SECTION_CONTAINER, SECTION_FRAME } from "@/app/_shared/primitives/SectionFrame";
import { ShowArtwork } from "@/app/_shared/primitives/avatars";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import { episodePath } from "@/app/_shared/sections/episode/model";
import { profileUrl } from "@/lib/seo/profileUrl";
import type { ProfileAppearance } from "@/services/podcastIndex";
import type { SectionProps } from "../../_lib/sectionTypes";

/**
 * "Recent Appearances" (the podcast index, P5): the episodes the person was on, newest first, each
 * opening our episode page, with the show, date, role, minutes spoken and who else was on, and one way
 * on: nominate them for another show. Derived, not seeded: with no appearance the registry's
 * `hasContent` renders nothing. Content tier (the content statement); no clock: `year` is the read's.
 */

const ROLE: Partial<Record<ProfileAppearance["role"], string>> = {
  guest: "Guest",
  panelist: "Panelist",
  correspondent: "Correspondent",
  moderator: "Moderator",
};

function metaLine(a: ProfileAppearance, year: number): string {
  const at = a.episode.publishedAt ? new Date(a.episode.publishedAt) : null;
  const date = at
    ? at.toLocaleDateString("en-US", { month: "short", day: "numeric", year: at.getUTCFullYear() !== year ? "numeric" : undefined, timeZone: "UTC" })
    : null;
  const role = a.guestHost ? "Guest host" : (ROLE[a.role] ?? null);
  return [a.podcast.name, date, role, a.minutes ? `${a.minutes} min` : null].filter(Boolean).join(" · ");
}

export function AppearanceList({ appearances, name, nominateHref, year }: { appearances: ProfileAppearance[]; name: string; nominateHref: string; year: number }) {
  return (
    <>
      <ol className="grid gap-3 sm:grid-cols-2">
        {appearances.map((a) => (
          <li
            key={a.episode.id}
            // One height for every card (the skeleton fit counts cards, `skeletonFit.ts` `APPEARANCES`).
            className="flex h-[108px] gap-3 overflow-hidden rounded-2xl border border-gray-200 bg-white p-3 transition-colors hover:border-gray-300 dark:border-dld-white/10 dark:bg-dld-white/[0.02] dark:hover:border-dld-white/20"
          >
            <ShowArtwork name={a.podcast.name} src={a.episode.imageUrl ?? a.podcast.imageUrl} alt="" width={52} frameClassName="h-14 w-14 shrink-0 self-start" />
            <div className="min-w-0">
              <SiteLink href={episodePath(a.podcast.slug, a.episode.slug)} className="line-clamp-2 text-sm font-semibold leading-snug text-gray-900 hover:underline dark:text-white">
                {a.episode.title}
              </SiteLink>
              <p className="mt-1 truncate text-xs text-gray-500 dark:text-gray-400">{metaLine(a, year)}</p>
              {a.with.length > 0 ? (
                <p className="mt-1 truncate text-xs text-gray-500 dark:text-gray-400">
                  With{" "}
                  {a.with.map((w, i) => (
                    <span key={`${w.slug ?? w.name}-${i}`}>
                      {i > 0 ? ", " : null}
                      {w.slug ? (
                        <SiteLink href={profileUrl(w.slug)} className="text-gray-700 hover:underline dark:text-gray-300">
                          {w.name}
                        </SiteLink>
                      ) : (
                        <span className="text-gray-700 dark:text-gray-300">{w.name}</span>
                      )}
                    </span>
                  ))}
                </p>
              ) : null}
            </div>
          </li>
        ))}
      </ol>
      <SiteLink
        href={nominateHref}
        className="mt-5 inline-flex items-center gap-1.5 rounded-full border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-900 transition-colors hover:bg-gray-100 dark:border-dld-white/20 dark:text-white dark:hover:bg-dld-white/5"
      >
        Nominate {name} for another show
        <ArrowRight className="h-3.5 w-3.5" aria-hidden />
      </SiteLink>
    </>
  );
}

export async function AppearancesSection({ model }: SectionProps) {
  const [appearances, { year }] = await Promise.all([model.data.appearances(), model.data.speakerActivity()]);
  if (appearances.length === 0) return null;
  return (
    <SectionShell
      title={model.titleFor("appearances") ?? "Recent Appearances"}
      subtitle={model.subtitleFor("appearances") ?? `Episodes ${model.displayName} was on, newest first.`}
      stuckTitle="default"
      collapsible
      className={SECTION_FRAME}
      innerClassName={SECTION_CONTAINER}
    >
      <AppearanceList appearances={appearances} name={model.displayName} nominateHref={model.voteHref} year={year} />
    </SectionShell>
  );
}
