import { readFileSync } from "fs";
import { join } from "path";

/**
 * The pages decide "missing taxonomy" from the row they already read. A read that stops
 * selecting categories/tags makes every visit look missing and re-seed, so pin the reads
 * (all Drizzle since the pre-pooler fallbacks were removed).
 */
const root = join(__dirname, "../../../..");
const read = (path: string) => readFileSync(join(root, path), "utf8");

describe("the SSR reads seedMissingTaxonomy decides from", () => {
  it("the podcast page selects categories and tags", () => {
    // The gate's builder selects them as json fields (`podcastGateColumn`).
    const gate = read("services/podcasts/gate.ts");
    expect(gate).toMatch(/\bcategories: podcasts\.categories\b/);
    expect(gate).toMatch(/\btags: podcasts\.tags\b/);
  });

  it("the profile page selects categories and tags", () => {
    const gate = read("services/profiles/gate.ts");
    expect(gate).toMatch(/\bcategories: profiles\.categories\b/);
    expect(gate).toMatch(/\btags: profiles\.tags\b/);
  });

  it("the nomination core returns the metadata row's tags", () => {
    const core = read("services/nominations/core.ts");
    expect(core).toMatch(/\bmetaTags: meta\.tags\b/);
  });
});
