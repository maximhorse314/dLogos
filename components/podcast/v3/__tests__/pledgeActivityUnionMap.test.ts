import * as fs from "fs";
import * as path from "path";

const REPO = path.resolve(__dirname, "..", "..", "..", "..");
const read = (rel: string) => fs.readFileSync(path.join(REPO, rel), "utf8");

/**
 * THE UNION MAP, NAMED AND PINNED (P6a U5; P6-R1 + P6-R14).
 *
 * Thirteen types in this repo carry an activity-kind union. P6a produces pledge
 * rows into three of them and deliberately EXCLUDES the rest. P6-R14 requires the
 * excluded set to be named with reasons rather than discovered, so this suite is
 * that list in executable form — a reviewer can check the claim instead of taking
 * it, and a later change that quietly starts feeding an excluded renderer fails
 * here.
 *
 * ## BUILT (pledge rows reach these)
 *
 * 1. The public global feed: the activity dialog's action (`dialogActions.ts`) and the landing's
 *    band merge `services/pledges` `listPublicPledgeActivity` (the one publishable-pledge read)
 *    into `services/discovery`'s feed, which reads no pledge itself.
 * 2. `hooks/useGlobalActivity.ts` — the client type for that feed. Already had
 *    `"pledge"` (the boost injection); gains `pledge_amount_cents`.
 * 3. `components/podcast/v3/types.ts` `V3Activity` + `V3ActivityFeed` — the
 *    renderer both guest-page feeds use. Already discriminates on `boosted`;
 *    gains `pledgeAmountCents`. Pinned in `activityDiscriminator.test.tsx`.
 * 4. `prototypes/delphi-landing/components/signalData.ts` — the signed-out
 *    homepage's band. Its loader is already service-role. Pinned in
 *    `signalPledge.test.ts`.
 *
 * ## EXCLUDED, with reasons
 *
 * - `services/discovery`'s activity core (activity.ts, feeds.ts) and `hooks/usePodcastActivity.ts`:
 *   the feed reads no pledge; the money rows stay the frozen read's. The guest page injects client-side instead,
 *   following its own boost precedent. Consequence: a pledge row is not in that
 *   page's server-rendered HTML, exactly as a boost row is not today.
 * - `components/podcast/v2/PodcastActivityFeedV2.tsx` and
 *   `components/dwarkesh/DwarkeshActivity.tsx`: both key their config on a
 *   6-member union with NO `pledge` member and NO `boosted` handling at all, and
 *   both are fed by `usePodcastActivity` — which the line above excludes. So their
 *   audit is a test that no pledge row can reach them, not a config entry. If the
 *   exclusion is ever lifted, both need a `pledge` config AND a `boosted` branch,
 *   or they would render a boost as a pledge.
 * - `components/ui/organisms/carousels/ActivityCarousel.types.ts`: the legacy
 *   petition page and campaign carousel.
 * - `interfaces/campaign.ts` `CampaignActivityType` and `interfaces/petition.ts`'s
 *   `activity_type`: legacy campaigns and petitions; both die with D14.
 * - `interfaces/media.ts`: had ZERO importers repo-wide. DELETED under P6-R14
 *   rather than excluded, which is what the assertion at the bottom pins.
 * - Elasticsearch-backed surfaces: the parent spec's own exclusion, restated so
 *   nobody files it as a gap.
 */

describe("the pledge activity union map", () => {
  it("the two v2/dwarkesh renderers still have no pledge config, which is why the exclusion is a test", () => {
    // If either grows a `pledge:` entry, the exclusion below stops being the
    // honest description of what happens and this test should be reconsidered
    // rather than deleted.
    const v2 = read("components/podcast/v2/PodcastActivityFeedV2.tsx");
    const dw = read("components/dwarkesh/DwarkeshActivity.tsx");
    expect(v2).not.toMatch(/\bpledge\s*:/);
    expect(dw).not.toMatch(/\bpledge\s*:/);
  });

  it("neither v2/dwarkesh renderer handles `boosted`, so a money row there would be mislabelled", () => {
    const v2 = read("components/podcast/v2/PodcastActivityFeedV2.tsx");
    const dw = read("components/dwarkesh/DwarkeshActivity.tsx");
    expect(v2).not.toContain("boosted");
    expect(dw).not.toContain("boosted");
  });

  it("the activity core carries no pledge source: money rows stay the frozen read's", () => {
    const hook = read("hooks/usePodcastActivity.ts");
    // The words that would appear the moment somebody wired a pledge read in.
    for (const file of ["services/discovery/activity.ts", "services/discovery/feeds.ts"]) {
      expect(read(file)).not.toContain("podcast_pledges");
      expect(read(file)).not.toContain("get_public_pledge_activity");
    }
    expect(hook).not.toContain("get_public_pledge_activity");
  });

  it("the legacy petition/campaign unions are untouched", () => {
    const carousel = read("components/ui/organisms/carousels/ActivityCarousel.types.ts");
    const campaign = read("interfaces/campaign.ts");
    // They may mention pledge (they always did); what they must not do is grow a
    // reference to P6a's producer.
    expect(carousel).not.toContain("get_public_pledge_activity");
    expect(campaign).not.toContain("get_public_pledge_activity");
  });

  it("interfaces/media.ts is gone, per P6-R14's zero-importer verification", () => {
    expect(fs.existsSync(path.join(REPO, "interfaces/media.ts"))).toBe(false);
  });

  it("every built producer reads the ONE predicate-bearing function", () => {
    // One publishable-pledge read; the feeds that show pledges call it. A second query with its
    // own status list is the thing pledge_on_leaderboard's comment forbids.
    expect(read("services/pledges/public.ts")).toContain("export async function listPublicPledgeActivity");
    expect(read("app/(app)/(home)/_lib/loaders.ts")).toContain("listPublicPledgeActivity");
    expect(read("app/_shared/islands/dialogs/dialogActions.ts")).toContain("listPublicPledgeActivity");
  });

  // Comments are stripped first, and deliberately: these files DISCUSS the
  // predicate at length, and a check that trips over its own docblock teaches
  // people to delete the check.
  const stripComments = (src: string) =>
    src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

  it("no producer reads podcast_pledges directly, so the predicate has one definition", () => {
    // The check is on the TABLE, not on a status column: two of these files
    // legitimately filter a `status` (a blog post's), so a generic column regex
    // cannot tell a pledge filter from an unrelated one -- and a check that
    // cannot tell teaches people to delete it. Reading podcast_pledges from app
    // code is the only way to reach a second definition of "publishable", since
    // the predicate takes scalars and PostgREST cannot call it.
    for (const file of [
      "legacy/to-port/api/v2/activity.ts",
      "app/(app)/(home)/_lib/loaders.ts",
      "app/_shared/islands/dialogs/dialogActions.ts",
      "lib/load-delphi-landing.ts",
    ]) {
      const code = stripComments(read(file));
      expect(code).not.toContain("podcast_pledges");
      expect(code).not.toMatch(/["'`]conditional_status["'`]/);
    }
  });
});
