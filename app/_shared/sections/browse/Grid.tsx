import type { ReactNode } from "react";
import s from "@/app/_shared/styles/explore.module.css";
import { GRID_PARAMS, GRID_SECTION } from "@/lib/browse/sections";
import { SwapRegion } from "../../islands/SwapRegion";
import { paramPatch } from "../../lib/urlState";
import { formatCount } from "../../lib/browseLogic";
import { Bone, CardsSkeleton, skeletonId, skeletonTarget, TextBone } from "../../primitives/SectionSkeleton";

/**
 * THE BROWSE GRID (/explore, /podcasts, /speakers): its state, its frame and its skeleton. The
 * server renders the default state from the page's cached pool; a URL that names another one
 * (`?grid_sort=`, `?grid_domain=a,b`, `?grid_all=1`) is applied on hydration through the page's
 * grid action (`SwapRegion`, height locked), and the toolbar's controls swap it over the `grid`
 * bus (`GridControls`). "Show all" and "Clear filters" are swaps inside the body.
 */

export interface BrowseGridState<S extends string> {
  sort: S;
  domains: string[];
  all: boolean;
}

const MAX_DOMAINS = 12;

/** A swap's state, parsed and clamped: an unknown sort is the default; domains are short slugs. */
export function parseGridState<S extends string>(raw: unknown, sorts: readonly S[]): BrowseGridState<S> {
  let value: Record<string, unknown> = {};
  try {
    value = (typeof raw === "string" ? JSON.parse(raw) : raw) ?? {};
  } catch {
    value = {};
  }
  const sort = (sorts as readonly unknown[]).includes(value.sort) ? (value.sort as S) : sorts[0];
  const domains = String(value.domain ?? "")
    .split(",")
    .map((d) => d.trim())
    .filter((d) => /^[\w &/-]{1,60}$/.test(d))
    .slice(0, MAX_DOMAINS);
  return { sort, domains, all: Number(value.all) === 1 };
}

export const defaultGridState = <S extends string>(sorts: readonly S[]): BrowseGridState<S> => ({ sort: sorts[0], domains: [], all: false });

const stateJson = (state: BrowseGridState<string>) => JSON.stringify({ sort: state.sort, domain: state.domains.join(","), all: state.all ? 1 : 0 });

/** The swappable region: the page's bound grid action over the default body. */
export function BrowseGridRegion({ action, children }: { action: (state: string) => Promise<ReactNode>; children: ReactNode }) {
  return (
    <section className={s.section} id={GRID_SECTION} data-section-ref-key={GRID_SECTION} {...skeletonTarget(GRID_SECTION)}>
      <SwapRegion action={action} urlState={{ section: GRID_SECTION, keys: GRID_PARAMS }} bus={GRID_SECTION}>
        {children}
      </SwapRegion>
    </section>
  );
}

/** One state of the grid: its title, the cards (or the empty note) and "Show all". */
export function BrowseGridBody({
  state,
  title,
  meta,
  count,
  pageSize,
  noun,
  children,
}: {
  state: BrowseGridState<string>;
  title: string;
  /** The result count, shown when the grid is narrowed. */
  meta: string | null;
  /** Rows matching the state, before the first page is cut. */
  count: number;
  pageSize: number;
  /** "nominations", "shows", "speakers". */
  noun: string;
  children: ReactNode;
}) {
  const narrowed = state.domains.length > 0;
  return (
    <div data-swap-current={stateJson(state)} className="transition-opacity group-data-[loading=replace]/swap:opacity-50">
      <div className={s.sectionHeadRow}>
        <h2 className={s.sectionTitle}>{title}</h2>
        {narrowed && meta ? <span className={s.sectionMeta}>{meta}</span> : null}
      </div>
      {count === 0 ? (
        <div className={s.empty}>
          <p>Nothing matches. Try different words, or clear the filters.</p>
          <button
            type="button"
            className={s.clearBtn}
            data-swap={stateJson({ ...state, domains: [], all: false })}
            data-swap-href={paramPatch(GRID_SECTION, { domain: null, all: null })}
          >
            Clear filters
          </button>
        </div>
      ) : (
        children
      )}
      {!narrowed && !state.all && count > pageSize && (
        <div className={s.showMoreRow}>
          <button type="button" className={s.btnSecondary} data-swap={stateJson({ ...state, all: true })} data-swap-href={paramPatch(GRID_SECTION, { all: 1 })}>
            Show all {formatCount(count)} {noun}
          </button>
        </div>
      )}
    </div>
  );
}

/** The grid while it streams: the title, a page of card bones and the "Show all" button. */
export function BrowseGridSkeleton({ cards, gridClassName, cardClassName, showAll = true }: { cards: number; gridClassName: string; cardClassName: string; showAll?: boolean }) {
  return (
    <section className={s.section} {...skeletonId(GRID_SECTION)} aria-hidden="true">
      <div className={s.sectionHeadRow}>
        <h2 className={s.sectionTitle}>
          <TextBone text="Trending now" />
        </h2>
      </div>
      <CardsSkeleton cards={cards} className={gridClassName} cardClassName={cardClassName} />
      {showAll && (
        <div className={s.showMoreRow}>
          <Bone className="h-[39px] w-52 rounded-full" />
        </div>
      )}
    </section>
  );
}
