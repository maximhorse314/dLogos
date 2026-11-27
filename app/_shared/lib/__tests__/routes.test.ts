import { isMigrated, linkKind, nextStepPrefetchable, prefetchable } from "../routes";
import { hrefWith, paramPatch, readEnumParam } from "../urlState";
import { readGridState } from "../browseLogic";

const url = (searchParams: Record<string, string | string[] | undefined>) => ({ pagePath: "/x", searchParams });

describe("routes — the App Router link helper", () => {
  it("links App Router pages softly and everything else hard", () => {
    expect(linkKind("/speakers?x=1")).toBe("soft");
    expect(linkKind("/podcasts/jre/episodes/ep-1?t=90")).toBe("soft");
    expect(linkKind("/profiles/sama/edit")).toBe("soft");
    expect(linkKind("/blog/some-post")).toBe("soft");
    expect(linkKind("/pledges/p1/update-card")).toBe("soft");
    expect(linkKind("/admin")).toBe("soft");
    expect(linkKind("/prototypes/signal")).toBe("hard");
    expect(linkKind("/podcasts/jre/episodes")).toBe("hard");
    expect(linkKind("mailto:team@dlogos.xyz")).toBe("hard");
    expect(isMigrated("/profiles")).toBe(false);
  });
});

describe("prefetchable", () => {
  it("is on for the pages built at deploy, query and hash ignored", () => {
    for (const href of ["/", "/explore", "/nominations?grid_sort=new", "/podcasts?x=1", "/speakers#grid", "/about-us", "/for-hosts", "/for-guests", "/sponsors", "/for-beneficiaries", "/links", "/faq", "/terms", "/privacy", "/learn/audience-driven-podcasting", "/blog", "/polls"]) {
      expect(prefetchable(href)).toBe(true);
    }
  });

  it("is off for detail and viewer pages", () => {
    for (const href of ["/podcasts/jre", "/podcasts/jre/guests/saylor", "/podcasts/jre/episodes/1", "/profiles/a", "/blog/a-post", "/polls/a-poll", "/home", "/nominate?guest=a", "/nominate/comment?guest=a", "/nominate/rally", "/notifications", "/pledges", "/admin"]) {
      expect(prefetchable(href)).toBe(false);
    }
  });
});

describe("nextStepPrefetchable", () => {
  it("is on for the nominate steps after the picker, whatever the query", () => {
    for (const href of ["/nominate/comment?podcast=a&guest=b&door=1", "/nominate/pledge?podcast=a&guest=b", "/nominate/backing-comment?pl=p1", "/nominate/boost", "/nominate/rally?sig=s1", "/nominate/done?sig=s1"]) {
      expect(nextStepPrefetchable(href)).toBe(true);
    }
  });

  it("is off for the picker, an exit out of the flow and every other page", () => {
    for (const href of ["/nominate", "/nominate?podcast=a&guest=b", "/podcasts/jre", "/podcasts/jre/guests/saylor", "/", "/explore", "/spin", "/swipe", "/home"]) {
      expect(nextStepPrefetchable(href)).toBe(false);
    }
  });
});

describe("grid URL state", () => {
  it("reads sort (clamped to the allow-list), domains and show-all", () => {
    const sorts = ["trending", "most", "new"] as const;
    expect(readGridState(url({}), sorts)).toEqual({ sort: "trending", domains: [], all: false });
    expect(readGridState(url({ grid_sort: "most", grid_domain: "Technology,Science", grid_all: "1" }), sorts)).toEqual({
      sort: "most",
      domains: ["Technology", "Science"],
      all: true,
    });
    expect(readGridState(url({ grid_sort: "<script>" }), sorts).sort).toBe("trending");
    expect(readEnumParam(url({ grid_sort: ["new", "most"] }), "grid", "sort", sorts, "trending")).toBe("new");
  });

  it("builds hrefs that change one section's params and keep the rest", () => {
    expect(hrefWith({ pagePath: "/explore", searchParams: { grid_sort: "most", other: "x" } }, "grid", { sort: null, all: 1 })).toBe(
      "/explore?other=x&grid_all=1#grid",
    );
    expect(paramPatch("grid", { sort: "new", domain: null })).toBe("grid_sort=new&grid_domain=");
  });
});
