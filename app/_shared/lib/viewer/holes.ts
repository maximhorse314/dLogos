import type { ReactNode } from "react";
import type { SessionViewer } from "./session";

/**
 * A detail page's viewer holes (docs/playbooks/page.md §6a): the spots a `ViewerSlot` marks,
 * rendered on the server for a signed-in viewer (`slots.tsx`). `id` is `<kind>` or `<kind>:<key>`
 * (one per row); `args` are the few values a row's markup needs.
 */
export type ViewerHoleArgs = Record<string, string | number | boolean | null>;
export type ViewerHole = { id: string; args?: ViewerHoleArgs };

/**
 * What a page renders for one kind of hole; null keeps the slot's default. A renderer CALLS its
 * server component (`ViewerStar({ model })`, not `<ViewerStar />`) so a null answer is seen and
 * the default stays.
 */
export type HoleRenderers<M> = Record<string, (model: M, hole: ViewerHole) => ReactNode | Promise<ReactNode>>;

export const holeKind = (id: string) => id.split(":")[0];

/** The hole's node for the viewer, or null (an unknown kind, or the default stays). */
export function renderHole<M>(renderers: HoleRenderers<M>, model: M, hole: ViewerHole): ReactNode | Promise<ReactNode> {
  return renderers[holeKind(hole.id)]?.(model, hole) ?? null;
}

export const stringArg = (hole: ViewerHole, key: string): string | null => {
  const v = hole.args?.[key];
  return typeof v === "string" ? v : null;
};

/** A JSON object from a hole's args (a section's state), or `{}`. */
export function jsonArg(hole: ViewerHole, key: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(stringArg(hole, key) ?? "{}");
    return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** Who a page's viewer holes render for: set on the page model only inside a viewer hole. */
export type PageViewerIdentity = { profileId: string; email: string };

export const pageViewerOf = (viewer: SessionViewer): PageViewerIdentity | null =>
  viewer.identity ? { profileId: viewer.identity.profile_id, email: viewer.identity.email } : null;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A comma-joined id list from a hole's args, kept to well-formed ids (at most 60). */
export function idListArg(hole: ViewerHole, key: string): string | null {
  const raw = stringArg(hole, key);
  const ids = raw?.split(",").filter((id) => UUID.test(id)).slice(0, 60) ?? [];
  return ids.length ? ids.join(",") : null;
}

/** The `<kind>:<key>` hole's key (the part after the first colon). */
export const holeKey = (hole: ViewerHole): string => hole.id.slice(hole.id.indexOf(":") + 1);
