// Shared helpers for the speaker section registry (bio, socials,
// embedded_media). All three run on the unified SeedingModal/ManageModal
// pipeline (SEED_SECTIONS.buildWriteOps server-side), mirroring the podcast
// registry's `_seedShared.ts`.

import type { ModalContext } from "@/components/admin/manage/types";
import { hubPersonAction } from "@/app/_shared/admin/hubActions";

// Client-side var map (snake_case, matching the server hydrator + prompt
// templates). Vestigial in the new flow (generation re-hydrates server-side via
// buildSeedVariables), but the slot is required and keeps the names single-sourced.
export function speakerSeedVars(ctx: ModalContext): Record<string, string> {
  return {
    speaker_name: ctx.speaker_name ?? "",
    x_handle: typeof ctx.x_handle === "string" ? ctx.x_handle : "",
  };
}

type ProfileRow = {
  bio?: unknown;
  categories?: unknown;
  tags?: unknown;
  social_links?: unknown;
  page_config?: unknown;
};

// Load the current profile row (bio / categories / tags / social_links / page_config) through the
// hub's profile read (`hubPersonAction` over services/profiles `getPerson`, admins only).
export async function fetchProfileRow(
  ctx: ModalContext,
  accessToken: string | null,
): Promise<ProfileRow> {
  const slug = typeof ctx.profile_slug === "string" ? ctx.profile_slug : "";
  if (!slug) throw new Error("profile_slug is required to load speaker content");
  const res = await hubPersonAction(accessToken, slug);
  if (!res.success) throw new Error(res.message || "Couldn’t load this profile.");
  return res.data;
}
