/**
 * Static authors map for blog posts.
 *
 * Blog posts store `author_name` as a free-text column with no FK to a real
 * authors table (yet). Until we promote authors to their own schema, this
 * map resolves author metadata (avatar, role, twitter) by exact-string
 * lookup on `author_name`.
 *
 * Two known bylines today: Brian (Co-founder) and Ankit (CEO). Unknown
 * names fall back to Brian as the house byline.
 *
 * Migration path: when this grows past ~6 authors or we want
 * `/blog/by/[slug]` pages, replace with a `blog_authors` table + `author_id`
 * FK on `blog_posts`. The shape of getAuthor() / BlogAuthor stays the same;
 * only the lookup source changes.
 */

export interface BlogAuthor {
  imageUrl: string;
  role?: string;
  twitter?: string;
}

const BRIAN: BlogAuthor = {
  imageUrl: "/brian.jpeg",
  role: "Co-founder, dLogos",
  twitter: "bktwt",
};

const ANKIT: BlogAuthor = {
  imageUrl: "/ankit.jpg",
  role: "CEO, dLogos",
};

const BLOG_AUTHORS: Record<string, BlogAuthor> = {
  // Brian variants
  "Brian — Co-founder, dLogos": BRIAN,
  "Brian": BRIAN,
  // Ankit variants
  "Ankit Bhatia, CEO": ANKIT,
  "Ankit Bhatia": ANKIT,
  "Ankit": ANKIT,
  // House byline / legacy
  "Mika": BRIAN,
  "dLogos Team": BRIAN,
};

/**
 * Resolve an author's metadata by name. Unknown names fall back to BRIAN
 * as the house byline.
 */
export function getAuthor(name: string | null | undefined): BlogAuthor {
  if (!name) return BRIAN;
  return BLOG_AUTHORS[name] ?? BRIAN;
}
