import { z } from "zod";
import { guardRequest, preflight, routeHeaders, toResponse, type RouteGuardConfig } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { listIndexPodcasts, listIndexSpeakers, listLatestPosts } from "@/services/discovery";

const NoQuery = z.object({});
/** For crawlers: no CORS, no origin or bot check, the crawler budget. */
const CONFIG: RouteGuardConfig<typeof NoQuery> = { schema: NoQuery, methods: ["GET", "HEAD"], cors: false, origin: false, bots: false, limit: { key: "/api/llms-full.txt", max: 120 } };
const baseUrl = () => process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_BASE_URL || "https://dlogos.xyz";
const TEXT = { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400" };

export const OPTIONS = (request: Request) => preflight(request, CONFIG);

const line = (text: string | null | undefined, html = false) =>
  (html ? (text ?? "").replace(/<[^>]*>/g, "") : (text ?? "")).replace(/\s+/g, " ").slice(0, 160);

/** GET /llms-full.txt (named by public/llms.txt and robots.txt): every show, listed speaker and post, for AI crawlers. */
export async function GET(request: Request) {
  try {
    const { headers } = await guardRequest(request, CONFIG);
    const [{ data: shows }, { data: speakers }, { data: posts }] = await Promise.all([
      callService(listIndexPodcasts, {}),
      callService(listIndexSpeakers, {}),
      callService(listLatestPosts, { limit: 5000 }),
    ]);
    const site = baseUrl();
    const lines = [
      `# dLogos full index — generated ${new Date().toISOString()}`,
      "",
      "## Podcasts",
      ...shows.map((p) => `- [${p.name}](${site}/podcasts/${p.slug}) — ${line(p.description, true)}`),
      "\n## Speakers",
      ...speakers.map((s) => `- [${s.name}](${site}/profiles/${s.slug ?? s.handle}) — ${line(s.bio)}`),
      "\n## Blog posts",
      ...posts.map((p) => `- [${p.title}](${site}/blog/${p.slug}) — ${line(p.description)}`),
    ];
    return new Response(lines.join("\n"), { headers: { ...Object.fromEntries(headers), ...TEXT } });
  } catch (error) {
    return toResponse(error, { headers: routeHeaders(request, CONFIG) });
  }
}
