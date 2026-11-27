"use server";

import { guard } from "@/lib/guard";
import { SWAP_MAX, SwapState } from "@/app/_shared/lib/swapState";
import { BlogBody } from "../_components/BlogIndexView";
import { EMPTY_INDEX, blogIndexCached } from "./reads";

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const slugOrNull = (value: unknown) => (typeof value === "string" && value.length <= 120 && SLUG.test(value) ? value : null);

/**
 * `/blog`'s list in another state (a category, a tag, a page): the same daily-tier read the
 * default state is built from (`services/blog` through `callService`), rendered as the same body.
 * Bad values fall back to the default; a refused request (over the limit, not a state) is no swap.
 */
export async function loadBlogBody(state: unknown) {
  const guarded = await guard(state, { schema: SwapState, limit: { key: "blog-index", max: SWAP_MAX } }).catch(() => null);
  if (!guarded) return null;
  const raw = guarded.input;
  const page = Math.min(500, Math.max(1, Math.floor(Number(raw.page)) || 1));
  const data = (await blogIndexCached(slugOrNull(raw.category), slugOrNull(raw.tag), page)) ?? EMPTY_INDEX;
  return <BlogBody data={data} />;
}
