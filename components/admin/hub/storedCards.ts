// components/admin/hub/storedCards.ts
//
// The page's stored share images as the hub sees them: the registry's og-eligible
// entries (`seoDefaultChoices`, `role: "og"`), looked up (never drawn) on open and
// drawn on the server only on Generate / Regenerate, through the share Server Actions. Shared by the Share Cards section's SEO tiles and the Links panel,
// which redraws them after a link change.

import { seoDefaultChoices, shareImageEntry, type ShareImageRef, type ShareTheme } from "@/lib/share-templates/registry";
import type { ShareEntityRef } from "@/lib/share-templates/effectiveImages";
import type { HubDataSource, HubEntity, HubStoredImage } from "./types";

/** The page's og-eligible images in one theme, in registry order (what the SEO tiles and the default picker offer). */
export function storedImageChoices(entity: HubEntity, theme: ShareTheme): Omit<HubStoredImage, "url">[] {
  return seoDefaultChoices(entity.kind)
    .filter((c) => c.theme === theme)
    .map((c) => ({ ...c, label: shareImageEntry(c.image).label }));
}

/** The page as the registry names it: by its slugs (share images are addressed by slugs only). Null when a slug is missing. */
export function hubShareImageRef(entity: HubEntity): ShareImageRef | null {
  const podcast = entity.podcast?.slug;
  const person = entity.speaker?.slug;
  if (entity.kind === "podcast") return podcast ? { page: "podcast", ids: { podcast } } : null;
  if (entity.kind === "speaker") return person ? { page: "speaker", ids: { person } } : null;
  return podcast && person ? { page: "nomination", ids: { podcast, person } } : null;
}

/** The page's share-link ref, by id (every hub entity carries both ids). */
export function hubShareRef(entity: HubEntity): ShareEntityRef | null {
  if (entity.kind === "podcast") return entity.podcast ? { kind: "podcast", podcast: entity.podcast.id } : null;
  if (entity.kind === "speaker") return entity.speaker ? { kind: "speaker", profile: entity.speaker.id } : null;
  return entity.podcast && entity.speaker ? { kind: "nomination", podcast: entity.podcast.id, profile: entity.speaker.id } : null;
}

/**
 * Ask the server to redraw every light og image this page owns. Fire and forget:
 * counts the requests the server accepted, not finished draws.
 */
export async function regenerateStoredCards(
  source: Pick<HubDataSource, "regenerateShareImage">,
  entity: HubEntity,
): Promise<{ ok: number; failed: number }> {
  let ok = 0;
  let failed = 0;
  for (const { image, theme } of storedImageChoices(entity, "light")) {
    try {
      await source.regenerateShareImage(entity, image, theme);
      ok += 1;
    } catch {
      failed += 1;
    }
  }
  return { ok, failed };
}
