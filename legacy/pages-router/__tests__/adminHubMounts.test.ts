// __tests__/pages/adminHubMounts.test.ts
//
// A SOURCE test, deliberately (the g144 shape). The three live pages are 1.5k-5k
// lines each and their admin control renders inside a prop expression that only
// resolves for a signed-in @dlogos.xyz session, so a render test here would cost
// a whole page's worth of mocks to assert one structural fact: the hub button is
// mounted in the SAME admin-gated block as the pencil, and nowhere else. Gated
// separately, the two could drift and the hub would ship to logged-out visitors.
//
// It also holds the retirement: nothing references the custom-templates dialog.
import fs from "fs";
import path from "path";

const ROOT = path.join(__dirname, "..", "..");
const PAGES = [
  "pages/pages/podcasts/[slug]/guests/[xHandle]/index.tsx",
  "components/podcast/v3/V3PodcastPage.tsx",
  "components/profile/KOLProfileView.tsx",
];

const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8");

/** The `adminEdit={...}` prop expression, brace-matched. */
function adminEditBlock(src: string): string {
  const start = src.indexOf("adminEdit={");
  expect(start).toBeGreaterThan(-1);
  let depth = 0;
  for (let i = start + "adminEdit=".length; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}") {
      depth--;
      if (depth === 0) return src.slice(start, i + 1);
    }
  }
  throw new Error("unterminated adminEdit prop");
}

describe("the Admin Hub is mounted on the three live pages", () => {
  it.each(PAGES)("%s mounts the hub beside the pencil, inside the admin gate", (rel) => {
    const src = read(rel);
    expect(src.split("adminEdit={").length - 1).toBe(1);
    const block = adminEditBlock(src);
    expect(block).toContain("<AdminEditButton"); // the pencil stays
    expect(block).toContain("<AdminHubMount");
    expect(src).toContain("AdminHubMount");
    expect(src.split("<AdminHubMount").length - 1).toBe(1);
  });

  // The block being SHARED is only half of it: what it is gated ON is the other
  // half, and it is the half that decides whether the hub ships to logged-out
  // visitors. The gate is the ternary's condition, so it must sit BEFORE the
  // mount inside the block — a mount above it would render unconditionally.
  it.each(PAGES)("%s gates that block on the admin check", (rel) => {
    const block = adminEditBlock(read(rel));
    const gate = /isDLogosEmail\(|\bisAdmin\b/.exec(block);
    expect(`${rel}: ${gate?.[0] ?? "NO ADMIN GATE"}`).toMatch(/isDLogosEmail\(|isAdmin/);
    expect(gate!.index).toBeLessThan(block.indexOf("<AdminHubMount"));
    expect(gate!.index).toBeLessThan(block.indexOf("<AdminEditButton"));
  });

  // V3PodcastPage gates on a local `isAdmin`, so the assertion above is only
  // worth anything if that name is the admin check itself: useIsAdmin (the
  // @dlogos.xyz check, off while the admin views the page as a fan).
  it("V3PodcastPage's isAdmin is the admin check, not some other flag", () => {
    const src = read("components/podcast/v3/V3PodcastPage.tsx");
    expect(src).toMatch(/const \{ isAdmin: adminControls \} = useIsAdmin\(\);\s*const isAdmin\s*=[^;]*adminControls/);
  });

  it.each(PAGES)("%s hands the hub the page's own tool host", (rel) => {
    expect(adminEditBlock(read(rel))).toContain("onToolHostReady");
  });

  // Matches the retired admin dialog/trigger (CustomShareTemplatesAdmin*), not the
  // public carousel's SSR seed (CustomShareTemplateRow / ssrInitialCustomShareTemplates).
  it.each(PAGES)("%s no longer mounts the custom share templates dialog", (rel) => {
    expect(read(rel)).not.toContain("CustomShareTemplatesAdmin");
  });

  it("the custom-templates admin dialog and its trigger are deleted", () => {
    for (const f of [
      "components/nomination/CustomShareTemplatesAdminDialog.tsx",
      "components/nomination/CustomShareTemplatesAdminButton.tsx",
    ]) {
      expect(fs.existsSync(path.join(ROOT, f))).toBe(false);
    }
  });

  // The PUBLIC hero carousel reads the same rows through this hook. It is not
  // admin code and must survive the dialog's deletion.
  it("keeps the public read hook the guest page's carousel uses", () => {
    expect(fs.existsSync(path.join(ROOT, "hooks/useNominationCustomShareTemplates.ts"))).toBe(true);
    expect(read("components/nomination/HeroSection.tsx")).toContain("useNominationCustomShareTemplates");
  });
});
