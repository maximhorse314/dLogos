"use client";

import { createContext, Suspense, use, useContext, useEffect, useRef, useState } from "react";
import e from "@/app/_shared/styles/explore.module.css";
import { mergeSectionParams } from "@/app/_shared/islands/SwapRegion";
import { ShowMoreLess } from "@/app/_shared/primitives/ShowMoreLess";
import { paramPatch } from "@/app/_shared/lib/urlState";
import { scrollBackTo } from "@/app/_shared/primitives/delegated";

/** The first footer's "Show less", for the footers of the pages appended after it. */
const Collapse = createContext<((from: Element) => void) | null>(null);

const setPageParam = (page: number | null) =>
  window.history.replaceState(window.history.state, "", mergeSectionParams(paramPatch("activity", { page })));

/**
 * The fan activity's paging footer. "Show more" asks the bound action for the NEXT page only and
 * puts it in place of this footer: its rows, then that page's own footer, so every page already
 * on screen stays and is never read again. "Show less" (on an appended page's footer) drops every
 * appended page at once and scrolls back to the section. `?activity_page=` follows the last page
 * shown; arriving with it, the first footer reads the pages after the first in one request, up to
 * `linkMaxPage` (the feed's last page, never past `ACTIVITY_LINK_MAX_PAGE`; the action clamps too).
 * While a page loads, its footer dims (`data-loading="more"`, as in a `SwapRegion`).
 */
export function ActivityMore({
  load,
  next,
  hasMore,
  linkMaxPage = next,
}: {
  load: (state: string) => Promise<React.ReactNode>;
  next: number;
  hasMore: boolean;
  /** The first footer's: the furthest page a `?activity_page=` link opens. */
  linkMaxPage?: number;
}) {
  const root = useContext(Collapse);
  const [pages, setPages] = useState<Promise<React.ReactNode> | null>(null);
  const footerRef = useRef<HTMLDivElement>(null);

  /** The pages' body, or null (told to the fan) when they could not load. */
  const requestPages = (from: number, to: number): Promise<React.ReactNode> =>
    load(JSON.stringify({ from, to }))
      .then((body) => {
        if (body == null) throw new Error("no activity page");
        setPageParam(to);
        return body;
      })
      .catch(async (error: unknown) => {
        console.error("[profile] activity page failed", error);
        const { toast } = await import("sonner");
        toast.error("Couldn't load that — please try again.");
        return null;
      });

  const fetchPages = (from: number, to: number) => {
    const request = requestPages(from, to);
    setPages(request);
    void request.then((body) => body == null && setPages(null));
  };

  const collapse = (from: Element) => {
    scrollBackTo(from);
    setPages(null);
    setPageParam(null);
  };

  // Mount only, the first footer only: a URL naming a later page. The footer dims until the
  // pages are in (set on the DOM: nothing renders differently until they arrive).
  useEffect(() => {
    const page = Number(new URLSearchParams(window.location.search).get("activity_page"));
    if (root || !hasMore || !Number.isInteger(page) || page < next) return;
    footerRef.current?.setAttribute("data-loading", "more");
    const request = requestPages(next, Math.min(page, Math.max(next, linkMaxPage)));
    void request.then((body) => {
      footerRef.current?.removeAttribute("data-loading");
      if (body != null) setPages(request);
    });
  }, []);

  const footer = (pending: boolean) =>
    root || hasMore ? (
      <div
        ref={pending ? undefined : footerRef}
        className="group/swap"
        data-loading={pending ? "more" : undefined}
        onClick={(event) => {
          const control = (event.target as Element).closest<HTMLElement>("[data-pager]");
          if (!control || event.currentTarget.dataset.loading) return;
          if (control.dataset.pager === "less") root?.(control);
          else fetchPages(next, next);
        }}
      >
        <ShowMoreLess
          className={e.showMoreRow}
          less={root ? { attrs: { "data-pager": "less" } } : null}
          more={hasMore ? { attrs: { "data-pager": "more" } } : null}
        />
      </div>
    ) : null;

  const body = pages ? (
    <Suspense fallback={footer(true)}>
      <Pages body={pages} />
    </Suspense>
  ) : (
    footer(false)
  );
  return root ? body : <Collapse.Provider value={collapse}>{body}</Collapse.Provider>;
}

function Pages({ body }: { body: Promise<React.ReactNode> }) {
  return <>{use(body)}</>;
}
