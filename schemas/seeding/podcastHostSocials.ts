import { z } from "zod";

// One host social link. Exported so the review component can validate each row
// individually (per-field errors) against the same shape. `platform` /
// `custom_icon_url` are optional pass-through fields the page renders (a custom
// uploaded icon); they're not LLM-generated but MUST round-trip on edit so an
// admin save never drops an existing custom icon.
export const PodcastSocialLinkSchema = z.object({
  name: z.string().min(1),
  url: z.string().url(),
  platform: z.string().optional(),
  custom_icon_url: z.string().optional(),
});
export type PodcastSocialLink = z.infer<typeof PodcastSocialLinkSchema>;

// One host as the prompt returns it (name + optional X handle). Not written anywhere.
export const PodcastHostSchema = z.object({
  name: z.string().min(1),
  x_handle: z.string().optional(),
});
export type PodcastHost = z.infer<typeof PodcastHostSchema>;

// Output of the `podcast.host_and_socials` prompt: a list of hosts and a list of
// social links (→ podcasts.social_links). Only the social links are written today:
// hosts are podcast_hosts rows linked to profiles, which the admin adds by hand
// (AI host seeding is off; generated `hosts` are ignored on save).
export const PodcastHostSocialsSchema = z.object({
  hosts: z.array(PodcastHostSchema).default([]),
  social_links: z.array(PodcastSocialLinkSchema).default([]),
});

export type PodcastHostSocials = z.infer<typeof PodcastHostSocialsSchema>;

// Review/manage-flow validation for the podcast Socials section. Hosts left that
// section (they are podcast_hosts rows, managed in "Podcast Hosts"), so the review
// row is `{ social_links }` only. Drops soft-deleted links (rows the admin removed
// but can still restore) before validating — they aren't written and shouldn't
// block the save gate.
export const PodcastSocialsReviewSchema = z.preprocess(
  (v) => {
    if (v && typeof v === "object" && !Array.isArray(v)) {
      const o = v as { social_links?: unknown };
      const links = Array.isArray(o.social_links)
        ? o.social_links.filter((s) => !(s as { _deleted?: boolean })?._deleted)
        : o.social_links;
      return { social_links: links };
    }
    return v;
  },
  z.object({ social_links: z.array(PodcastSocialLinkSchema).default([]) }),
);
