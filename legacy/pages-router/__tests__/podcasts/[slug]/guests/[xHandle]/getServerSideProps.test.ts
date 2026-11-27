/**
 * Shape test for the guest page's getServerSideProps.
 *
 * The page module has a heavy transitive import graph (marked, supabase, full
 * UI bundle) that can't reasonably be loaded inside Jest's CJS sandbox without
 * extensive mocking. Instead, this test asserts the structural invariants that
 * matter at the source level.
 *
 * Two generations of invariants live here:
 *   - the bot fork's removal (task 2.5.2), without which Googlebot receives a
 *     stripped body and the page falls out of the index — see docs/aeo-audit.md;
 *   - the four-bundle SSR rewrite, which is a LATENCY invariant: the page used
 *     to make ~15 sequential database round trips and now makes two waves. The
 *     assertions below are what stop a future "just one more quick query" from
 *     quietly reintroducing the chain. See
 *     docs/architecture/nomination-page-ssr.md.
 */
import * as fs from "fs";
import * as path from "path";

// Test file lives at __tests__/pages/podcasts/[slug]/guests/[xHandle]/ —
// mirror the path under pages/ from the repo root. Jest's CWD is the repo
// root, so process.cwd() is the stable anchor.
const pagePath = path.resolve(
  process.cwd(),
  "pages/pages/podcasts/[slug]/guests/[xHandle]/index.tsx",
);
const source = fs.readFileSync(pagePath, "utf8");

// Comments are allowed to reference the removed symbols for historical context.
// Strip block and line comments before asserting "code does not contain X".
const codeOnly = source
  .replace(/\/\*[\s\S]*?\*\//g, "")
  .replace(/(^|[^:])\/\/[^\n]*/g, "$1");

/** Just the getServerSideProps body — assertions about SSR must not be
 *  satisfied by something in the 4,000-line component below it. */
const gsspBody = (() => {
  const start = codeOnly.indexOf("export const getServerSideProps");
  expect(start).toBeGreaterThan(-1);
  // Stop at the next top-level declaration — slicing to EOF would let the
  // 4,000-line component below satisfy assertions about SSR.
  const end = codeOnly.indexOf("function GuestErrorState", start);
  expect(end).toBeGreaterThan(start);
  return codeOnly.slice(start, end);
})();

describe("guest page SSR: bot fork removed (task 2.5.2)", () => {
  test("no isBotRequest discriminator remains in source", () => {
    expect(codeOnly).not.toMatch(/\bisBotRequest\b/);
  });

  test("no botRequest local or isBot import remains in source", () => {
    expect(codeOnly).not.toMatch(/\bbotRequest\b/);
    expect(codeOnly).not.toMatch(/from\s+["']@\/utils\/botDetection["']/);
  });

  test("GuestBotPage component is removed", () => {
    expect(codeOnly).not.toMatch(/function\s+GuestBotPage\b/);
    expect(codeOnly).not.toMatch(/<GuestBotPage\b/);
  });

  test("pickImageVariantForUA drives OG image selection", () => {
    expect(codeOnly).toMatch(/from\s+["']@\/lib\/seo\/imageForUserAgent["']/);
    expect(codeOnly).toMatch(
      /pickImageVariantForUA\(\s*req\.headers\[["']user-agent["']\]\s*,\s*templateParam/,
    );
  });

  test("default export renders GuestUserPage unconditionally", () => {
    // The default export should be a thin wrapper that does not branch on UA.
    expect(codeOnly).toMatch(/export default function GuestPage[\s\S]{0,400}<GuestUserPage\s*\{\.\.\.props\}\s*\/>/);
  });
});

describe("guest page SSR: response caching is deliberately off", () => {
  // The page previously served an anonymous edge-cached variant (s-maxage=30)
  // and therefore needed `Vary: User-Agent` to keep UA-specific og:images from
  // being served to the wrong visitor. Caching was switched off wholesale so
  // the rewrite's real uncached latency is measurable; `Vary` went with it,
  // because it only ever existed to make that shared cache safe. If caching
  // comes back, BOTH come back together — that pairing is the invariant.
  test("the response is not cached", () => {
    expect(gsspBody).toMatch(
      /setHeader\(\s*["']Cache-Control["']\s*,\s*["']private, no-store["']\s*\)/,
    );
  });

  test("no shared-cache directive is set without a Vary", () => {
    const hasSharedCache = /s-maxage/.test(gsspBody);
    const hasVary = /setHeader\(\s*["']Vary["']\s*,\s*["']User-Agent["']\s*\)/.test(gsspBody);
    expect(hasSharedCache).toBe(hasVary);
  });
});

describe("guest page SSR: five bundles, ONE wave (core included)", () => {
  // 2026-09-17: core moved INTO the wave. It used to be awaited alone first —
  // partly for the 404/hidden-page decision, partly because activity and the
  // pledge reads needed podcast.id/resolvedNominee.id from it. Both of those
  // reasons are gone: activity is slug-addressed now (get_podcast_activity_feed
  // accepts p_podcast_slug/p_nominee_slug), and the pledge reads go through
  // get_nomination_page_pledging, a slug-addressed front door that resolves its
  // own ids rather than being handed core's. The 404/hidden-page decision moved
  // to AFTER the wave instead — a 404 now costs the whole wave (~7 queries)
  // instead of one, a deliberate trade-off for collapsing 3 serial hops to 1.
  // See docs/architecture/nomination-page-ssr.md.
  const RPCS = [
    "get_nomination_page_core",
    "get_nomination_page_sections",
    "get_nomination_page_discovery",
    "get_nomination_page_viewer",
    "get_nomination_page_pledging",
  ];

  test.each(RPCS)("%s is called", (rpc) => {
    expect(gsspBody).toContain(`"${rpc}"`);
  });

  test("core is INSIDE the allSettled, not awaited alone", () => {
    const waveAt = gsspBody.indexOf("Promise.allSettled");
    const wave = gsspBody.slice(waveAt);
    const end = wave.indexOf("]);");
    const block = wave.slice(0, end);
    expect(block).toContain("get_nomination_page_core");
    // And nothing awaits it before the wave — the only "await" before
    // Promise.allSettled in this body is the wave itself.
    const beforeWave = gsspBody.slice(0, waveAt);
    expect(beforeWave).not.toMatch(/await\s+timed\(\s*["']core["']/);
  });

  test("all five bundles and the activity feed are in the SAME allSettled", () => {
    const wave = gsspBody.slice(gsspBody.indexOf("Promise.allSettled"));
    const end = wave.indexOf("]);");
    const block = wave.slice(0, end);
    // core/sections/discovery/viewer are inline supabase.rpc(...) calls inside
    // the array; pledging is built ABOVE the array as pledgingPromise (it has
    // to be, so beneficiaryPromise can chain off it) and referenced by name
    // here instead — still the same single wave, just constructed once and
    // reused rather than inlined twice.
    for (const rpc of RPCS.filter((r) => r !== "get_nomination_page_pledging")) {
      expect(block).toContain(`"${rpc}"`);
    }
    expect(block).toContain("pledgingPromise");
    expect(block).toContain("beneficiaryPromise");
    expect(block).toContain("assemblePodcastActivity");
  });

  test("exactly one allSettled — a second wave would be a reintroduced chain", () => {
    expect(gsspBody.match(/Promise\.allSettled/g) ?? []).toHaveLength(1);
  });

  test("activity is unconditional — no sections.activity_chiron gate blocking on core", () => {
    // It used to be `sections.activity_chiron ? assemblePodcastActivity(...) :
    // Promise.resolve([])`, which required core's result first. It now fires
    // every time, slug-addressed, matching how every other section on this
    // page already works: always fetched, the CLIENT re-checks page_config
    // before rendering (see showActivityChiron in the component below).
    expect(gsspBody).not.toMatch(/sections\.activity_chiron\s*\?/);
    expect(gsspBody).toMatch(/assemblePodcastActivity\(supabase,\s*\{\s*podcastSlug:\s*slug,\s*nomineeSlug/);
  });

  test("no direct table reads remain in getServerSideProps, beyond the legacy-handle lookup", () => {
    // Everything the page needs comes off the bundles. A `.from(` here
    // means a round trip that escaped them. The single exception is the
    // BLD-2524 handle-to-slug lookup, which only a hyphen-free (non-slug)
    // segment ever reaches, so a slug URL still pays nothing for it.
    expect(gsspBody.match(/\.from\(/g) ?? []).toHaveLength(1);
    expect(gsspBody).toMatch(/\.from\("profiles"\)\.select\("slug"\)\.eq\("x_handle"/);
  });
});

describe("guest page SSR: slug is the identity", () => {
  /**
   * The argument object of one `supabase.rpc("<name>", { ... })` call.
   *
   * PER-RPC RATHER THAN OVER THE WHOLE BODY, and that narrowing is the point rather
   * than a convenience. The invariant is that the BUNDLES resolve identity from
   * slugs — it was expressed as a whole-body regex only because they were once the
   * only RPCs in getServerSideProps. `get_nomination_pledge_leaderboard` is not one
   * of them, and still isn't: it is the pre-existing public board RPC, its signature
   * is (podcast_id, nominee_profile_id, x_handle, limit), and it cannot be addressed
   * by slug at all — get_nomination_page_pledging (below) is the slug-addressed front
   * door onto it, and IS asserted here, because it's the thing gSSP actually calls.
   * Asserting over the whole body would have forced either a pointless slug-taking
   * wrapper on the leaderboard function itself or the deletion of a real guard.
   *
   * Braces are MATCHED rather than regexed: `p_limits` and `p_section_defaults` are
   * nested objects, so the first `}` is inside one of them.
   */
  function rpcArgs(name: string): string {
    const at = gsspBody.indexOf(`"${name}"`);
    expect(at).toBeGreaterThan(-1);
    const open = gsspBody.indexOf("{", at);
    expect(open).toBeGreaterThan(at);
    let depth = 0;
    for (let i = open; i < gsspBody.length; i += 1) {
      if (gsspBody[i] === "{") depth += 1;
      else if (gsspBody[i] === "}") {
        depth -= 1;
        if (depth === 0) return gsspBody.slice(open, i + 1);
      }
    }
    throw new Error(`unbalanced rpc arguments for ${name}`);
  }

  test.each([
    "get_nomination_page_core",
    "get_nomination_page_sections",
    "get_nomination_page_discovery",
    "get_nomination_page_viewer",
    "get_nomination_page_pledging",
  ])("%s is addressed by slug, never by handle or nominee profile id", (rpc) => {
    const args = rpcArgs(rpc);
    expect(args).toMatch(/p_podcast_slug:/);
    expect(args).toMatch(/p_nominee_slug:/);
    expect(args).not.toMatch(/p_x_handle:/);
    expect(args).not.toMatch(/p_nominee_profile_id:/);
  });

  test("handle lookup + redirect run only for a hyphen-free (non-slug) segment", () => {
    // BLD-2524: legacy /guests/<x_handle> URLs 308 to the slug URL. Slugs carry
    // a hyphen and X handles cannot, so the guard keeps slug URLs off this path.
    const guardAt = gsspBody.indexOf("if (!nomineeSlug.includes(\"-\"))");
    expect(guardAt).toBeGreaterThan(-1);
    expect(gsspBody.indexOf("formatTwitterHandle")).toBeGreaterThan(guardAt);
    expect(gsspBody.match(/permanent:\s*true/g) ?? []).toHaveLength(1);
    expect(gsspBody.indexOf("permanent: true")).toBeGreaterThan(guardAt);
    expect(gsspBody).not.toMatch(/\bisValidTwitterHandle\b/);
  });
});

describe("guest page SSR: og:image resolution costs no database round trip", () => {
  // Four sequential service-role queries used to rediscover what the core
  // bundle already returns (share_templates + metadata.page_config):
  // readShareOverrides, resolveSeoDefaultVariant, a custom_share_templates slot
  // lookup and a carousel-position-1 lookup. They are gone, not parallelised.
  test("the removed override/variant query helpers are not imported", () => {
    expect(codeOnly).not.toMatch(/\breadShareOverrides\b/);
    expect(codeOnly).not.toMatch(/\bresolveSeoDefaultVariant\b/);
  });

  test("the resolver is pure — it takes no supabase client", () => {
    const fn = codeOnly.slice(
      codeOnly.indexOf("function resolveGuestOgImage"),
      codeOnly.indexOf("export const getServerSideProps"),
    );
    expect(fn.length).toBeGreaterThan(0);
    expect(fn).not.toMatch(/supabase|createBackend|await\s/);
  });

  test("an explicit ?t= overrides the page config rather than reading it", () => {
    const fn = codeOnly.slice(
      codeOnly.indexOf("function resolveGuestOgImage"),
      codeOnly.indexOf("export const getServerSideProps"),
    );
    // The configured-default branch is reachable only when no ?t= was supplied.
    expect(fn).toMatch(/else\s*\{[\s\S]*overridesFromPageConfig/);
    const templateBranch = fn.slice(
      fn.indexOf("} else if (templateParam) {"),
      fn.indexOf("} else {"),
    );
    expect(templateBranch.length).toBeGreaterThan(0);
    expect(templateBranch).not.toContain("overridesFromPageConfig");
  });
});

describe("guest page SSR: Shape the Discussion consumes SSR-fetched topics", () => {
  // Regression guard for the bug: the "Shape the Discussion" section is
  // exempted from LAZY_MOUNT_SECTIONS specifically to stay server-rendered
  // for SEO, but its two page-level useTopics() calls never passed the
  // gSSP-seeded topics/questions through, so SSR/no-JS rendered a loading
  // spinner instead of real content.
  test("the statements useTopics() call passes initialTopics", () => {
    expect(codeOnly).toMatch(
      /type:\s*"statement"[\s\S]{0,200}initialTopics(?!:\s*\[\])/,
    );
  });

  test("the questions useTopics() call passes initialTopics: initialQuestions", () => {
    expect(codeOnly).toMatch(
      /type:\s*"question"[\s\S]{0,200}initialTopics:\s*initialQuestions/,
    );
  });
});

describe("guest page SSR: bot-only pledge summary in the SEO description", () => {
  // Pledge totals are surfaced to bots only (folded into the meta/og/twitter
  // description via pageDescription), never in the visible page body — the
  // interactive Pledges UI stays entirely client-side, gated behind
  // usePledgingUiEnabled. The stats themselves now arrive on the core bundle:
  // get_nomination_page_core is SECURITY DEFINER and calls
  // get_public_podcast_pledge_stats internally, which is what lets the page
  // drop its own service-role client for this read.
  test("gated on the podcast's pledging being enabled", () => {
    expect(gsspBody).toMatch(/core\.pledge_enabled/);
  });

  test("the totals come off the core bundle, not a page-level query", () => {
    expect(gsspBody).toMatch(/core\.pledge_stats/);
    expect(gsspBody).not.toMatch(/get_public_podcast_pledge_stats/);
  });

  test("absent stats degrade to no sentence, never an error", () => {
    // pledge_enabled false, or a null pledge_stats, must yield "" rather than
    // throwing — the sentence is decoration on an SEO string.
    expect(gsspBody).toMatch(
      /const pledgeSeoSentence = core\.pledge_enabled[\s\S]{0,160}:\s*""/,
    );
  });

  test("the sentence is folded into pageDescription (the single description feeding meta/og/twitter)", () => {
    expect(codeOnly).toMatch(
      /const pageDescription = `[^`]*\$\{pledgeSeoSentence\}/,
    );
  });
});
