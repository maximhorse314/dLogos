import { shuffled, toCollagePool } from "../footerLogic";

describe("toCollagePool", () => {
  const thumb = (u: string) => `thumb:${u}`;

  it("keeps only speakers and shows that have a picture", () => {
    const pool = toCollagePool(
      [
        { id: "a", slug: "nadia-asparouhova", first_name: "Nadia", last_name: "Asparouhova", image_url: "https://pbs.twimg.com/a.jpg" },
        { id: "b", first_name: "Gabriel", last_name: "Petek", image_url: "" },
      ],
      [
        { id: "s1", slug: "the-daily", name: "The Daily", image_url: "https://image.simplecastcdn.com/a.jpg" },
        { id: "s2", name: "No Art", image_url: null },
      ],
      thumb,
    );
    expect(pool.faces.map((f) => [f.name, f.href])).toEqual([["Nadia Asparouhova", "/profiles/nadia-asparouhova"]]);
    expect(pool.shows).toEqual([
      { key: "s:s1", name: "The Daily", src: "thumb:https://image.simplecastcdn.com/a.jpg", href: "/podcasts/the-daily" },
    ]);
  });

  it("drops a mark with no page to link to", () => {
    const pool = toCollagePool(
      [{ id: "x", first_name: "No", last_name: "Page", image_url: "https://pbs.twimg.com/x.jpg" }],
      [{ id: "y", name: "No Slug", image_url: "https://a.b/c.jpg" }],
      thumb,
    );
    expect(pool).toEqual({ faces: [], shows: [] });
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
