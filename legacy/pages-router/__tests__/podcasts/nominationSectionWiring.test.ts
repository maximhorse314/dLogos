import { readFileSync } from "fs";
import { join } from "path";
import { NominationSectionIdSchema } from "@/schemas/admin-ops";
import { NOMINATION_SECTION_MANIFEST } from "@/lib/nomination/sections";

/**
 * THE GAP THE SECTION CHECKLIST NEVER CLOSED.
 *
 * Registering a nomination-page section touches ten places. Two of them fail loudly (the
 * zod enum, and the manifest test that compares the two), and five fail SILENTLY:
 *
 *   - the render switch has NO `default:` branch, so a registered id with no case yields
 *     `body === null` and the section returns null. No error, no warning, nothing on screen.
 *   - `NAV_SECTION_MAP` is simultaneously the nav pill, the `?f=` value and the `sectionRefs`
 *     key, and the page validates `?f=` against its navIds -- so without an entry the deep
 *     link is inert and the pill does not exist.
 *   - `LAZY_MOUNT_SECTIONS` decides whether a below-the-fold section is built on scroll.
 *
 * A section could pass every existing gate and ship with no pill and a dead `?f=` link. That
 * is the g144 shape exactly: a control present in the code and nowhere on the screen, which
 * is why this reads the page's SOURCE rather than rendering it. Rendering cannot see the
 * difference between "no case" and "this section had nothing to show".
 *
 * The file lives under `__tests__/pages/` and NOT beside the page: production
 * `pageExtensions` includes "ts", so a test under a non-api `pages/` subtree is imported as a
 * ROUTE and `next build` dies on `describe is not defined` (g148, which has broken develop's
 * build once already).
 */

const PAGE = join(
  process.cwd(),
  "pages/pages/podcasts/[slug]/guests/[xHandle]/index.tsx"
);
const source = readFileSync(PAGE, "utf8");

function blockBetween(startNeedle: string, endNeedle: string): string[] {
  const start = source.indexOf(startNeedle);
  expect(start).toBeGreaterThan(-1);
  const end = source.indexOf(endNeedle, start);
  expect(end).toBeGreaterThan(start);
  // Commented-out lines are excluded so the deliberately-disabled `saying` pill does not
  // read as registered.
  return source
    .slice(start, end)
    .split("\n")
    .filter((line) => !line.trim().startsWith("//"));
}

/**
 * The KEYS of NAV_SECTION_MAP, which are section ids.
 *
 * Anchored on `<id>: {` rather than on any bare identifier, because each entry also carries
 * a `navId` whose VALUE is a different vocabulary ("media" for voices, "videos" for
 * featured_videos). A looser regex collected those as ids and made this suite fail on
 * correct code, which is the same "my probe was wrong, not the page" trap the whole test
 * exists to avoid.
 */
function navSectionIds(): string[] {
  return blockBetween("const NAV_SECTION_MAP", "};").flatMap((line) =>
    Array.from(line.matchAll(/^\s*([a-z_]+):\s*\{/g)).map((m) => m[1])
  );
}

/** The quoted members of the LAZY_MOUNT_SECTIONS set. */
function lazyMountIds(): string[] {
  return blockBetween("const LAZY_MOUNT_SECTIONS", "]);").flatMap((line) =>
    Array.from(line.matchAll(/^\s*"([a-z_]+)"/g)).map((m) => m[1])
  );
}

/**
 * The case labels of the SECTION render switch specifically.
 *
 * Scoped to that switch rather than the whole file: a page this size has other switches (step
 * groups, share contexts), and a file-wide scan would let an unrelated `case "pledges":`
 * elsewhere satisfy an assertion about the section renderer. Anchored on `switch (section.id)`
 * and stopped at the closing of its block.
 */
function switchCaseIds(): string[] {
  const start = source.indexOf("switch (section.id)");
  expect(start).toBeGreaterThan(-1);
  // The switch ends where the page checks whether the case produced anything.
  const end = source.indexOf("if (!body) return null;", start);
  expect(end).toBeGreaterThan(start);
  return Array.from(source.slice(start, end).matchAll(/^\s*case "([a-z_]+)":/gm)).map((m) => m[1]);
}

const ENUM_IDS = NominationSectionIdSchema.options as readonly string[];

describe("nomination section wiring", () => {
  it("parses all three blocks out of the page (guards the parser itself)", () => {
    // Without this, an anchor that stopped matching would make every assertion below
    // vacuously true -- the failure mode these tests exist to prevent.
    expect(navSectionIds().length).toBeGreaterThan(5);
    expect(lazyMountIds().length).toBeGreaterThan(5);
    expect(switchCaseIds().length).toBeGreaterThan(5);
    expect(navSectionIds()).toContain("context");
    expect(switchCaseIds()).toContain("context");
  });

  it("every NAV_SECTION_MAP key is a real section id", () => {
    // A typo'd key is a pill that can never match a section, and a `?f=` value that
    // validates and then scrolls nowhere.
    for (const id of navSectionIds()) {
      expect(ENUM_IDS).toContain(id);
    }
  });

  it("every LAZY_MOUNT_SECTIONS entry is a real section id", () => {
    for (const id of lazyMountIds()) {
      expect(ENUM_IDS).toContain(id);
    }
  });

  it("every section with a nav pill has a render case", () => {
    // The switch has no `default:`, so a pill pointing at a caseless section scrolls to a
    // node that renders nothing.
    const cases = switchCaseIds();
    for (const id of navSectionIds()) {
      expect(cases).toContain(id);
    }
  });

  it("every render case is a real section id", () => {
    for (const id of switchCaseIds()) {
      expect(ENUM_IDS).toContain(id);
    }
  });

  it("navIds are unique, because they double as the sectionRefs key", () => {
    const start = source.indexOf("const NAV_SECTION_MAP");
    const block = source.slice(start, source.indexOf("};", start));
    const navIds = Array.from(block.matchAll(/navId:\s*"([a-z_]+)"/g)).map((m) => m[1]);
    expect(navIds.length).toBeGreaterThan(5);
    expect(new Set(navIds).size).toBe(navIds.length);
  });

  /**
   * P5's own section, asserted by name. The generic rules above would pass if `pledges` were
   * simply absent from all three blocks, which is precisely how a section ships invisible.
   */
  describe("the pledges section (P5)", () => {
    it("is in the manifest, the enum, the nav map, the switch and the lazy-mount set", () => {
      expect(NOMINATION_SECTION_MANIFEST.map((e) => e.id)).toContain("pledges");
      expect(ENUM_IDS).toContain("pledges");
      expect(navSectionIds()).toContain("pledges");
      expect(switchCaseIds()).toContain("pledges");
      // Below the fold, so it is built on scroll like its neighbours.
      expect(lazyMountIds()).toContain("pledges");
    });

    /**
     * The pill's own gate. Without it the pill renders on every nomination page while the
     * section beside it returns null, which is a control that scrolls to nothing -- the same
     * g144 shape the rest of this suite guards, one level down.
     */
    it("the nav pill is gated on the show taking pledges", () => {
      const memoStart = source.indexOf("const navigationSections");
      expect(memoStart).toBeGreaterThan(-1);
      const memoEnd = source.indexOf("navigationSectionsRef", memoStart);
      const memo = source.slice(memoStart, memoEnd);
      expect(memo).toMatch(/s\.id === "pledges"/);
      expect(memo).toMatch(/pledgeEnabledForPage/);
    });

    it("carries no manageSectionId, because it generates nothing to review", () => {
      // It renders DB aggregates. A manageSectionId would put it in the AI-seeding registry
      // and send the next reader looking for a prompt key and a tracker row that do not
      // exist.
      const entry = NOMINATION_SECTION_MANIFEST.find((e) => e.id === "pledges");
      expect(entry).toBeDefined();
      expect(entry!.manageSectionId).toBeUndefined();
    });
  });
});
