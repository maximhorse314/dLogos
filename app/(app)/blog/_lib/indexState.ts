/**
 * The blog index's URL state (`?category=`, `?tag=`, `?page=`) and the Pages route's `pushQuery`
 * link rule, as a pure function, so the filter pills and the pager are real links that the list's
 * swap region intercepts.
 */

export interface BlogIndexState {
  category: string | null;
  tag: string | null;
  page: number;
}

/**
 * The canonical `/blog` href after applying `updates` to the current filters,
 * exactly as `pushQuery` built it: `null` drops a key, and changing the
 * category or tag drops `page`. (The current page is never carried: only a
 * `page` update sets it.)
 */
export function blogIndexHref(
  state: Pick<BlogIndexState, "category" | "tag">,
  updates: Partial<Record<"category" | "tag" | "page", string | null>>,
): string {
  const q: Record<string, string> = {};
  if (state.category) q.category = state.category;
  if (state.tag) q.tag = state.tag;
  for (const [key, value] of Object.entries(updates)) {
    if (value === null || value === undefined) delete q[key];
    else q[key] = value;
  }
  if ("category" in updates || "tag" in updates) delete q.page;
  const qs = new URLSearchParams(q).toString();
  return qs ? `/blog?${qs}` : "/blog";
}
