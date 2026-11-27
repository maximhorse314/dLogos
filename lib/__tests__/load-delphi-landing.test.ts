import { mapNominationRow, selectTrendingPool } from "../load-delphi-landing";
import type { Nominee } from "@/prototypes/delphi-landing/components/data";

function nominee(handle: string, votes: number, showId: string | undefined = "show-1"): Nominee {
  return {
    handle,
    slug: null,
    name: handle,
    shortName: handle,
    imageUrl: "",
    votes,
    showId,
    showName: "A Show",
    showSlug: "a-show",
    showImageUrl: "",
    href: `/podcasts/a-show/guests/${handle}`,
  };
}

describe("mapNominationRow", () => {
  it("maps the nomination RPC shape into the landing card contract", () => {
    expect(mapNominationRow({
      x_handle: "@Saylor",
      votes_count: "341",
      nominee: {
        first_name: "Michael",
        last_name: "Saylor",
        image_url: "https://example.com/saylor.jpg",
      },
      podcast: {
        id: "pod-1",
        name: "The Joe Rogan Experience",
        slug: "jre",
        image_url: "https://example.com/jre.jpg",
      },
    })).toEqual({
      handle: "saylor",
      slug: null,
      name: "Michael Saylor",
      shortName: "Michael",
      imageUrl: "https://example.com/saylor.jpg",
      votes: 341,
      showId: "pod-1",
      showName: "The Joe Rogan Experience",
      showSlug: "jre",
      showImageUrl: "https://example.com/jre.jpg",
      href: "/podcasts/jre/guests/saylor",
    });
  });

  it("prefers the nominee's profile slug over the bare handle for the URL", () => {
    expect(mapNominationRow({
      x_handle: "@Saylor",
      votes_count: "341",
      nominee: { first_name: "Michael", last_name: "Saylor", slug: "michael-saylor-cedb7d" },
      podcast: { id: "pod-1", name: "The Joe Rogan Experience", slug: "jre" },
    })?.href).toBe("/podcasts/jre/guests/michael-saylor-cedb7d");
  });

  it("drops rows that cannot produce a valid nomination link", () => {
    expect(mapNominationRow({ x_handle: "saylor", podcast: null })).toBeNull();
    expect(mapNominationRow({ x_handle: null, podcast: { name: "Show", slug: "show" } })).toBeNull();
  });
});

describe("selectTrendingPool", () => {
  it("keeps the momentum pool when enough nominees clear the grid vote floor", () => {
    // Nine, not seven: the bar is FEATURED_COUNT + MIN_GRID_FILL, and the
    // carousel takes five cards now (was three), so a pool has to carry five
    // featured plus enough left over to fill the grid beneath them.
    const hotNominees = [
      nominee("a", 1032),
      nominee("b", 500),
      nominee("c", 300),
      nominee("d", 200),
      nominee("e", 100),
      nominee("f", 50),
      nominee("g", 40),
      nominee("h", 30),
      nominee("i", 21),
    ];
    expect(selectTrendingPool(hotNominees, hotNominees, 14)).toBe(hotNominees);
  });

  it("falls back when the pool could fill the carousel but would leave the grid short", () => {
    // Seven eligible: enough for five featured cards, only two left for a
    // six-slot grid. This pool used to pass, and the section under the
    // carousel would arrive two-thirds empty.
    const hotNominees = Array.from({ length: 7 }, (_, i) => nominee(`hot-${i}`, 100 - i));
    const allNominees = [...hotNominees, ...Array.from({ length: 8 }, (_, i) => nominee(`all-${i}`, 900 - i))];
    expect(selectTrendingPool(hotNominees, allNominees, 14)).not.toBe(hotNominees);
  });

  it("falls back to the all-time top-N when one high-vote outlier masks a thin momentum pool", () => {
    // Reproduces the reported bug: a single high-all-time-vote nominee
    // (backfilled into the momentum ranking's tail with zero recent votes)
    // used to satisfy a `.some(votes >= GRID_MIN_VOTES)` check on its own,
    // even though every other momentum-ranked nominee sits under the floor.
    const outlier = nominee("saylor", 1032);
    const thin = Array.from({ length: 11 }, (_, i) => nominee(`thin-${i}`, 5));
    const hotNominees = [outlier, ...thin];
    const allNominees = [...hotNominees, nominee("musk", 31), nominee("no-show", 999, undefined)];

    const pool = selectTrendingPool(hotNominees, allNominees, 12);

    expect(pool).not.toBe(hotNominees);
    expect(pool[0].handle).toBe("saylor");
    expect(pool.some((n) => n.handle === "musk")).toBe(true);
    expect(pool.every((n) => n.showId)).toBe(true);
    expect(pool).toHaveLength(12);
  });
});
