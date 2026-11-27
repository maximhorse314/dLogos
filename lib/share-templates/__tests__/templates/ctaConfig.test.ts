import { effectiveTemplateSettings, layerCta, withTemplateCta } from "../../shared/ctaConfig";
import { resolveCta, siteLabelFor, SITE_LABEL } from "../../shared/copy";
import type { CandidateData } from "../../shared/types";
import type { ShareCardCtaConfig } from "@/schemas/shareCardCta";

const config = (c: Partial<ShareCardCtaConfig>): ShareCardCtaConfig => ({ defaults: {}, templates: {}, ...c });

describe("effectiveTemplateSettings: the template's fields over the defaults", () => {
  it("a template field wins; an unset one inherits; undefined never erases", () => {
    const c = config({
      defaults: { label: "Vote now", style: "gold", url: "https://dlogos.xyz/jre" },
      templates: { "podcast-board": { style: "secondary", label: undefined } },
    });
    expect(effectiveTemplateSettings("podcast-board", c)).toEqual({ label: "Vote now", style: "secondary", url: "https://dlogos.xyz/jre" });
    expect(effectiveTemplateSettings("podcast-wall", c)).toEqual({ label: "Vote now", style: "gold", url: "https://dlogos.xyz/jre" });
  });
});

describe("layerCta: page > template > defaults > the family's design", () => {
  it("no config leaves the page's cta (or nothing) untouched", () => {
    expect(layerCta("podcast-default", null, null)).toBeNull();
    const page = { label: "Back them", style: "gold" as const };
    expect(layerCta("podcast-default", page, null)).toBe(page);
  });

  it("an empty config is nothing: the family draws its own design", () => {
    expect(layerCta("podcast-default", null, config({}))).toBeNull();
  });

  it("the template's settings reach the card", () => {
    const c = config({ templates: { "podcast-default": { label: "Nominate now", style: "gold", align: "center", url: "https://dlogos.xyz/x" } } });
    expect(layerCta("podcast-default", null, c)).toEqual({ label: "Nominate now", style: "gold", align: "center", url: "https://dlogos.xyz/x" });
  });

  it("enabled:false hides the button; a page's own style still wins over it", () => {
    const c = config({ defaults: { enabled: false } });
    expect(layerCta("speaker-tally", null, c)?.style).toBe("none");
    expect(layerCta("speaker-tally", { label: "", style: "primary" }, c)?.style).toBe("primary");
  });

  it("a template can turn the button back on under hidden defaults, keeping the family's own style", () => {
    const c = config({ defaults: { enabled: false }, templates: { "speaker-tally": { enabled: true } } });
    expect(layerCta("speaker-tally", null, c)).toBeNull();
  });

  it("per field: a page label keeps the template's style, alignment and URL", () => {
    const c = config({ templates: { "nomination-voices": { style: "goldOutline", align: "center", url: "https://dlogos.xyz/v" } } });
    expect(layerCta("nomination-voices", { label: "Add yours" }, c)).toEqual({
      label: "Add yours",
      style: "goldOutline",
      align: "center",
      url: "https://dlogos.xyz/v",
    });
  });
});

describe("withTemplateCta", () => {
  const item: CandidateData = {
    kind: "podcast-default",
    data: { podcast: { name: "JRE", imageUrl: null }, nominationsCount: 3, votesTotal: 10, topGuests: [], cta: null },
  };

  it("returns the SAME item when nothing applies", () => {
    expect(withTemplateCta(item, null)).toBe(item);
    expect(withTemplateCta(item, config({}))).toBe(item);
  });

  it("puts the layered cta on the data", () => {
    const out = withTemplateCta(item, config({ defaults: { label: "Pick a guest" } }));
    expect((out.data as { cta: unknown }).cta).toEqual({ label: "Pick a guest" });
  });
});

describe("the drawn result", () => {
  it("an absent style falls to the family's own (gold stays gold)", () => {
    expect(resolveCta({ label: "Back this" }, "Pledge", "gold").style).toBe("gold");
  });

  it("the printed URL replaces dlogos.xyz, written the way people type it", () => {
    expect(siteLabelFor(null)).toBe(SITE_LABEL);
    expect(siteLabelFor({ label: "" })).toBe(SITE_LABEL);
    expect(siteLabelFor({ label: "", url: "https://www.dlogos.xyz/jre/" })).toBe("dlogos.xyz/jre");
    expect(siteLabelFor({ label: "", url: "http://example.org" })).toBe("example.org");
  });
});
