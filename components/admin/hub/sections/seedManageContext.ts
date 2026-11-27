// components/admin/hub/sections/seedManageContext.ts
//
// Seed and Manage are Hub-NATIVE sections (SeedSection, ManageSection) — unlike
// every other tool, the Hub no longer asks the page's pencil to open them (see
// docs/features/admin-hub/architecture.md). So this is the Hub's own version of
// adminEditTools.ts's per-kind seed/manage gates, read straight off a HubEntity
// instead of the pencil's props, plus the {surface, context} shape
// useSeedingFlow/useManageDrafts expect.
//
// KEEP THESE GATES IN SYNC WITH adminEditTools.ts's "seed"/"manage" rules: they
// describe the same two capabilities, just for a HubEntity instead of a page's
// AdminEditButton props. Manage's nomination sections read existing rows by the
// nominee's profile slug / id (handle as the fallback; see
// registry/nomination/_shared.ts), so a nominee needs a slug or a handle.
import type { HubEntity } from "../types";
import type { ModalContext, Surface } from "@/components/admin/manage/types";

export function seedAvailableFor(entity: HubEntity): boolean {
  switch (entity.kind) {
    case "podcast":
      return !!entity.podcast;
    case "speaker":
      return !!(entity.speaker?.id && entity.speaker?.xHandle);
    case "nomination":
      return !!entity.podcast && !!(entity.speaker?.id || entity.speaker?.xHandle);
    default:
      return false;
  }
}

/** Nomination Manage needs something its reads can name the nominee by (see header note); podcast/speaker match Seed's gate. */
export function manageAvailableFor(entity: HubEntity): boolean {
  switch (entity.kind) {
    case "podcast":
      return !!entity.podcast;
    case "speaker":
      return !!(entity.speaker?.id && entity.speaker?.xHandle);
    case "nomination":
      return !!entity.podcast && !!entity.speaker?.id && !!(entity.speaker.slug || entity.speaker.xHandle);
    default:
      return false;
  }
}

export function modalContextFor(entity: HubEntity): { surface: Surface; context: ModalContext } | null {
  if (entity.kind === "podcast") {
    if (!entity.podcast) return null;
    return {
      surface: "podcast",
      context: {
        podcast_id: entity.podcast.id,
        podcast_name: entity.podcast.name,
        podcast_slug: entity.podcast.slug,
      },
    };
  }
  if (entity.kind === "speaker") {
    if (!entity.speaker) return null;
    return {
      surface: "speaker",
      context: {
        profile_id: entity.speaker.id,
        profile_slug: entity.speaker.slug || undefined,
        speaker_name: entity.speaker.name,
        x_handle: entity.speaker.xHandle ?? "",
      },
    };
  }
  if (!entity.podcast || !entity.speaker) return null;
  return {
    surface: "nomination",
    context: {
      podcast_id: entity.podcast.id,
      podcast_name: entity.podcast.name,
      profile_id: entity.speaker.id,
      profile_slug: entity.speaker.slug || undefined,
      x_handle: entity.speaker.xHandle ?? "",
      nominee_name: entity.speaker.name,
    },
  };
}
