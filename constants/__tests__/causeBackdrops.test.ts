import fs from "fs";
import path from "path";
import { CAUSE_BACKDROP_PRESETS } from "@/constants/causeBackdrops";

describe("CAUSE_BACKDROP_PRESETS", () => {
  it("offers fifteen presets with unique slugs and labels", () => {
    expect(CAUSE_BACKDROP_PRESETS).toHaveLength(15);
    expect(new Set(CAUSE_BACKDROP_PRESETS.map((p) => p.slug)).size).toBe(15);
    expect(new Set(CAUSE_BACKDROP_PRESETS.map((p) => p.label)).size).toBe(15);
  });

  // A preset whose file is missing renders an empty swatch and stages a 404 as the backdrop.
  it("has every preset's image in public/", () => {
    for (const preset of CAUSE_BACKDROP_PRESETS) {
      expect(preset.src).toBe(`/images/cause-backdrops/${preset.slug}.webp`);
      expect(fs.existsSync(path.join(process.cwd(), "public", preset.src))).toBe(true);
    }
  });
});
