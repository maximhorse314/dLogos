/**
 * Seed editorial blog posts from the manifest at scripts/blog-content/.
 *
 * Idempotent — upserts each post by slug. Validates every body HTML
 * against the editorial allowlist (lib/blog/htmlAllowlist) before write,
 * so seeded posts can't drift from what the admin editor permits.
 *
 * Usage:
 *   # Seed every post in the manifest
 *   npx tsx scripts/seed-editorial-blog-post.ts
 *
 *   # Seed only the matching slug
 *   npx tsx scripts/seed-editorial-blog-post.ts --slug dj-the-zeitgeist
 *
 *   # Publish on seed (default: keep status from manifest, usually "draft")
 *   npx tsx scripts/seed-editorial-blog-post.ts --publish
 *
 * Requires SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY in .env.local.
 */

import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { validateBlogHtml } from "../lib/blog/htmlAllowlist";

// Minimal .env.local loader (dotenv not installed).
function loadEnv(path: string) {
  let raw: string;
  try {
    raw = readFileSync(path, "utf8");
  } catch {
    return;
  }
  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const k = trimmed.slice(0, eq).trim();
    let v = trimmed.slice(eq + 1).trim();
    if (
      (v.startsWith('"') && v.endsWith('"')) ||
      (v.startsWith("'") && v.endsWith("'"))
    ) {
      v = v.slice(1, -1);
    }
    if (!(k in process.env)) process.env[k] = v;
  }
}
loadEnv(resolve(process.cwd(), ".env.local"));

const SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local");
  process.exit(1);
}
const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

// ─────────────────────────────────────────────────────────────────────────
// CLI args
// ─────────────────────────────────────────────────────────────────────────

const args = process.argv.slice(2);
function flag(name: string): boolean {
  return args.includes(`--${name}`);
}
function flagValue(name: string): string | undefined {
  const idx = args.indexOf(`--${name}`);
  if (idx === -1) return undefined;
  return args[idx + 1];
}
const onlySlug = flagValue("slug");
const forcePublish = flag("publish");

// ─────────────────────────────────────────────────────────────────────────
// Types + helpers
// ─────────────────────────────────────────────────────────────────────────

interface ManifestPost {
  slug: string;
  title: string;
  description: string;
  author_name: string;
  category: { name: string; slug: string; sort_order?: number };
  tags?: { name: string; slug: string }[];
  content_file: string;
  meta_title?: string;
  meta_description?: string;
  status?: "draft" | "published";
  cover_image_url?: string;
}

async function ensureCategory(
  name: string,
  slug: string,
  sortOrder = 0,
): Promise<string> {
  const { data: existing } = await supabase
    .from("blog_categories")
    .select("id")
    .eq("slug", slug)
    .maybeSingle();
  if (existing) return existing.id;
  const { data, error } = await supabase
    .from("blog_categories")
    .insert({ name, slug, sort_order: sortOrder })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}

async function ensureTag(name: string, slug: string): Promise<string> {
  const { data: existing } = await supabase
    .from("blog_tags")
    .select("id")
    .eq("slug", slug)
    .maybeSingle();
  if (existing) return existing.id;
  const { data, error } = await supabase
    .from("blog_tags")
    .insert({ name, slug })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}

async function seedPost(
  post: ManifestPost,
  contentDir: string,
): Promise<void> {
  const contentHtml = readFileSync(
    resolve(contentDir, post.content_file),
    "utf8",
  ).trim();

  // Pre-flight: run the same validator the API uses. Bail loudly on issues so
  // seeded content never drifts from what the admin editor would accept.
  const check = validateBlogHtml(contentHtml);
  if (!check.ok) {
    console.error(
      `\n❌ ${post.slug}: body HTML violates the editorial allowlist:`,
    );
    for (const issue of check.issues) {
      console.error(`   • ${issue.message}`);
    }
    throw new Error(`Validation failed for ${post.slug}`);
  }

  const categoryId = await ensureCategory(
    post.category.name,
    post.category.slug,
    post.category.sort_order ?? 0,
  );

  const tagIds: string[] = [];
  for (const tag of post.tags ?? []) {
    tagIds.push(await ensureTag(tag.name, tag.slug));
  }

  const status = forcePublish ? "published" : post.status ?? "draft";

  const fields = {
    slug: post.slug,
    title: post.title,
    description: post.description,
    content_md: null as string | null,
    content_html: contentHtml,
    cover_image_url: post.cover_image_url ?? null,
    category_id: categoryId,
    status,
    author_name: post.author_name,
    meta_title: post.meta_title ?? post.title,
    meta_description: post.meta_description ?? post.description,
    created_by: "admin" as const,
    published_at: new Date().toISOString(),
  };

  const { data: existing } = await supabase
    .from("blog_posts")
    .select("id, status")
    .eq("slug", post.slug)
    .maybeSingle();

  let postId: string;
  if (existing) {
    const { data, error } = await supabase
      .from("blog_posts")
      .update(fields)
      .eq("id", existing.id)
      .select("id")
      .single();
    if (error) throw error;
    postId = data.id;
    console.log(`✓ updated ${post.slug} (id=${postId}, status=${status})`);
  } else {
    const { data, error } = await supabase
      .from("blog_posts")
      .insert(fields)
      .select("id")
      .single();
    if (error) throw error;
    postId = data.id;
    console.log(`✓ created ${post.slug} (id=${postId}, status=${status})`);
  }

  // Tag links: replace
  await supabase.from("blog_post_tags").delete().eq("post_id", postId);
  if (tagIds.length > 0) {
    await supabase
      .from("blog_post_tags")
      .insert(tagIds.map((tag_id) => ({ post_id: postId, tag_id })));
  }
}

// ─────────────────────────────────────────────────────────────────────────
// Main
// ─────────────────────────────────────────────────────────────────────────

async function main() {
  const manifestPath = resolve(
    process.cwd(),
    "scripts/blog-content/manifest.json",
  );
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as {
    posts: ManifestPost[];
  };
  const contentDir = dirname(manifestPath);

  const targets = onlySlug
    ? manifest.posts.filter((p) => p.slug === onlySlug)
    : manifest.posts;

  if (targets.length === 0) {
    console.error(
      `No posts to seed${onlySlug ? ` (no match for --slug ${onlySlug})` : ""}.`,
    );
    process.exit(1);
  }

  console.log(
    `Seeding ${targets.length} post${targets.length === 1 ? "" : "s"}…\n`,
  );
  for (const post of targets) {
    await seedPost(post, contentDir);
  }
  console.log(`\nDone. View any post at /blog/<slug>.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
