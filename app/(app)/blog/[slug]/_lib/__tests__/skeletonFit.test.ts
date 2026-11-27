import type { BlogPost } from "@/interfaces/blog";
import { fitStyleBytes, SKELETON_FIT_INLINE_LIMIT } from "@/app/_shared/lib/skeletonFit";
import { fitMatches } from "@/app/_shared/lib/__tests__/fitInPlace";
import {
  BLOG_FIT_ID,
  BLOG_FIT_ROOT,
  BODY_DEFAULTS,
  blogFitVars,
  bodyHeight,
  cardHeight,
  deckLines,
  heroFit,
  proseBox,
  relatedHeight,
  titleLines,
} from "../skeletonFit";

const words = (n: number) => Array.from({ length: n }, (_, i) => `word${i % 7}`).join(" ");

function post(overrides: Partial<BlogPost> = {}): BlogPost {
  return {
    id: "p1",
    slug: "a-post",
    title: "Why fans should shape which podcasts happen",
    description: "The best conversations start with demand. Here's how nominating and voting turns a wish into a booked episode.",
    content_md: null,
    content_html: `<p>${words(40)}</p><p>${words(30)}</p>`,
    cover_image_url: null,
    category_id: "c1",
    status: "published",
    author_name: "dLogos Team",
    published_at: "2026-07-20T10:00:00Z",
    meta_title: null,
    meta_description: null,
    created_by: "admin",
    created_at: "2026-07-20T10:00:00Z",
    updated_at: "2026-07-20T10:00:00Z",
    category: { id: "c1", name: "Product", slug: "product", sort_order: 1, created_at: "" },
    tags: [{ id: "t1", name: "Podcasts", slug: "podcasts", created_at: "" }],
    ...overrides,
  };
}

const card = (title: string, description: string | null = "A short description.") => ({ title, description, category: { name: "Product" } });

describe("the post's skeleton fit", () => {
  it("counts the title's and the deck's lines at their boxes (20ch and 60ch, capped at the column)", () => {
    expect(titleLines("Short", "d")).toBe(1);
    expect(titleLines("Short", "m")).toBe(1);
    const long = "How Podcast Guest Voting Works: A Complete Guide to Shaping the Shows You Love";
    expect(titleLines(long, "m")).toBeGreaterThan(titleLines(long, "d"));
    expect(titleLines("Why <em>fans</em> win", "d")).toBe(titleLines("Why fans win", "d"));
    expect(deckLines(null, "d")).toBe(0);
    expect(deckLines("   ", "m")).toBe(0);
    expect(deckLines(words(60), "m")).toBeGreaterThan(deckLines(words(60), "d"));
  });

  it("grows the hero by the draft banner and the cover", () => {
    const base = heroFit(post(), "d", 1).height;
    // The draft banner (measured: 46 px at 1440, 66 at 390 where its sentence wraps).
    expect(heroFit(post({ status: "draft" }), "d", 1).height - base).toBeCloseTo(46, 0);
    expect(heroFit(post({ status: "draft" }), "m", 1).height - heroFit(post(), "m", 1).height).toBeCloseTo(66, 0);
    // A cover: 2.5:1 of the 1,036 px column at 1440, 300 px on a phone (measured: 414.4 / 300); its
    // margin collapses out of the hero's box, so the skeleton carries it (`--sk-cv`).
    expect(heroFit(post({ cover_image_url: "https://x.supabase.co/storage/v1/object/public/blog-images/a.jpg" }), "d", 1).height - base).toBeCloseTo(414.4, 1);
    expect(heroFit(post({ cover_image_url: "https://x.supabase.co/storage/v1/object/public/blog-images/a.jpg" }), "m", 1).height - heroFit(post(), "m", 1).height).toBeCloseTo(300, 1);
    expect(heroFit(post({ description: null }), "m", 1).height).toBeLessThan(heroFit(post(), "m", 1).height - 48);
  });

  describe("the body, block by block", () => {
    it("adds a paragraph's lines and collapses the margins between blocks", () => {
      const one = proseBox(`<p>x</p><p>${words(10)}</p>`, "d");
      const two = proseBox(`<p>x</p><p>${words(10)}</p><p>${words(10)}</p>`, "d");
      // The second paragraph: one 19 px line of 1.65, after the first's 22 px margin.
      expect(two.h - one.h).toBeCloseTo(22 + 19 * 1.65, 5);
      // A heading's 64 px top margin wins over the paragraph's 22 px.
      const heading = proseBox(`<p>x</p><p>${words(10)}</p><h2 id="a">Title</h2>`, "d");
      expect(heading.h - one.h).toBeCloseTo(64 + 36 * 1.15, 5);
      expect(heading.mb).toBe(20);
    });

    it("sizes images from their attributes, else 16:9 of the column", () => {
      const sized = proseBox("<p>x</p><img src=\"a\" width=\"1200\" height=\"600\">", "d").h - proseBox("<p>x</p>", "d").h;
      expect(sized).toBeCloseTo(32 + 340, 5);
      const unsized = proseBox("<p>x</p><img src=\"a\">", "m").h - proseBox("<p>x</p>", "m").h;
      expect(unsized).toBeCloseTo(32 + (358 * 9) / 16, 5);
    });

    it("keeps a callout's margins inside its padding and counts its label", () => {
      const bluf = proseBox(`<div class="bluf"><span class="bluf-label">In one paragraph</span>${words(5)}</div>`, "d");
      expect(bluf.h).toBeCloseTo(56 + 11 * 1.55 + 10 + 19 * 1.55, 5);
      expect(bluf.mb).toBe(56);
    });

    it("counts a closed FAQ's question only, an open one's answer too", () => {
      const closed = proseBox(`<div class="faq-list"><details class="faq-item"><summary>Q?</summary><div class="faq-answer"><p>${words(40)}</p></div></details></div>`, "d");
      const open = proseBox(`<div class="faq-list"><details class="faq-item" open><summary>Q?</summary><div class="faq-answer"><p>${words(40)}</p></div></details></div>`, "d");
      expect(closed.h).toBeCloseTo(48 + 33 + 2, 5);
      expect(open.h).toBeGreaterThan(closed.h + 16 + 27);
    });

    it("takes the ToC column when it is taller than a short article", () => {
      const toc = Array.from({ length: 30 }, (_, i) => `<h2 id="s${i}">A heading that wraps over two lines here</h2>`).join("");
      const short = "<p>x</p>";
      expect(bodyHeight(short + toc, "d")).toBeGreaterThanOrEqual(bodyHeight(short, "d"));
      expect(bodyHeight(null, "m")).toBeGreaterThan(0);
    });
  });

  it("stacks Keep reading's cards on a phone, one row of the tallest at 1440", () => {
    const cards = [card("One"), card(words(30), words(40))];
    expect(relatedHeight([], "d")).toBe(0);
    expect(relatedHeight(cards, "d") - relatedHeight([card("One")], "d")).toBeCloseTo(cardHeight(cards[1], "d") - cardHeight(cards[0], "d"), 5);
    expect(relatedHeight(cards, "m") - relatedHeight([card("One")], "m")).toBeCloseTo(48 + cardHeight(cards[1], "m"), 5);
    // Title and description clamp at two lines each.
    expect(cardHeight(card(words(80), words(200)), "m")).toBe(cardHeight(card(words(60), words(150)), "m"));
  });

  it("writes only what differs: Keep reading hidden without cards, its missing cards hidden", () => {
    const none = blogFitVars(post(), [], 1);
    expect(none["--sk-d-kr"]).toBe("none");
    expect(none["--sk-d-toc"]).toBe("none");
    const two = blogFitVars(post(), [card("A"), card("B")], 1);
    expect(two["--sk-d-kr"]).toBeUndefined();
    expect(two["--sk-d-k3"]).toBe("none");
    expect(two["--sk-d-k2"]).toBeUndefined();
    expect(blogFitVars(post(), [card("A")], 1)["--sk-d-k2"]).toBe("none");
    const draft = blogFitVars(post({ status: "draft", cover_image_url: "https://x.supabase.co/storage/v1/object/public/blog-images/a.jpg" }), [], 1);
    expect(draft["--sk-d-dr"]).toBe("block");
    expect(draft["--sk-d-cv"]).toBe("block");
    expect(draft["--sk-cv"]).toBe(1);
  });

  it("keeps the busiest fit's <style> under the inline limit", () => {
    // No `h2[id]`: the ToC column is hidden too (one more variable).
    const long = Array.from({ length: 4 }, (_, i) => `<h2>Section ${i}</h2><p>${words(300)}</p>`).join("");
    const busiest = blogFitVars(
      post({
        status: "draft",
        title: words(40),
        description: words(120),
        cover_image_url: "https://x.supabase.co/storage/v1/object/public/blog-images/a.jpg",
        content_html: long.repeat(20),
      }),
      [card(words(30), words(50))],
      99,
    );
    expect(Object.keys(busiest).length).toBe(16);
    expect(Number.parseInt(String(busiest["--sk-bb-m"]), 10)).toBeGreaterThan(BODY_DEFAULTS.m);
    expect(fitStyleBytes(BLOG_FIT_ROOT, BLOG_FIT_ID, busiest)).toBeLessThan(SKELETON_FIT_INLINE_LIMIT);
  });
});

describe("BLOG_FIT_ROOT: the fit applies only once its <style> is in place (page playbook §5)", () => {
  // The page as React streams it: the fit's boundary, then the root. On a first visit the <style> waits in a
  // hidden block at the end of the body until React reveals it with the hero and body.
  it("never while its <style> waits in React's hidden block, and once revealed", () => {
    expect(fitMatches(BLOG_FIT_ROOT, BLOG_FIT_ID, "before")).toEqual({ waiting: false, inPlace: true });
  });
});
