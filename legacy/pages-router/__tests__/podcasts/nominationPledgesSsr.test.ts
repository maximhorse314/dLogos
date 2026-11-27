import { readFileSync } from "fs";
import { join } from "path";

/**
 * THE PLEDGES SECTION IS IN THE SSR HTML, OR IT IS NOT THERE AT ALL.
 *
 * It shipped as an empty 174-byte div:
 *
 *   <section id="pledges" data-section-ref-key="pledges">
 *     <div style="content-visibility:auto;contain-intrinsic-size:auto 320px"></div>
 *   </section>
 *
 * Four separate gates had to all be open, and each one fails SILENTLY — the page renders,
 * nothing errors, and the section simply arrives a beat late with the right content, which
 * is invisible to anyone testing in a browser and total to a crawler:
 *
 *   1. `usePledgingUiEnabled` answered false on the server, so the section returned null;
 *   2. the pledge STATS were never seeded, so it would have rendered $0;
 *   3. the BOARD was never seeded, so the fan stack would have been empty;
 *   4. the BENEFICIARY was never seeded, so nothing named who the money was for.
 *
 * Source-level, like the other SSR invariants here, because the page's import graph does
 * not load in Jest's sandbox. The behaviour that CAN be executed is tested where it lives:
 * `lib/pledging/__tests__/pledgingUiSsrSeed.test.tsx` renders the gate to static markup and
 * `useNominationBeneficiary.seed.test.tsx` spends the seed.
 *
 * Under `__tests__/pages/` and not beside the page: production `pageExtensions` includes
 * "ts", so a test in a non-api `pages/` subtree is imported as a ROUTE and `next build`
 * dies on `describe is not defined`.
 */

const read = (rel: string) => readFileSync(join(process.cwd(), rel), "utf8");

const PAGE = read("pages/pages/podcasts/[slug]/guests/[xHandle]/index.tsx");
const APP = read("pages/_app.tsx");

/**
 * Just getServerSideProps, COMMENTS STRIPPED.
 *
 * The slice keeps the 4,000-line component below from satisfying an assertion about
 * SSR. Dropping comments keeps a docstring from doing the same — the comments here
 * discuss the very identifiers these tests look for, so a prose mention of
 * `Promise.allSettled` would read as a second wave.
 */
const gssp = (() => {
  const start = PAGE.indexOf("export const getServerSideProps");
  expect(start).toBeGreaterThan(-1);
  const end = PAGE.indexOf("function GuestErrorState", start);
  expect(end).toBeGreaterThan(start);
  return PAGE.slice(start, end)
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/[^\n]*/g, "$1");
})();

describe("gate 1: the server can answer 'is pledging on here'", () => {
  it("passes the request's own hostname through to the client", () => {
    expect(gssp).toContain("hostnameFromHostHeader(req.headers.host)");
    expect(gssp).toMatch(/ssrHostname,/);
  });

  it("feeds it to every surface at once, from _app", () => {
    // Per-component props would not reach this: the nomination page alone reads the gate
    // from the section, the nav pill, the rail card and the backing rows, which never
    // meet in the tree.
    expect(APP).toContain("PledgingUiHostProvider");
    expect(APP).toMatch(/hostname=\{pageProps\.ssrHostname \?\? null\}/);
  });

  /**
   * THE PRECONDITION, and the reason this test is not paranoia.
   *
   * One deployment answers to several hostnames — a *.vercel.app alias and a custom
   * domain — and they resolve the pledging gate DIFFERENTLY. Seeding the hostname into
   * markup that a shared cache may hand to a different host would serve one host the
   * other's answer. Turning edge caching back on here without removing the seed is a
   * cross-host content bug that would never reproduce locally.
   */
  it("is only safe because this page is not cached across hostnames", () => {
    expect(gssp).toMatch(/Cache-Control["']\s*,\s*["']private, no-store/);
    expect(gssp).not.toMatch(/s-maxage/);
  });
});

describe("gates 2 and 3: the figures and the backers are seeded, not fetched", () => {
  it("seeds the stats from the core bundle, which already computes them", () => {
    // The core RPC builds `pledge_stats` for the bot-only SEO sentence regardless, so
    // this costs no round trip at all.
    expect(gssp).toContain("nominationPledgeKeys.stats(podcast.id, resolvedNominee.id)");
    expect(gssp).toContain("core.pledge_stats");
  });

  it("coerces the stats the way the API route does", () => {
    // bigints. A string total reaches formatCents and prints nonsense, and the seed has
    // to be interchangeable with what the client fetch would have produced.
    for (const field of [
      "total_amount_cents",
      "pledge_count",
      "unique_backers",
      "private_backer_count",
    ]) {
      expect(gssp).toContain(`${field}: Number(pledgeStatsRow.${field}`);
    }
  });

  it("seeds the board on the SAME limit the section mounts with", () => {
    // The limit is part of the query key. A different number here is not a smaller board,
    // it is a seed on a key nothing reads plus the fetch it was meant to prevent.
    expect(gssp).toContain(
      "nominationPledgeKeys.leaderboard(podcast.id, resolvedNominee.id, FULL_BOARD_LIMIT)"
    );
    expect(gssp).toMatch(/p_limit: FULL_BOARD_LIMIT/);
  });

  it("reads the board through the shared mapper, not a second copy of it", () => {
    // `named_backer_count` has to come from the RPC's pre-LIMIT window count. Counting
    // returned rows instead is a disclosure bug that already shipped once: it reported
    // people who chose to BE NAMED as having chosen privacy.
    expect(gssp).toContain("toPledgeLeaderboard(");
    const route = read("app/api/v2/podcasts/[id]/pledge-leaderboard/handler.ts");
    expect(route).toContain("toPledgeLeaderboard(");
  });

  it("asks for nothing when the show takes no pledges", () => {
    // 2026-09-17: the caller-side `pledgeEnabledForShow &&` gate that used to guard
    // FIRING these RPCs is gone -- single-wave gSSP can't gate on core's result before
    // the wave fires, since core is now IN the wave. get_nomination_page_pledging
    // self-gates instead (same pattern sections/discovery already use): it reads
    // podcasts.page_config->>'pledge_enabled' itself and returns an empty board rather
    // than delegating to the leaderboard RPC when pledging is off. pledgeEnabledForShow
    // still exists, but now only gates the STATS seed below (core already has that figure).
    expect(gssp).toContain("const pledgeEnabledForShow = Boolean(core.pledge_enabled)");
    const pledgingMigration = read(
      "supabase/migrations/20260917110000_get_nomination_page_pledging.sql",
    );
    expect(pledgingMigration).toMatch(/pledge_enabled['"]?\s*\)::boolean/);
    expect(pledgingMigration).toContain("'board', '[]'::jsonb");
  });

  it("keeps the pledge reads in the same single wave, chained off a cheap resolver", () => {
    // Still exactly one wave -- and now genuinely simultaneous rather than a chain.
    // core moved INTO the wave (see getServerSideProps.test.ts), so pledging/beneficiary
    // can't wait on core's result for podcast.id/resolvedNominee.id. Both are built above
    // the wave as pledgingPromise/beneficiaryPromise (each with its OWN independent slug
    // resolution -- see gate 4 below for why beneficiary no longer chains off pledging's
    // result either) and referenced, not re-declared, inside the array.
    expect(gssp.match(/Promise\.allSettled/g) ?? []).toHaveLength(1);
    const wave = gssp.slice(gssp.indexOf("Promise.allSettled"));
    const block = wave.slice(0, wave.indexOf("]);"));
    expect(block).toContain("pledgingPromise");
    expect(block).toContain("beneficiaryPromise");
    // The leaderboard function itself is delegated to from SQL now (the new
    // migration), not called directly from gSSP -- asserted on the migration file,
    // not the page.
    const pledgingMigration = read(
      "supabase/migrations/20260917110000_get_nomination_page_pledging.sql",
    );
    expect(pledgingMigration).toContain("get_nomination_pledge_leaderboard(");
    expect(gssp).toContain("resolveBeneficiaryBySlug(");
  });
});

describe("gate 4: the page says who the money is for", () => {
  it("resolves the beneficiary in-process, not over an HTTP hop to our own API", () => {
    // The plain anon `supabase` client, not a service-role one: as of
    // get_nomination_page_beneficiary (20260917120000), the resolution itself is a
    // SECURITY DEFINER RPC, so it reaches nomination_beneficiaries / verified_organizations
    // / app_configs (all REVOKE ALL FROM anon, authenticated) regardless of the caller's
    // own role -- gSSP no longer needs a service-role client for this at all.
    expect(gssp).toMatch(/resolveBeneficiaryBySlug\(\s*supabase,\s*slug,\s*nomineeSlug,?\s*\)/);
    expect(gssp).toContain("toPublicBeneficiary");
    expect(gssp).not.toMatch(/fetch\([^)]*beneficiary/);
    // The service-role client this used to require is gone entirely, not just unused
    // at this one call site -- it was declared solely for this and pledging's earlier
    // (now also anon-client) call.
    expect(gssp).not.toContain("supabaseServiceRole");
    expect(gssp).not.toContain("createBackendServiceRoleClient");
  });

  it("delegates the whole resolution chain to one RPC round trip, not a TS composition of several", () => {
    // Unlike get_nomination_page_pledging (which DELEGATES to the existing, untouched
    // get_nomination_pledge_leaderboard), no SQL equivalent of resolveBeneficiary's
    // multi-tier chain existed to delegate to -- this migration reimplements it
    // directly, which is why it's asserted on the migration file rather than just a
    // "delegates to X" check like pledging's.
    const beneficiaryMigration = read(
      "supabase/migrations/20260917120000_get_nomination_page_beneficiary.sql",
    );
    expect(beneficiaryMigration).toContain("SECURITY DEFINER");
    expect(beneficiaryMigration).toContain("nomination_beneficiaries");
    expect(beneficiaryMigration).toContain("verified_organizations");
    expect(beneficiaryMigration).toContain("is_501c3_verified");
    expect(beneficiaryMigration).toContain("pledge_default_organization_id");
  });

  /**
   * THE PARALLELISM FIX. resolveBeneficiary used to be called with ids resolved from
   * get_nomination_page_pledging's OWN result (pledgingPromise.then(...)) — which meant
   * beneficiary's network round trip couldn't start until pledging's had fully
   * completed, even though pledging's own DB work is trivial. The network hop itself was
   * the cost, paid twice in series for no reason. resolveBeneficiaryBySlug (lib/pledging/
   * beneficiary.ts) resolves its OWN ids and its OWN pledge_enabled gate instead, so
   * beneficiaryPromise fires at the same instant as pledgingPromise rather than after it.
   */
  it("does not chain off pledging's result — fires independently", () => {
    expect(gssp).not.toMatch(/pledgingPromise\.then\(/);
    expect(gssp).not.toMatch(/resolveBeneficiary\(\s*supabase\w*,\s*pledging\./);
  });

  it("treats a refusal as absence, not as a failed page", () => {
    // resolveBeneficiaryBySlug THROWS `pledge_no_beneficiary` for a disabled podcast or
    // an unassigned nomination, which is a configuration fact rather than an error.
    // Either way the seed is absent and the card asks for itself, which is what it did
    // before. A GENUINE error (any code other than pledge_no_beneficiary) is logged
    // rather than silently dropped -- see the gSSP error-logging pass -- but the
    // resolved value is still null either way, so the page never fails on this.
    expect(gssp).toMatch(/resolveBeneficiaryBySlug\([\s\S]{0,200}?\)\s*\.then\(/);
    expect(gssp).toMatch(/toPublicBeneficiaryList,\s*\([^)]*\)\s*=>\s*\{[\s\S]{0,400}?return null;\s*\}/);
  });

  it("hands it to the section", () => {
    expect(PAGE).toMatch(/initialBeneficiary=\{ssrBeneficiary\}/);
    const section = read("components/nomination/NominationPledgesSection.tsx");
    expect(section).toMatch(/initialBeneficiary,/);
  });
});

describe("gate 5: the figure in the markup is the real one", () => {
  it("seeds the count-up with the total, not with zero", () => {
    /*
     * The last gate, and the one that survives all four above.
     *
     * `useCountUpCents` held `useState(reduced ? targetCents : 0)`. On the client that zero
     * was never seen — `start` is false at mount, so the effect set the real figure on its
     * first run — which is exactly why it went unnoticed. On the server no effect runs, so
     * a fully seeded section would still have rendered "$0 pledged" into the HTML, and $0
     * is what a crawler would have kept.
     */
    const section = read("components/nomination/NominationPledgesSection.tsx");
    expect(section).toContain("const [value, setValue] = useState(targetCents);");
    expect(section).not.toContain("useState(reduced ? targetCents : 0)");
  });
});
