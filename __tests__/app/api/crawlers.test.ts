/** @jest-environment node */
/**
 * The sitemaps and llms-full.txt through their App Router handlers: the HTTP half (method, the
 * document's shape and type, caching). What they list is read on PGlite
 * (`services/__tests__/pglite/crawlerIndexes.pglite.ts`).
 */
jest.mock("@/db/client", () => ({ getDb: jest.fn(async () => ({})) }));
jest.mock("@/services/discovery", () => ({
  listSitemapPodcasts: jest.fn(async () => [{ slug: "the-show", updatedAt: "2026-10-01T00:00:00.000Z" }]),
  listSitemapGuests: jest.fn(async () => [{ podcastSlug: "the-show", nomineeSlug: "ada-lovelace" }]),
  listSitemapSpeakers: jest.fn(async () => [{ slug: "ada-lovelace", updatedAt: null }]),
  listIndexPodcasts: jest.fn(async () => [{ slug: "the-show", name: "The Show", description: "<p>A <b>show</b></p>" }]),
  listIndexSpeakers: jest.fn(async () => [{ slug: "ada-lovelace", handle: "ada", name: "Ada Lovelace", bio: "Math" }]),
  listLatestPosts: jest.fn(async () => [{ slug: "hello", title: "Hello", description: "First post" }]),
}));

import * as index from "@/app/api/sitemap.xml/route";
import * as staticPages from "@/app/api/sitemap-static.xml/route";
import * as podcasts from "@/app/api/sitemap-podcasts.xml/route";
import * as guests from "@/app/api/sitemap-guests.xml/route";
import * as speakers from "@/app/api/sitemap-speakers.xml/route";
import * as llms from "@/app/api/llms-full.txt/route";
import { listSitemapGuests } from "@/services/discovery";

let ip = 0;
const get = (path: string, method = "GET") =>
  new Request(`https://dlogos.xyz${path}`, { method, headers: { "x-forwarded-for": `60.0.0.${++ip}`, "user-agent": "Googlebot/2.1" } });

beforeEach(() => {
  process.env.NEXT_PUBLIC_SITE_URL = "https://dlogos.xyz";
  jest.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

it("the index names every sitemap, to a crawler", async () => {
  const res = await index.GET(get("/api/sitemap.xml"));
  expect(res.status).toBe(200);
  expect(res.headers.get("content-type")).toBe("text/xml");
  const xml = await res.text();
  for (const name of ["static", "podcasts", "speakers", "guests", "blog", "episodes"]) expect(xml).toContain(`https://dlogos.xyz/sitemap-${name}.xml`);
});

it("the static, podcast, guest and speaker sitemaps list their pages", async () => {
  expect(await (await staticPages.GET(get("/api/sitemap-static.xml"))).text()).toContain("<loc>https://dlogos.xyz/learn/audience-driven-podcasting</loc>");
  const show = await (await podcasts.GET(get("/api/sitemap-podcasts.xml"))).text();
  expect(show).toContain("<loc>https://dlogos.xyz/podcasts</loc>");
  expect(show).toContain("<loc>https://dlogos.xyz/podcasts/the-show</loc>");
  expect(await (await guests.GET(get("/api/sitemap-guests.xml"))).text()).toContain("<loc>https://dlogos.xyz/podcasts/the-show/guests/ada-lovelace</loc>");
  const people = await (await speakers.GET(get("/api/sitemap-speakers.xml"))).text();
  expect(people).toContain("<loc>https://dlogos.xyz/profiles/ada-lovelace</loc>");
  expect(people).not.toContain("<lastmod>");
});

it("llms-full.txt is plain text, html stripped, people by slug", async () => {
  const res = await llms.GET(get("/api/llms-full.txt"));
  expect(res.headers.get("content-type")).toBe("text/plain; charset=utf-8");
  const text = await res.text();
  expect(text).toContain("- [The Show](https://dlogos.xyz/podcasts/the-show) — A show");
  expect(text).toContain("- [Ada Lovelace](https://dlogos.xyz/profiles/ada-lovelace) — Math");
  expect(text).toContain("- [Hello](https://dlogos.xyz/blog/hello) — First post");
});

it("a failed read is a 500 envelope; another method is a 405", async () => {
  (listSitemapGuests as jest.Mock).mockRejectedValueOnce(new Error("down"));
  expect((await guests.GET(get("/api/sitemap-guests.xml"))).status).toBe(500);
  expect((await index.GET(get("/api/sitemap.xml", "POST"))).status).toBe(405);
});
