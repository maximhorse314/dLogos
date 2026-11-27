// Shared helpers for the NEW-pipeline podcast section registry (description,
// categories, socials, hosts). These sections seed/save through the unified
// SeedingModal/ManageModal pipeline (SEED_SECTIONS.buildWriteOps).

import type { ModalContext } from "@/components/admin/manage/types";
import { hubPodcastAction } from "@/app/_shared/admin/hubActions";
import { formatCategorySlugRegistryForPrompt } from "@/constants/categories";

const CATEGORY_REGISTRY_BLOCK = formatCategorySlugRegistryForPrompt();

// Client-side var map (snake_case, matching the server hydrator + prompt
// templates). `ai.variables` is largely vestigial in the new flow (generation
// re-hydrates server-side via buildSeedVariables), but the slot is required and
// keeps the names single-sourced.
export function podcastSeedVars(ctx: ModalContext): Record<string, string> {
  return {
    podcast_name: ctx.podcast_name ?? "",
    podcast_description: typeof ctx.podcast_description === "string" ? ctx.podcast_description : "",
    category_registry: CATEGORY_REGISTRY_BLOCK,
  };
}

type PodcastRow = {
  categories?: unknown;
  tags?: unknown;
  description?: unknown;
  social_links?: unknown;
  /** podcast_hosts → profiles, embedded by the endpoint (see lib/podcast/hosts.ts). */
  hosts?: unknown;
  page_config?: unknown;
};

// Load the current podcast row (categories/description/social_links/page_config live on
// top-level podcast columns; `hosts` is embedded from podcast_hosts) through the hub's podcast
// read (`hubPodcastAction` over services/podcasts `getPodcastGate`, an admin or the show's
// manager). Every Manage-modal podcast section loads through here, on open and on the post-save
// reload; a Server Action is never CDN-cached, so the reload always sees the saved row.
// Server Actions run one at a time, so the sections' parallel loads share one in-flight read.
const inFlight = new Map<string, Promise<PodcastRow>>();

export async function fetchPodcastRow(
  ctx: ModalContext,
  accessToken: string | null,
): Promise<PodcastRow> {
  const slug = typeof ctx.podcast_slug === "string" ? ctx.podcast_slug : "";
  if (!slug) throw new Error("podcast_slug is required to load podcast content");
  let read = inFlight.get(slug);
  if (!read) {
    read = hubPodcastAction(accessToken, slug)
      .then((res): PodcastRow => {
        if (!res.success) throw new Error(res.message || "Couldn’t load this podcast.");
        return res.data;
      })
      .finally(() => inFlight.delete(slug));
    inFlight.set(slug, read);
  }
  return read;
}
