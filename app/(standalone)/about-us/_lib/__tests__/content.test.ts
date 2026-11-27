import fs from "fs";
import path from "path";
import sharp from "sharp";
import { FIELD_NODE_KEYS } from "../../../links/_components/field/nodeColors";
import { ASKS, CASES, GAP, HERO, HOW, LINEAGE, MARKET, NAME, NOW, SPINE, TEAM, VALUES, WORD, allCopyStrings } from "../content";

/** The register (docs/german-copy.md), held for every visible string on the page. */
describe("about copy register", () => {
  const strings = allCopyStrings();

  it("has no em dashes, en dashes or exclamation marks", () => {
    for (const s of strings) {
      expect(s).not.toMatch(/[—–!]/);
    }
  });

  it("has no hype adjectives or filler adverbs", () => {
    const banned =
      /\b(seamless|amazing|world-class|revolutionary|powerful|incredible|exciting|simply|just|easily|quickly|actually|thriving|tons of)\b/i;
    for (const s of strings) {
      expect(s).not.toMatch(banned);
    }
  });

  it("has no emoji", () => {
    // Symbols and dingbats, and any astral character (every pictographic emoji is one). No `u`
    // flag: the repo's TypeScript target rejects it.
    const emoji = /[\u2600-\u27bf]|[\ud83c-\udbff][\udc00-\udfff]/;
    for (const s of strings) {
      expect(s).not.toMatch(emoji);
    }
  });

  it("walks every copy table, the asks, case files and market included", () => {
    const copy = allCopyStrings();
    for (const sample of [ASKS.caption.accent, CASES.files[0].beats[0], MARKET.roles[0].line, MARKET.title.accent]) {
      expect(copy).toContain(sample);
    }
  });

  it("heads every section with a statement, and carries no question line over it", () => {
    const sections = [NAME, LINEAGE, CASES, GAP, HOW, NOW, TEAM];
    for (const section of sections) {
      expect(section.title.endsWith("?")).toBe(false);
      expect("ask" in section).toBe(false);
    }
    // The closing section's heading is the mission.
    expect("ask" in VALUES).toBe(false);
    expect(VALUES.mission.text.endsWith("?")).toBe(false);
    expect(HERO.title.endsWith("?")).toBe(false);
  });
});

describe("the spine", () => {
  it("spells διάλογος, one letter per section, in order", () => {
    expect(SPINE.map((s) => s.letter).join("")).toBe(WORD);
    expect(Array.from(WORD)).toHaveLength(SPINE.length);
  });

  it("gives every section a unique id", () => {
    expect(new Set(SPINE.map((s) => s.id)).size).toBe(SPINE.length);
  });
});

describe("honest status", () => {
  it("never calls pledging live", () => {
    const back = HOW.steps.find((s) => s.key === "back");
    expect(back?.tags).toContainEqual({ label: "Pledge rolling out", kind: "rolling" });
    for (const tag of HOW.steps.flatMap((s) => s.tags)) {
      if (/pledg/i.test(tag.label)) expect(tag.kind).toBe("rolling");
    }
    // The charter carries no status tags, so it must not claim pledging in the present tense.
    for (const benefit of VALUES.charter.benefits) {
      expect(benefit.body).not.toMatch(/pledg/i);
    }
  });

  it("states only the established PBC facts, not the proposed governance", () => {
    // The company's PBC note marks the governance constitution as proposed, not adopted.
    // Add it here when it is adopted, not before.
    const copy = allCopyStrings().join(" ");
    expect(copy).not.toMatch(/mission guardian|credo|constitution|reserved decision/i);
    expect(VALUES.charter.body).toMatch(/public benefit corporation/);
  });
});

describe("the hero", () => {
  it("opens on the name alone: no Greek, nothing to tap through", () => {
    expect(HERO.words).toEqual(["dLogos"]);
  });

  it("has two rows of asks, each from a known platform, labelled as examples", () => {
    expect(ASKS.rows).toHaveLength(2);
    const platforms = new Set(ASKS.rows.flat().map((ask) => ask.platform));
    for (const p of ["x", "youtube", "reddit", "spotify", "discord", "applePodcasts", "threads"]) {
      expect(platforms.has(p as never)).toBe(true);
    }
    // Written examples of the genre, so the region says so rather than passing them off as quotes.
    expect(ASKS.label).toMatch(/^Examples of/);
  });
});

describe("the name story", () => {
  it("turns through dia·logos, dLogos and decentralizing the Logos", () => {
    expect(NAME.beats.map((beat) => beat.label)).toEqual(["dia·logos", "dLogos", "decentralizing the Logos"]);
  });
});

describe("the case files", () => {
  it("are five exhibits lettered A to E, three beats each", () => {
    expect(CASES.files.map((file) => file.letter).join("")).toBe("ABCDE");
    for (const file of CASES.files) expect(file.beats).toHaveLength(3);
  });

  it("link every exhibit but A to its nomination on dlogos.xyz, and give A its pledged figure instead", () => {
    for (const file of CASES.files) {
      if (file.key === "hotez") {
        expect(file.nomination).toBeUndefined();
        expect(file.pledged).toBeDefined();
      } else {
        expect(file.nomination).toMatch(/^\/podcasts\/[a-z0-9-]+\/guests\/[a-z0-9-]+$/);
      }
    }
    expect("eyebrow" in CASES).toBe(false);
    expect(CASES.view).toBe("View nomination");
  });

  it("put a figure only on the exhibit that had one: the pledges that never turned into the debate", () => {
    const pledged = CASES.files.filter((file) => file.pledged);
    expect(pledged.map((file) => file.key)).toEqual(["hotez"]);
    expect(pledged[0].pledged?.label).toBe("pledged in posts");
  });

  it("credit every portrait to its Wikimedia Commons page, author and license", () => {
    for (const file of CASES.files) {
      for (const person of [file.left, file.right]) {
        expect(person.photo.href).toMatch(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
        expect(person.photo.author.length).toBeGreaterThan(0);
        expect(person.photo.license).toMatch(/^(CC BY(-SA)? \d\.\d|CC0|public domain)$/);
      }
    }
  });
});

describe("the founders", () => {
  it("link each linked phrase to a real place inside its own line", () => {
    const links = TEAM.founders.flatMap((f) => f.lines).filter((line) => line.link);
    expect(links.map((line) => line.link?.href)).toEqual(["https://www.bethirdbrain.com/"]);
    for (const line of links) expect(line.text).toContain(line.link?.phrase);
  });

  it("describe Brian as a consumer tech founder", () => {
    const brian = TEAM.founders.find((f) => f.name === "Brian Lowenstein");
    expect(brian?.lines[0].text).toBe("5x consumer tech founder across crowdfunding, media and blockchain");
  });
});

describe("the discourse market", () => {
  it("names one role for each of the vision page's five orbs", () => {
    expect(MARKET.roles.map((role) => role.node).sort()).toEqual([...FIELD_NODE_KEYS].sort());
  });

  it("says where it is going without claiming it is there", () => {
    expect(MARKET.ladder.map((rung) => rung.when)).toEqual(["Now", "Next", "Later"]);
    expect(MARKET.ladder[0].what).toBe("A petition for conversations");
  });

  it("ends on the field, with no link away to the vision page", () => {
    expect("link" in MARKET).toBe(false);
  });
});

describe("committed images", () => {
  const publicDir = path.join(process.cwd(), "public");

  it("declares each case portrait at its real size and frames it 4:5", async () => {
    for (const file of CASES.files) {
      for (const person of [file.left, file.right]) {
        const img = path.join(publicDir, person.photo.src);
        expect(fs.existsSync(img)).toBe(true);
        const meta = await sharp(img).metadata();
        expect([meta.width, meta.height]).toEqual([person.photo.width, person.photo.height]);
        expect(Math.abs(person.photo.width / person.photo.height - 0.8)).toBeLessThan(0.01);
      }
    }
  });

  it("has every founder photo", () => {
    for (const founder of TEAM.founders) {
      expect(fs.existsSync(path.join(publicDir, founder.photo))).toBe(true);
    }
  });

  it("declares each lineage image at its real size, so nothing shifts as it loads", async () => {
    for (const era of LINEAGE.eras) {
      if (!era.image) continue;
      const file = path.join(publicDir, era.image.src);
      expect(fs.existsSync(file)).toBe(true);
      const meta = await sharp(file).metadata();
      expect([meta.width, meta.height]).toEqual([era.image.width, era.image.height]);
    }
  });
});
