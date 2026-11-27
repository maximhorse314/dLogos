// Shared helpers for the nomination section registry.

import type { ModalContext } from "@/components/admin/manage/types";

// The /ai/generate endpoint hydrates nomination variables server-side from
// (podcast_id, x_handle). Modal-side `variables` only needs to pass through
// what the modal already has on hand; the endpoint merges and caller-side
// values win. Keep this minimal so the modal doesn't need to fetch profiles.
export function nominationVars(ctx: ModalContext): Record<string, string> {
  return {
    nomineeName: ctx.nominee_name ?? "",
    xHandle: typeof ctx.x_handle === "string" ? ctx.x_handle.replace(/^@/, "") : "",
    podcastName: ctx.podcast_name ?? "",
    podcastDescription: ctx.podcast_description ?? "",
  };
}

// Manage READS name the nominee by profile slug / id, never by an empty handle: these
// endpoints treat a missing filter as "no filter" and would return podcast-level or
// ANOTHER nominee's rows for the admin to edit. So both helpers throw instead.

/**
 * The hub page ref for this nominee's own rows (`hubNominationMetadataAction`,
 * `hubNominationUpdatesAction`): the show and the nominee's profile id.
 */
export function nomineeRef(ctx: ModalContext): { kind: "nomination"; podcastId: string; profileId: string } {
  if (!ctx.podcast_id || !ctx.profile_id) throw new Error("This nominee has no profile to load by");
  return { kind: "nomination", podcastId: ctx.podcast_id, profileId: ctx.profile_id };
}

/** Unwraps a hub read for a section's `loadRows`: its data, or its sentence as the thrown error. */
export function hubData<T>(res: { success: boolean; data?: T | null; message?: string | null }, fallback: string): T {
  if (!res.success || res.data == null) throw new Error(res.message || fallback);
  return res.data;
}

/**
 * The nominee filter for the hub's topics read (`hubTopicsAction`): the profile id under
 * `idParam`, else the handle under `handleParam` (the legacy nominee with no profiles row).
 */
export function nomineeFilter(ctx: ModalContext, idParam: string, handleParam: string): Record<string, string> {
  if (ctx.profile_id) return { [idParam]: ctx.profile_id };
  if (typeof ctx.x_handle === "string" && ctx.x_handle.replace(/^@/, "")) return { [handleParam]: ctx.x_handle };
  throw new Error("This nominee has no profile id or X handle to load by");
}
