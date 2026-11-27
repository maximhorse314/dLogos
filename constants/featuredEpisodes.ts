/**
 * How many episodes one podcast may feature on its page (`episodes.is_featured_on_pod`).
 *
 * The cap is enforced in the API layer — `SEED_SECTIONS.featured_episode.buildWriteOps`,
 * which every featured-episode write goes through — not in the database, so raising it
 * (to 3–5) is this one change. The podcast page reads at most this many.
 */
export const MAX_FEATURED_EPISODES_PER_PODCAST = 1;
