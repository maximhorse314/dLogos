import { toSkyPool } from "../skyPool";
import { SKY_SEATS, shuffled, withoutNames, type SkyItem } from "../footerLogic";

const optimize = (src: string) => ({ src: `opt:${src}`, srcSet: `opt:${src} 1x` });

describe("toSkyPool", () => {
  it("keeps marks with a picture and a page, optimized, linked to their pages", () => {
    const pool = toSkyPool(
      [
        { key: "nadia", slug: "nadia-asparouhova", name: "Nadia Asparouhova", imageUrl: "/api/v2/image-proxy?url=a" },
        { key: "nopic", slug: "no-pic", name: "No Pic", imageUrl: "" },
        { key: "noslug", slug: null, name: "No Slug", imageUrl: "/api/v2/image-proxy?url=b" },
      ],
      [
        { key: "daily", slug: "the-daily", name: "The Daily", imageUrl: "https://image.simplecastcdn.com/a.jpg" },
        { key: "banner", slug: "stand-in", name: "Stand In", imageUrl: "/images/podcast_banner.png" },
      ],
      optimize,
    );
    expect(pool.faces).toEqual([
      {
        key: "p:nadia",
        name: "Nadia Asparouhova",
        href: "/profiles/nadia-asparouhova",
        src: "opt:/api/v2/image-proxy?url=a",
        srcSet: "opt:/api/v2/image-proxy?url=a 1x",
      },
    ]);
    expect(pool.shows.map((sh) => [sh.key, sh.href])).toEqual([["s:daily", "/podcasts/the-daily"]]);
  });

  it("drops a row the second rail page repeats", () => {
    const row = { key: "a", slug: "a", name: "A", imageUrl: "/x.png" };
    expect(toSkyPool([row, row], [], optimize).faces).toHaveLength(1);
  });
});

describe("withoutNames", () => {
  const items = (n: number, prefix: string): SkyItem[] =>
    Array.from({ length: n }, (_, i) => ({ key: `${prefix}${i}`, name: `${prefix} ${i}`, href: "/", src: "" }));

  it("removes names the strip carries, case-insensitively", () => {
    const pool = { faces: items(SKY_SEATS.faces + 1, "Face"), shows: items(SKY_SEATS.shows + 1, "Show") };
    const out = withoutNames(pool, ["face 0", " SHOW 3 "]);
    expect(out.faces.map((f) => f.name)).not.toContain("Face 0");
    expect(out.shows.map((f) => f.name)).not.toContain("Show 3");
  });

  it("never thins a kind below what the orbits hold", () => {
    const pool = { faces: items(SKY_SEATS.faces, "Face"), shows: items(SKY_SEATS.shows, "Show") };
    expect(withoutNames(pool, ["Face 0", "Show 0"])).toEqual(pool);
  });
});

describe("shuffled", () => {
  it("returns a permutation and leaves the input alone", () => {
    const input = [1, 2, 3, 4, 5];
    let n = 0;
    const out = shuffled(input, () => [0.1, 0.9, 0.4, 0.7][n++ % 4]);
    expect(out.slice().sort()).toEqual(input);
    expect(input).toEqual([1, 2, 3, 4, 5]);
  });
});
