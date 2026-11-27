import { ChevronDownIcon, ChevronUpIcon } from "@radix-ui/react-icons";
import type { NominationUpdate, NominationUpdatesPage } from "@/services/nominations";
import { SectionShell } from "@/app/_shared/primitives/SectionShell";
import { ShowMoreLess } from "@/app/_shared/primitives/ShowMoreLess";
import { swap, swapCurrent } from "../primitives/delegated";
import { SwapRegion } from "@/app/_shared/islands/SwapRegion";
import { loadUpdates, updatesVisibleFor } from "../../_lib/loaders/sectionPages";
import { loadUpdatesBody } from "../../_lib/sectionActions";
import { swapTarget } from "../../_lib/swapView";
import { paramPatch } from "@/app/_shared/lib/urlState";
import type { NominationEntityModel } from "../../_lib/pageModel";
import type { SectionProps } from "../../_lib/sectionTypes";

/**
 * Server copy of `components/nomination/NominationUpdatesSection.tsx`.
 *
 * Paging as the canonical: 2 updates, +5 per "Show more", "Show less" back to
 * 2. Page N renders exactly its 2 + 5·(N-1) newest updates (a range read + the
 * total); Show more / Show less go through `SwapRegion` (the list dims) and
 * `loadUpdatesBody` renders the same `UpdatesBody` for the new page.
 * `?updates_page=` picks the initial page. Each card's "Read more" stays a
 * checkbox (it's the card's own content).
 */

export const UPDATES_MAX_PAGE = 50;

export { updatesVisibleFor };

/**
 * The update's day, fixed to UTC so the server and the browser print the same date (a local
 * time zone would disagree across midnight).
 */
function formatUpdateDay(iso: string): string | null {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

/**
 * One entry on the updates timeline (the original's `UpdateItem`, Brian 2026-09-26, from the
 * airy prototype): a violet dot and a hairline joining it to the next entry, the day, the title
 * in Author, the body. No card around it, so the section reads as a story rather than a stack
 * of boxes. "Read more" is a checkbox (the item's own content).
 */
function UpdateItem({ update, isLast }: { update: NominationUpdate; isLast: boolean }) {
  const maxPreviewLength = 280;
  const needsTruncation = update.content.length > maxPreviewLength;
  const day = formatUpdateDay(update.created_at);
  const toggleId = `updates-rm-${update.id}`;

  return (
    <li data-scroll-anchor className="relative pl-6">
      {needsTruncation && <input id={toggleId} type="checkbox" className="upd-rm sr-only" aria-label="Read more" />}
      <span aria-hidden="true" className="absolute left-0 top-[7px] h-2 w-2 rounded-full bg-dld-violet" />
      {!isLast && (
        <span aria-hidden="true" className="absolute bottom-[-30px] left-[3.5px] top-[22px] w-px bg-[#342249]/10 dark:bg-white/10" />
      )}

      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          {day && <p className="text-[13px] text-dld-ink/55 dark:text-white/55">{day}</p>}
          {update.title && (
            <h3 className="mt-1 font-author text-[19px] font-semibold leading-snug text-dld-ink dark:text-white">{update.title}</h3>
          )}
        </div>
      </div>

      <p className="mt-2 whitespace-pre-wrap text-[16px] leading-[1.7] text-dld-ink/75 dark:text-white/75">
        {needsTruncation ? (
          <>
            <span className="[.upd-rm:checked~p_&]:hidden">{update.content.slice(0, maxPreviewLength).trimEnd() + "…"}</span>
            <span className="hidden [.upd-rm:checked~p_&]:inline">{update.content}</span>
          </>
        ) : (
          update.content
        )}
      </p>

      {needsTruncation && (
        <>
          <label htmlFor={toggleId} className={`${READ_MORE} [.upd-rm:checked~&]:hidden`}>
            Read more
            <ChevronDownIcon className="h-4 w-4" />
          </label>
          <label htmlFor={toggleId} data-collapse-scroll className={`${READ_MORE} hidden [.upd-rm:checked~&]:inline-flex`}>
            Show less
            <ChevronUpIcon className="h-4 w-4" />
          </label>
        </>
      )}
    </li>
  );
}

const READ_MORE =
  "mt-2 inline-flex cursor-pointer items-center gap-1 text-[15px] font-semibold text-dld-ink underline decoration-dld-violet/40 underline-offset-4 hover:decoration-dld-violet dark:text-white";

/** Page 1's read — the registry asks it whether the section has anything, the body renders it. */
export function updatesFirstPage(model: Pick<NominationEntityModel, "routeParams">) {
  return loadUpdates(model.routeParams.slug, model.routeParams.xHandle);
}

export async function UpdatesSection({ model }: SectionProps) {
  // Page 1 (content tier); `SwapRegion` applies `?updates_page=` on hydration.
  const target = swapTarget(model);
  if (!target) return null;
  const body = UpdatesBody({ page: 1, data: await updatesFirstPage(model) });
  if (!body) return null;

  const customSubtitle = model.subtitleFor("updates");

  return (
    <SectionShell
      title={model.titleFor("updates") ?? "Updates"}
      subtitle={customSubtitle || undefined}
    >
      <SwapRegion action={loadUpdatesBody.bind(null, target)} urlState={{ section: "updates", keys: ["page"] }}>
        {body}
      </SwapRegion>
    </SectionShell>
  );
}

/**
 * The list + Show more / Show less for page `page`. Rendered with the page and
 * again by `loadUpdatesBody` on every Show more / Show less, from the page's rows (page 1:
 * `updatesFirstPage`; page N: the action's `readUpdatesSwap`). Returns null when
 * the canonical renders no section.
 */
export function UpdatesBody({ page, data }: { page: number; data: NominationUpdatesPage }) {
  const { updates, total } = data;

  // Nothing to show is nothing rendered, for everyone: adding the first one is the hub's job.
  if (total === 0) return null;

  const hasMore = total > updates.length && page < UPDATES_MAX_PAGE;
  const canShowLess = page > 1;

  return (
    <div {...swapCurrent({ page })} className="space-y-4 group-data-[loading=more]/swap:opacity-60 group-data-[loading=more]/swap:pointer-events-none transition-opacity">
      {/* Updates timeline */}
      {updates.length > 0 && (
        <ol className="space-y-9 pt-1">
          {updates.map((update, i) => (
            <UpdateItem key={update.id} update={update} isLast={i === updates.length - 1} />
          ))}
        </ol>
      )}

      <ShowMoreLess
        className="pt-3"
        less={canShowLess ? { attrs: swap({ page: 1 }, { kind: "more", href: paramPatch("updates", { page: null }), scroll: true }) } : null}
        more={hasMore ? { attrs: swap({ page: page + 1 }, { kind: "more", href: paramPatch("updates", { page: page + 1 }) }) } : null}
      />
    </div>
  );
}
