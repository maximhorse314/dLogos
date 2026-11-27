/**
 * `page_config.share_overrides.seoDefaultVariant` -> what the three SSR pages'
 * og:image candidate chains should try instead of the hardcoded tone default.
 *
 * ONE PLACE, because all three pages (nomination, podcast, speaker) resolve the
 * same code space (tone codes, custom-slot codes) the same way, and a second
 * copy per page is exactly how they would drift on which table/columns a "c3"
 * default reads from.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { isCustomSlotCode, isShareParamCode, customSlotFromCode } from "../../../../../lib/share-templates/config";
import { findCustomTemplateRow } from "../../../../../lib/share-templates/customTemplatesDb";
import type { HubKind } from "@/schemas/adminHub";

export interface DefaultVariantResolution {
  /** A custom upload's stored URL, when the admin picked one (`c1`..`c9`). Takes priority over `toneCode` when present. */
  customImageUrl: string | null;
  /** The tone code to render/serve — the admin's choice if it's a legal tone code, else `fallbackTone`. */
  toneCode: string;
}

/**
 * `variant` is `page_config.share_overrides.seoDefaultVariant`, read by the
 * caller (it already has the page_config blob in hand for podcast/speaker, or
 * a best-effort `readShareOverrides` call for nomination). Never throws: an
 * unreadable custom-slot row degrades to `fallbackTone`, same as every other
 * best-effort step in this pipeline.
 */
export async function resolveSeoDefaultVariant(
  client: SupabaseClient,
  kind: HubKind,
  ref: { podcastId?: string | null; profileId?: string | null },
  variant: string | null | undefined,
  fallbackTone: string,
): Promise<DefaultVariantResolution> {
  const code = variant?.trim() || null;
  if (!code) return { customImageUrl: null, toneCode: fallbackTone };

  if (isCustomSlotCode(code)) {
    const slot = customSlotFromCode(code);
    if (slot === null) return { customImageUrl: null, toneCode: fallbackTone };
    try {
      const { data } = await findCustomTemplateRow(
        client,
        { kind, podcastId: ref.podcastId ?? null, profileId: ref.profileId ?? null },
        slot,
      );
      return { customImageUrl: data?.image_url ?? null, toneCode: fallbackTone };
    } catch {
      return { customImageUrl: null, toneCode: fallbackTone };
    }
  }

  if (isShareParamCode(code)) return { customImageUrl: null, toneCode: code };
  return { customImageUrl: null, toneCode: fallbackTone };
}
