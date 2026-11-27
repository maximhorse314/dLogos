import { demoteH1s, estimateReadTime, extractToc } from "../content";

describe("extractToc", () => {
  it("lists every h2[id] in order, minus the .num eyebrow", () => {
    const html =
      "<p>intro</p><h2 id=\"definition\"><span class=\"num\">§ 01 / Definition</span>What is it?</h2>" +
      "<h2>No id</h2>" +
      "<h2 id='mechanics' class=\"x\"><span class=\"num\">§ 02 / Mechanics</span>How &amp; why</h2>" +
      "<h3 id=\"sub\">Not an h2</h3>";
    expect(extractToc(html)).toEqual([
      { id: "definition", text: "What is it?" },
      { id: "mechanics", text: "How & why" },
    ]);
  });

  it("keeps headings without an eyebrow and strips inline markup", () => {
    expect(extractToc("<h2 id=\"a\"> <em>Plain</em> heading </h2>")).toEqual([{ id: "a", text: "Plain heading" }]);
  });

  it("sees demoted h1s, as the DOM scan did", () => {
    expect(extractToc(demoteH1s("<h1 id=\"top\">Top</h1><H1>x</H1>"))).toEqual([{ id: "top", text: "Top" }]);
  });

  it("decodes numeric entities", () => {
    expect(extractToc("<h2 id=\"q\">It&#39;s &#x2014; fine</h2>")).toEqual([{ id: "q", text: "It's — fine" }]);
  });

  it("returns nothing for a body without headings", () => {
    expect(extractToc("<p>hello</p>")).toEqual([]);
  });
});

describe("demoteH1s", () => {
  it("turns h1 into h2 and leaves other tags alone", () => {
    expect(demoteH1s("<h1 class=\"a\">T</h1><hr/>")).toBe("<h2 class=\"a\">T</h2><hr/>");
  });
});

describe("estimateReadTime", () => {
  it("is at least one minute and ~238 words a minute", () => {
    expect(estimateReadTime(null)).toBe(1);
    expect(estimateReadTime("<p>short</p>")).toBe(1);
    expect(estimateReadTime(`<p>${"word ".repeat(476)}</p>`)).toBe(2);
  });
});
