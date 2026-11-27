import { MockLayerSchema, ResearchDossierSchema } from "../schema";
import { sectionHeads } from "../copy";
import { buildSpeakerJsonLd } from "../jsonld";
import { makeMock, makeResearch } from "./fixtures";

const research = () => ResearchDossierSchema.parse(makeResearch());
const mock = () => MockLayerSchema.parse(makeMock());

describe("sectionHeads", () => {
  it("writes every head from the dossier", () => {
    const heads = sectionHeads(research(), mock());
    expect(heads.conversations).toEqual({ title: "Six conversations.", muted: "What Ada said, and what moved people." });
    expect(heads.requested.muted).toBe("5 shows, ranked by demand.");
    expect(heads.fans.title).toBe("Ada's biggest fans.");
  });

  it("keeps to the copy register", () => {
    for (const { title, muted } of Object.values(sectionHeads(research(), mock()))) {
      expect(`${title} ${muted}`).not.toMatch(/[–—!]/);
    }
  });
});

describe("buildSpeakerJsonLd", () => {
  const graph = buildSpeakerJsonLd(research(), "https://dlogos.xyz/prototypes/speakers/hassabis")["@graph"];

  it("describes the page, the person and both lists", () => {
    expect(graph.map((node) => node["@type"])).toEqual(["ProfilePage", "Person", "ItemList", "ItemList"]);
    expect(graph[1]).toMatchObject({ name: "Ada Example", sameAs: ["https://example.com/ada"] });
    expect("award" in graph[1]).toBe(false);
  });

  it("lists the appearances as podcast episodes with ISO durations", () => {
    const first = (graph[2].itemListElement as { item: Record<string, unknown> }[])[0].item;
    expect(first).toMatchObject({
      "@type": "PodcastEpisode",
      name: "Episode 0",
      datePublished: "2026-09-01",
      timeRequired: "PT1H",
      partOfSeries: { "@type": "PodcastSeries", name: "Show 0" },
    });
  });

  it("types the briefing by kind", () => {
    const types = (graph[3].itemListElement as { item: Record<string, unknown> }[]).slice(0, 5).map((e) => e.item["@type"]);
    expect(types).toEqual(["NewsArticle", "ScholarlyArticle", "Book", "PodcastEpisode", "CreativeWork"]);
  });
});
