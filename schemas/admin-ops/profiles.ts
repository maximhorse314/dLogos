import { z } from "zod";

// One profile social link as stored in profiles.social_links (JSONB). Mirrors the
// reserved-profile shape [{name, url}]. Strict — matches SpeakerSocialsSchema and
// seedSectionRegistry's speaker socials formatRows exactly.
//
// http(s)-only: zod's bare .url() accepts any scheme new URL() parses, including
// javascript:/data:/vbscript: — this field is rendered as an <a href> on the public
// speaker page, so an unrestricted scheme is a stored-XSS vector.
export const profileSocialLinkWriteSchema = z
  .object({
    name: z.string().min(1),
    url: z.string().url().max(500).refine((v) => /^https?:\/\//i.test(v), {
      message: "url must start with http:// or https://",
    }),
  })
  .strict();

// Update schema for the profiles table via the admin write path. The speaker
// seeding/manage pipeline only ever does single-row UPDATEs of the profile page's
// editable content fields (bio / social_links), matched by id. Strict — the field
// set matches seedSectionRegistry.formatRows for the speaker sections exactly.
// `id` is accepted here (so the same shape can describe the row) but is NOT in the
// policy's updatableColumns — it travels in the op's `match`, never `values`.
export const profilesInsertSchema = z
  .object({
    id: z.string().uuid(),
    bio: z.string().nullish(),
    // Canonical category SLUGS (constants/categories.ts) and freeform display-name
    // tags (constants/taxonomy.ts) — written together by the speaker taxonomy section.
    categories: z.array(z.string()).nullish(),
    tags: z.array(z.string()).nullish(),
    social_links: z.array(profileSocialLinkWriteSchema).nullish(),
  })
  .strict();

export const profilesUpdateSchema = profilesInsertSchema.partial();

export type ProfilesInsert = z.infer<typeof profilesInsertSchema>;
export type ProfilesUpdate = z.infer<typeof profilesUpdateSchema>;

// The columns the speaker seeding/manage write path is allowed to UPDATE on
// profiles. `id` is intentionally excluded — it identifies the row (match), it is
// not a value to write. Shared so the worker policy and any app-side guard agree.
export const PROFILE_UPDATABLE_COLUMNS = ["bio", "categories", "tags", "social_links"] as const;
