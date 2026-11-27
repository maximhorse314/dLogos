import { z } from "zod";

// Output of the speaker "socials" seeding section: the speaker's social links as
// stored in profiles.social_links (JSONB, shape [{name, url}]). Single-item
// section — the full array rides on items and UPDATEs profiles.social_links by id.
//
// http(s)-only: zod's bare .url() accepts any scheme new URL() parses, including
// javascript:/data:/vbscript: — this field is rendered as an <a href> on the public
// speaker page, so an unrestricted scheme is a stored-XSS vector. An LLM won't
// generate a malicious scheme, but this also gates the admin's manual edits in the
// Manage modal, so it must be enforced here too, not just trusted to generation.
export const SpeakerSocialLinkSchema = z.object({
  name: z.string().trim().min(1).max(60),
  url: z.string().trim().url().max(500).refine((v) => /^https?:\/\//i.test(v), {
    message: "url must start with http:// or https://",
  }),
});

export const SpeakerSocialsSchema = z.object({
  // Allow an empty list — a speaker may have no discoverable socials; a hard
  // "must contain at least 1" failure is worse than seeding nothing.
  items: z.array(SpeakerSocialLinkSchema),
});

export type SpeakerSocialLink = z.infer<typeof SpeakerSocialLinkSchema>;
export type SpeakerSocials = z.infer<typeof SpeakerSocialsSchema>;

// Review/manage-flow validation: same as SpeakerSocialsSchema but drops
// soft-deleted rows (removed but still restorable in the review UI) before
// validating — they aren't written and shouldn't block the save gate.
export const SpeakerSocialsReviewSchema = z.preprocess((v) => {
  if (v && typeof v === "object" && !Array.isArray(v)) {
    const o = v as { items?: unknown };
    const items = Array.isArray(o.items)
      ? o.items.filter((s) => !(s as { _deleted?: boolean })?._deleted)
      : o.items;
    return { ...o, items };
  }
  return v;
}, SpeakerSocialsSchema);
