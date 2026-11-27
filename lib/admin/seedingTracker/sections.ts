import type { PageType, SectionMeta } from "./types";

/**
 * Source of truth for which sections appear in the admin Seeding Tracker
 * per page type. When adding a new seedable section, update this file AND
 * add a matching flag computation to the get_admin_seeding_overview RPC
 * (see docs/features/seeding/playbook.md → Admin Seeding Tracker).
 */
export const SEEDING_SECTIONS: Record<PageType, readonly SectionMeta[]> = {
  podcast: [
    { key: "description",      label: "Description" },
    // The flag is set by podcasts.categories, but the section writes tags too.
    { key: "categories",       label: "Categories & Tags" },
    { key: "hosts",            label: "Hosts" },
    { key: "social_links",     label: "Social Links" },
    { key: "similar_pods",     label: "Similar Podcasts" },
    { key: "topics_questions", label: "Topics & Questions" },
    // Set when ANY of the show's episodes carries categories — the section annotates a
    // batch of episodes, so per-episode completeness is not a page-level fact.
    { key: "episode_taxonomy", label: "Episode Categories & Tags" },
    { key: "featured_episode", label: "Featured Episode" },
    { key: "latest_episode",   label: "Latest Episode" },
    { key: "clips",            label: "Community Highlights" },
    { key: "deep_dives",       label: "Deep Dives" },
  ],
  nomination: [
    { key: "why_this_matters",       label: "Why This Matters" },
    { key: "tags",                   label: "Tags" },
    { key: "topics",                 label: "Topics & Questions" },
    { key: "comments",               label: "Comments" },
    { key: "what_people_are_saying", label: "What People Are Saying" },
    { key: "updates",                label: "Updates" },
    { key: "catalysts",              label: "Key Catalysts" },
    { key: "custom_share_templates", label: "Custom Share Templates" },
    { key: "sponsor",                label: "Sponsor" },
  ],
  speaker: [
    { key: "bio",            label: "Bio" },
    // Flag is set by profiles.categories being non-empty; the section also writes
    // profiles.tags, but tags alone do not mark it seeded (see the RPC migration
    // 20260731130000 and checkMissingSpeakerSections for why).
    { key: "categories",     label: "Categories & Tags" },
    { key: "socials",        label: "Socials" },
    { key: "embedded_media", label: "Embedded Media" },
  ],
} as const;

export function getSectionsFor(pageType: PageType): readonly SectionMeta[] {
  return SEEDING_SECTIONS[pageType];
}
