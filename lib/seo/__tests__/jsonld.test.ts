import {
  buildWebSiteJsonLd,
  buildPodcastListJsonLd,
  buildPodcastSeriesWithNomineesJsonLd,
  buildSpeakerListJsonLd,
  buildNominationListJsonLd,
  buildBlogPostingJsonLd,
  buildBreadcrumbJsonLd,
  buildPersonProfileJsonLd,
} from "../jsonld";
import { escapeForScriptTag } from "../JsonLdScript";

const SITE = "https://dlogos.xyz";

describe("buildWebSiteJsonLd", () => {
  it("includes a SearchAction pointing at the search URL template", () => {
    const g = buildWebSiteJsonLd({ siteUrl: SITE });
    expect(g["@graph"][0]).toMatchObject({
      "@type": "WebSite",
      url: SITE,
      potentialAction: {
        "@type": "SearchAction",
        target: { urlTemplate: `${SITE}/podcasts?search={search_term_string}` },
      },
    });
  });
});

describe("buildPodcastListJsonLd", () => {
  it("emits CollectionPage + non-empty ItemList of PodcastSeries", () => {
    const g = buildPodcastListJsonLd({
      siteUrl: SITE,
      pageUrl: `${SITE}/podcasts`,
      podcasts: [
        { slug: "a", name: "A", description: "Adesc", image_url: "https://x/a.jpg", votes_count: 10, nominations_count: 2 },
        { slug: "b", name: "B", description: "Bdesc", image_url: "https://x/b.jpg", votes_count: 5, nominations_count: 1 },
      ],
    });
    const types = g["@graph"].map((n: any) => n["@type"]);
    expect(types).toContain("CollectionPage");
    expect(types).toContain("ItemList");
    const list = g["@graph"].find((n: any) => n["@type"] === "ItemList") as any;
    expect(list.numberOfItems).toBe(2);
    expect(list.itemListElement).toHaveLength(2);
    expect(list.itemListElement[0]).toMatchObject({ position: 1, item: { "@type": "PodcastSeries", name: "A" } });
  });

  it("never emits an empty ItemList", () => {
    expect(() => buildPodcastListJsonLd({ siteUrl: SITE, pageUrl: SITE, podcasts: [] }))
      .toThrow(/non-empty/);
  });
});

describe("buildPodcastSeriesWithNomineesJsonLd", () => {
  it("populates ItemList with top nominees and vote counts", () => {
    const g = buildPodcastSeriesWithNomineesJsonLd({
      siteUrl: SITE,
      podcast: { slug: "p", name: "P", description: "D", image_url: "https://x/p.jpg", updated_at: "2026-05-01T00:00:00Z" },
      topNominees: [
        { x_handle: "sama", display_name: "Sam Altman", image_url: "https://x/s.jpg", votes_count: 12 },
        { x_handle: "dario", display_name: "Dario Amodei", image_url: "https://x/d.jpg", votes_count: 9 },
      ],
    });
    const list = g["@graph"].find((n: any) => n["@type"] === "ItemList") as any;
    expect(list.numberOfItems).toBe(2);
    expect(list.itemListElement[0].item).toMatchObject({ "@type": "Person", name: "Sam Altman" });
    expect(list.itemListElement[0].item.subjectOf).toMatchObject({
      "@type": "VoteAction",
      result: { "@type": "InteractionCounter", userInteractionCount: 12 },
    });
  });

  it("emits PodcastSeries + Breadcrumb only when topNominees is empty (no empty ItemList ever)", () => {
    const g = buildPodcastSeriesWithNomineesJsonLd({
      siteUrl: SITE,
      podcast: { slug: "p", name: "P", description: "D", image_url: "https://x/p.jpg" },
      topNominees: [],
    });
    const types = g["@graph"].map((n: any) => n["@type"]);
    expect(types).toEqual(["PodcastSeries", "BreadcrumbList"]);
    expect(types).not.toContain("ItemList");
  });
});

describe("buildSpeakerListJsonLd", () => {
  it("emits Person items with sameAs pointing at X handles", () => {
    const g = buildSpeakerListJsonLd({
      siteUrl: SITE,
      pageUrl: `${SITE}/speakers`,
      speakers: [{ x_handle: "sama", display_name: "Sam Altman", image_url: "https://x/s.jpg", votes_count: 12 }],
    });
    const list = g["@graph"].find((n: any) => n["@type"] === "ItemList") as any;
    expect(list.itemListElement[0].item.sameAs).toContain("https://x.com/sama");
  });

  it("uses the canonical /profiles/:username URL form for Person URLs and @id", () => {
    const g = buildSpeakerListJsonLd({
      siteUrl: SITE,
      pageUrl: `${SITE}/speakers`,
      speakers: [{ x_handle: "sama", display_name: "Sam Altman", image_url: null, votes_count: 12 }],
    });
    const list = g["@graph"].find((n: any) => n["@type"] === "ItemList") as any;
    expect(list.itemListElement[0].url).toBe(`${SITE}/profiles/sama`);
    expect(list.itemListElement[0].item["@id"]).toBe(`${SITE}/profiles/sama#person`);
  });
});

describe("buildNominationListJsonLd", () => {
  const nominations = [
    { href: "/podcasts/dwarkesh/guests/demis-hassabis-1a2b3c", guest: "Demis Hassabis", podcast: "Dwarkesh Podcast" },
    { href: "/podcasts/jre/guests/michael-saylor-62a357", guest: "Michael Saylor", podcast: "The Joe Rogan Experience" },
  ];

  it("emits a CollectionPage and an ordered ItemList of nomination pages", () => {
    const g = buildNominationListJsonLd({ siteUrl: SITE, pageUrl: `${SITE}/nominations`, nominations });
    const page = g["@graph"].find((n: any) => n["@type"] === "CollectionPage");
    const list = g["@graph"].find((n: any) => n["@type"] === "ItemList") as any;
    expect(page).toMatchObject({ "@id": `${SITE}/nominations`, url: `${SITE}/nominations` });
    expect(list.numberOfItems).toBe(2);
    expect(list.itemListElement[0]).toEqual({
      "@type": "ListItem",
      position: 1,
      url: `${SITE}/podcasts/dwarkesh/guests/demis-hassabis-1a2b3c`,
      name: "Demis Hassabis on Dwarkesh Podcast",
    });
    expect(list.itemListElement[1].position).toBe(2);
  });

  it("refuses an empty list", () => {
    expect(() => buildNominationListJsonLd({ siteUrl: SITE, pageUrl: `${SITE}/nominations`, nominations: [] })).toThrow(/non-empty/);
  });
});

describe("buildBlogPostingJsonLd", () => {
  it("emits BlogPosting with author and dates", () => {
    const g = buildBlogPostingJsonLd({
      siteUrl: SITE,
      post: {
        slug: "hello",
        title: "Hello",
        description: "Hi",
        author_name: "Ankit",
        published_at: "2026-05-01T00:00:00Z",
        cover_image_url: "https://x/c.jpg",
      },
    });
    const post = g["@graph"].find((n: any) => n["@type"] === "BlogPosting") as any;
    expect(post.headline).toBe("Hello");
    expect(post.author).toMatchObject({ "@type": "Person", name: "Ankit" });
    expect(post.datePublished).toBe("2026-05-01T00:00:00Z");
  });
});

describe("buildBreadcrumbJsonLd", () => {
  it("emits BreadcrumbList with sequential positions", () => {
    const g = buildBreadcrumbJsonLd({
      crumbs: [
        { name: "Home", url: SITE },
        { name: "Podcasts", url: `${SITE}/podcasts` },
        { name: "Dwarkesh" },
      ],
    });
    const bc = g["@graph"][0] as any;
    expect(bc["@type"]).toBe("BreadcrumbList");
    expect(bc.itemListElement.map((n: any) => n.position)).toEqual([1, 2, 3]);
    expect(bc.itemListElement[2].item).toBeUndefined(); // last crumb has no URL
  });
});

describe("buildPersonProfileJsonLd", () => {
  it("emits Person with knowsAbout drawn from podcast titles", () => {
    const g = buildPersonProfileJsonLd({
      siteUrl: SITE,
      profile: { username: "sama", display_name: "Sam Altman", bio: "CEO", image_url: "https://x/s.jpg", x_handle: "sama" },
      podNominations: [
        { podcast: { name: "Dwarkesh Podcast" } },
        { podcast: { name: "Lex Fridman Podcast" } },
      ],
    });
    const person = g["@graph"].find((n: any) => n["@type"] === "Person") as any;
    expect(person.knowsAbout).toContain("Dwarkesh Podcast");
    expect(person.knowsAbout).toContain("Lex Fridman Podcast");
  });

  it("uses /profiles/:username for ProfilePage URL and Person @id", () => {
    const g = buildPersonProfileJsonLd({
      siteUrl: SITE,
      profile: { username: "sama", display_name: "Sam Altman", x_handle: "sama" },
      podNominations: [],
    });
    const profilePage = g["@graph"].find((n: any) => n["@type"] === "ProfilePage") as any;
    const person = g["@graph"].find((n: any) => n["@type"] === "Person") as any;
    expect(profilePage["@id"]).toBe(`${SITE}/profiles/sama`);
    expect(profilePage.url).toBe(`${SITE}/profiles/sama`);
    expect(person["@id"]).toBe(`${SITE}/profiles/sama#person`);
    expect(person.url).toBe(`${SITE}/profiles/sama`);
  });
});

describe("escapeForScriptTag", () => {
  it("escapes < so a string field cannot close the script tag", () => {
    const malicious = JSON.stringify({ description: "</script><script>alert(1)</script>" });
    const out = escapeForScriptTag(malicious);
    expect(out).not.toContain("</script>");
    // Only `<` is escaped (a single replacement is enough to prevent the script tag from closing)
    expect(out).toContain("\\u003c/script>");
    expect(out).toContain("\\u003cscript>");
  });

  it("leaves harmless JSON unchanged in shape", () => {
    const json = JSON.stringify({ "@type": "WebPage", name: "Hello" });
    const out = escapeForScriptTag(json);
    // Round-trips back to the same object
    expect(JSON.parse(out)).toEqual({ "@type": "WebPage", name: "Hello" });
  });
});
