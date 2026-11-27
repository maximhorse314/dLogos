"use server";

import { z } from "zod";
import type { Envelope } from "@/types/api";
import { guard, ok, toEnvelope } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { listNominationShareTemplates, type NominationShareTemplate } from "@/services/shareCards";
import { getShareCardCta } from "@/services/appConfig";
import type { ShareCardCtaConfig } from "@/schemas/shareCardCta";

const Input = z.object({
  podcastId: z.string().uuid(),
  /** The nominee's profile id or slug. */
  nominee: z.string().trim().min(1).max(160).regex(/^[\w.-]+$/),
});

/** A nomination's admin-uploaded share slides (`services/shareCards` `listNominationShareTemplates`), for the rally deck. */
export async function loadNominationShareSlides(raw: unknown): Promise<Envelope<NominationShareTemplate[]>> {
  try {
    const { input } = await guard(raw, {
      schema: Input,
      limit: { key: "/api/v2/podcasts/guests/share-templates", max: 120 },
      messages: { invalid_input: "That nomination could not be identified." },
    });
    return ok(await callService(listNominationShareTemplates, input, (r) => (r.ok ? {} : { message: "Those cards could not be loaded. Try again." })));
  } catch (error) {
    return toEnvelope(error);
  }
}

/**
 * The site-wide share-card CTA config, for a card drawn in the browser (a live editing preview:
 * Spin/Swipe's own-words card, the hub's gallery). Public: every stored card already shows it.
 */
export async function loadShareCardCta(): Promise<Envelope<ShareCardCtaConfig>> {
  try {
    await guard(undefined, { schema: z.undefined(), limit: { key: "/api/v2/share-card-cta", max: 120 } });
    return ok(await callService(getShareCardCta, undefined, (r) => (r.ok ? {} : { message: "Couldn't load the card settings." })));
  } catch (error) {
    return toEnvelope(error);
  }
}
