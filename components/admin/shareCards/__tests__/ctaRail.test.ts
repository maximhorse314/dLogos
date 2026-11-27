import { ctaSummary, setSetting, settingsErrors } from "../CtaRail";
import type { ShareCardCtaConfig } from "@/schemas/shareCardCta";

const empty: ShareCardCtaConfig = { defaults: {}, templates: {} };

describe("CTA rail helpers", () => {
  it("setSetting writes one layer and drops a template once it holds nothing", () => {
    const a = setSetting(empty, "podcast-board", "label", "Vote now");
    expect(a.templates).toEqual({ "podcast-board": { label: "Vote now" } });
    const b = setSetting(a, "podcast-board", "label", undefined);
    expect(b.templates).toEqual({});
    expect(setSetting(empty, "defaults", "enabled", false).defaults).toEqual({ enabled: false });
  });

  it("ctaSummary describes what the template draws", () => {
    expect(ctaSummary("podcast-board", empty)).toBe("Family design");
    expect(ctaSummary("podcast-board", { defaults: { enabled: false }, templates: {} })).toBe("Hidden");
    const c: ShareCardCtaConfig = {
      defaults: { url: "https://dlogos.xyz/jre" },
      templates: { "podcast-board": { label: "Vote now", style: "gold", align: "center" } },
    };
    expect(ctaSummary("podcast-board", c)).toBe("“Vote now” · Gold pill · Centred · dlogos.xyz/jre");
  });

  it("settingsErrors explains a bad URL", () => {
    expect(settingsErrors({ url: "dlogos.xyz" }).url).toMatch(/full link/);
    expect(settingsErrors({ url: "https://dlogos.xyz" })).toEqual({});
  });
});
