// Shared helpers for the podcast section registry.

import type { ModalContext } from '@/components/admin/manage/types';
import { formatCategoryRegistryForPrompt } from '@/constants/categories';

// Computed once per module load — the registry is a static constant, so
// repeating the format on every call would be pure overhead.
const CATEGORY_REGISTRY_BLOCK = formatCategoryRegistryForPrompt();

export function podcastVars(ctx: ModalContext): Record<string, string> {
  return {
    podcastName: ctx.podcast_name ?? '',
    podcastDescription: ctx.podcast_description ?? '',
    candidates: typeof ctx.candidates === 'string' ? ctx.candidates : '',
    episodeTitle: typeof ctx.episodeTitle === 'string' ? ctx.episodeTitle : '',
    transcript: typeof ctx.transcript === 'string' ? ctx.transcript : '',
    topics: typeof ctx.topics === 'string' ? ctx.topics : '',
    // Injected into prompts via {{categoryRegistry}}. Kept on every podcast
    // section's vars (rather than only the two that use it today) so future
    // sections can reference the registry without touching the modal.
    categoryRegistry: CATEGORY_REGISTRY_BLOCK,
  };
}

// Both embedded-media targets (clips, deep dives) write to podcast_embedded_media
// keyed by (podcast_id, asset_type).
export const podcastMediaBase = (assetType: 'media' | 'link') => (ctx: ModalContext) => ({
  podcast_id: ctx.podcast_id,
  asset_type: assetType,
});
