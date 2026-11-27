import type { NextApiRequest, NextApiResponse } from "next";
import { createBackendSupabaseClient } from "@/services/backendAuthService";

export default async function handler(_: NextApiRequest, res: NextApiResponse) {
  const supabase = createBackendSupabaseClient();
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://dlogos.xyz";
  const lines: string[] = [`# dLogos full index — generated ${new Date().toISOString()}`, ""];

  const { data: podcasts } = await supabase
    .from("podcasts")
    .select("slug, name, description")
    .order("spotify_rank", { ascending: true, nullsFirst: false })
    .limit(5000);
  lines.push("## Podcasts");
  for (const p of podcasts || []) {
    const desc = (p.description || "").replace(/<[^>]*>/g, "").replace(/\s+/g, " ").slice(0, 160);
    lines.push(`- [${p.name}](${baseUrl}/podcasts/${p.slug}) — ${desc}`);
  }

  // Discovery filter: scraped public figures (profile_type='reserved') are always
  // enumerable; registered KOLs require explicit opt-in (is_public=true) to preserve
  // pre-consolidation llms-full behavior.
  const { data: speakers } = await supabase
    .from("profiles")
    .select("x_handle, first_name, last_name, bio")
    .or("profile_type.eq.reserved,and(node_type.eq.kol,is_public.eq.true)")
    .order("x_follower_count", { ascending: false, nullsFirst: false })
    .limit(5000);
  lines.push("\n## Speakers");
  for (const s of speakers || []) {
    const handle = String(s.x_handle || "").replace(/^@/, "");
    const name = [s.first_name, s.last_name].filter(Boolean).join(" ") || handle;
    const bio = (s.bio || "").replace(/\s+/g, " ").slice(0, 160);
    lines.push(`- [${name}](${baseUrl}/profiles/${handle}) — ${bio}`);
  }

  const { data: posts } = await supabase
    .from("blog_posts")
    .select("slug, title, description, meta_description")
    .eq("status", "published")
    .order("published_at", { ascending: false })
    .limit(5000);
  lines.push("\n## Blog posts");
  for (const p of posts || []) {
    const desc = (p.description || p.meta_description || "").replace(/\s+/g, " ").slice(0, 160);
    lines.push(`- [${p.title}](${baseUrl}/blog/${p.slug}) — ${desc}`);
  }

  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.setHeader("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=86400");
  res.status(200).send(lines.join("\n"));
}
