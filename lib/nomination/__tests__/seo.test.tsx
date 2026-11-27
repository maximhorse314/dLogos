import fs from "fs";
import path from "path";
import React from "react";
import ts from "typescript";
import { renderToStaticMarkup } from "react-dom/server";
import GuestSEOHead from "@/components/GuestSEOHead";
import { getBaseUrl } from "@/utils/url-helpers";
import {
  buildGuestJsonLd,
  buildGuestSeo,
  guestArticleTags,
  guestTwitterCreator,
  latestTimestamp,
} from "@/lib/nomination/seo";

// `next/head` renders nothing outside a Pages app; inline its children so the
// JSON-LD `GuestSEOHead` emits can be read back.
jest.mock("next/head", () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));


/**
 * The Pages route's own `resolveGuestOgImage` / `getLatestTimestamp`, transpiled from its
 * source, so the copies in `lib/nomination/seo.ts` are compared against the real thing
 * rather than a re-statement of it. Skipped once the Pages route is gone.
 */
const PAGES_ROUTE = path.resolve(__dirname, "../../../pages/pages/podcasts/[slug]/guests/[xHandle]/index.tsx");
const havePages = fs.existsSync(PAGES_ROUTE);

function pagesFunction<T>(name: string, deps: Record<string, unknown>): T {
  const src = fs.readFileSync(PAGES_ROUTE, "utf8").replace(/\r\n/g, "\n");
  const start = src.indexOf(`function ${name}(`);
  const end = src.indexOf("\n}\n", start);
  if (start < 0 || end < 0) throw new Error(`${name} not found in the Pages route`);
  const js = ts.transpileModule(src.slice(start, end + 2), {
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.None },
  }).outputText;
  return new Function(...Object.keys(deps), `${js}\nreturn ${name};`)(...Object.values(deps)) as T;
}

const podcast = {
  slug: "jre",
  name: "The Joe Rogan Experience",
  description: "<p>Long-form <b>conversations</b> with the most interesting people on the planet, three hours at a time, every week.</p>",
  image_url: "/api/image-proxy?url=x",
  updated_at: "2026-09-01T00:00:00.000Z",
};
const nominee = { first_name: "Michael", last_name: "Saylor", x_handle: "@saylor", image_url: "https://pbs.twimg.com/a_normal.jpg", bio: "Bitcoin." };
const topics = [
  { id: "t1", title: "Bitcoin as property", description: "", votes_count: 12, updated_at: "2026-09-20T10:00:00.000Z" },
  { id: "t2", title: "Energy", votes_count: 3, updated_at: "not a date" },
];
const questions = [{ id: "q1", title: "Why now?", description: "The timing question", votes_count: 0, updated_at: "2026-09-10T00:00:00.000Z" }];

describe("latestTimestamp", () => {
  const inputs: Array<Array<string | null | undefined>> = [
    [],
    [null, undefined, "garbage"],
    ["2026-09-01T00:00:00Z", "2026-09-20T10:00:00.000Z", null, "2026-01-01"],
  ];
  it("takes the latest valid date, as ISO", () => {
    expect(latestTimestamp(inputs[0])).toBeUndefined();
    expect(latestTimestamp(inputs[1])).toBeUndefined();
    expect(latestTimestamp(inputs[2])).toBe("2026-09-20T10:00:00.000Z");
  });
  (havePages ? it : it.skip)("matches the Pages route's getLatestTimestamp", () => {
    const pagesLatest = pagesFunction<typeof latestTimestamp>("getLatestTimestamp", {});
    for (const values of inputs) expect(latestTimestamp(values)).toBe(pagesLatest(values));
  });
});

describe("buildGuestSeo (the Pages route's getServerSideProps SEO block)", () => {
  const input = {
    siteUrl: "https://dlogos.xyz",
    podcast,
    nominee,
    nomineeSlug: "michael-saylor",
    nomineeXHandle: "@saylor",
    customTitle: null,
    signatureCount: 1234,
    pledgeEnabled: false,
    pledgeStats: { pledge_count: 2, total_amount_cents: 500000, unique_backers: 2 },
    firstVoteAt: "2026-08-01T00:00:00.000Z",
    topics,
    questions,
  };

  it("title, description, keywords, canonical and modified time", () => {
    const seo = buildGuestSeo(input);
    expect(seo.title).toBe("Get Michael Saylor on The Joe Rogan Experience | dLogos");
    expect(seo.description).toBe(
      "Vote to get Michael Saylor on The Joe Rogan Experience! Join 1,234 supporters who want to see this dialogue happen. " +
        "Long-form conversations with the most interesting people on the planet, three hours at a time, every...",
    );
    expect(seo.keywords).toBe(
      "Michael Saylor, The Joe Rogan Experience, The Joe Rogan Experience podcast, Michael Saylor The Joe Rogan Experience, " +
        "vote Michael Saylor, nominate Michael Saylor, The Joe Rogan Experience guests, The Joe Rogan Experience nominations, " +
        "The Joe Rogan Experience voting, podcast guest voting, @saylor, Bitcoin as property, Energy, Why now?",
    );
    expect(seo.canonicalUrl).toBe("https://dlogos.xyz/podcasts/jre/guests/michael-saylor");
    expect(seo.modifiedTime).toBe("2026-09-20T10:00:00.000Z");
  });

  it("custom_title overrides the whole title; a blank one does not", () => {
    expect(buildGuestSeo({ ...input, customTitle: "  Saylor on JRE  " }).title).toBe("Saylor on JRE | dLogos");
    expect(buildGuestSeo({ ...input, customTitle: "   " }).title).toBe("Get Michael Saylor on The Joe Rogan Experience | dLogos");
  });

  it("the pledge sentence appears only when the show takes pledges", () => {
    expect(buildGuestSeo({ ...input, pledgeEnabled: true }).description).toContain(
      "dialogue happen. $5,000 has been pledged by 2 backers so far. Long-form",
    );
  });

  it("no description, no topics: no trailing snippet, no empty keyword runs", () => {
    const seo = buildGuestSeo({ ...input, podcast: { ...podcast, description: null }, topics: [], questions: [], nomineeXHandle: null });
    expect(seo.description.endsWith("dialogue happen. ")).toBe(true);
    expect(seo.keywords.endsWith("podcast guest voting, ")).toBe(true);
  });
});

describe("head helpers", () => {
  it("article tags: five topics, then five questions", () => {
    const many = (p: string) => Array.from({ length: 7 }, (_, i) => ({ title: `${p}${i}` }));
    expect(guestArticleTags(many("t"), many("q"))).toEqual(["t0", "t1", "t2", "t3", "t4", "q0", "q1", "q2", "q3", "q4"]);
  });
  it("twitter creator", () => {
    expect(guestTwitterCreator("@saylor")).toBe("@saylor");
    expect(guestTwitterCreator("saylor")).toBe("@saylor");
    expect(guestTwitterCreator(null)).toBe("@dLogosxyz");
  });
});

describe("buildGuestJsonLd matches components/GuestSEOHead", () => {
  function pagesGraph(props: React.ComponentProps<typeof GuestSEOHead>): unknown {
    const html = renderToStaticMarkup(<GuestSEOHead {...props} />);
    const json = html.replace(/^<script[^>]*>/, "").replace(/<\/script>$/, "");
    return JSON.parse(json);
  }

  const props = {
    podcast: podcast as never,
    nominee: nominee as never,
    canonicalUrl: "https://dlogos.xyz/podcasts/jre/guests/michael-saylor",
    imageUrl: "https://cdn/starred.jpg",
    voteCount: 1234,
    topTopics: topics as never,
    topQuestions: questions as never,
    modifiedTime: "2026-09-20T10:00:00.000Z",
  };

  it.each([
    ["a full page", props],
    ["no topics, no image, no modified time", { ...props, topTopics: [], topQuestions: [], imageUrl: "", modifiedTime: undefined }],
    [
      "a handle-only nominee without a podcast description",
      { ...props, nominee: { x_handle: "@anon" } as never, podcast: { ...podcast, description: null } as never },
    ],
  ])("%s", (_label, p) => {
    expect(buildGuestJsonLd({ siteUrl: getBaseUrl(), ...p })).toEqual(pagesGraph(p));
  });
});
