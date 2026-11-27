/**
 * The printed link: `dlogos.xyz/d/<alias>` where the card used to print
 * `dlogos.xyz`, falling back to the plain domain when it does not fit.
 */
import fs from "fs";
import path from "path";
import { templateFile, templateFileNames } from "./templateFiles";
import { SITE_LABEL, fitSiteLabel, resolveCta, resolveSiteLabel } from "../../shared/copy";
import { ctaFromOpts } from "../../shared/fromGenerateOpts";
import { layerCta } from "../../shared/ctaConfig";

const perChar = (px: number) => (text: string) => text.length * px;

describe("resolveSiteLabel", () => {
  it("prints the domain when the card carries no link", () => {
    expect(resolveSiteLabel(null)).toBe(SITE_LABEL);
    expect(resolveSiteLabel({ label: "" })).toBe(SITE_LABEL);
    expect(resolveSiteLabel({ label: "", siteLabel: "   " })).toBe(SITE_LABEL);
  });

  it("prints the link when there is one", () => {
    expect(resolveSiteLabel({ label: "", siteLabel: "dlogos.xyz/d/michael-on-lex-fridman" })).toBe(
      "dlogos.xyz/d/michael-on-lex-fridman",
    );
  });
});

describe("fitSiteLabel", () => {
  it("keeps a label that fits", () => {
    expect(fitSiteLabel("dlogos.xyz/d/sam-on-dwarkesh", perChar(10), 400)).toBe("dlogos.xyz/d/sam-on-dwarkesh");
  });

  it("falls back to the domain when a 60-char admin alias would run into the button", () => {
    const long = `dlogos.xyz/d/${"a".repeat(60)}`;
    expect(fitSiteLabel(long, perChar(11), 700)).toBe(SITE_LABEL);
  });

  it("falls back when there is no room at all", () => {
    expect(fitSiteLabel("dlogos.xyz/d/x-on-y", perChar(10), 0)).toBe(SITE_LABEL);
  });
});

describe("a link-only CTA leaves the button alone", () => {
  it("keeps the family's own label, style and alignment", () => {
    const cta = ctaFromOpts({ siteLabel: "dlogos.xyz/d/x-on-y" });
    expect(cta).toEqual({ label: "", siteLabel: "dlogos.xyz/d/x-on-y" });
    expect(resolveCta(cta, "Vote", "none", "center")).toEqual({ label: "Vote", style: "none", align: "center" });
  });

  it("carries the link beside an admin's own CTA", () => {
    expect(ctaFromOpts({ ctaLabel: "Back this", siteLabel: "dlogos.xyz/d/x-on-y" })).toEqual({
      // A label with no style keeps the family's own (BLD-2471), so no style key.
      label: "Back this",
      siteLabel: "dlogos.xyz/d/x-on-y",
    });
  });

  it("is undefined when there is nothing at all", () => {
    expect(ctaFromOpts({})).toBeUndefined();
  });
});

describe("no draw site prints the bare domain constant", () => {
  it("every site label goes through resolveSiteLabel", () => {
    for (const file of ["draw-shared.ts", "draw-podcast-print.ts"]) {
      const src = fs.readFileSync(templateFile(file), "utf-8");
      expect(src).not.toMatch(/drawSiteLabel\(ctx, p, SITE_LABEL/);
      expect(src).not.toMatch(/measureText\(SITE_LABEL\)/);
    }
  });
});

describe("share link vs the configured footer URL", () => {
  it("prints the share link over the configured URL", () => {
    expect(resolveSiteLabel({ label: "", url: "https://www.dlogos.xyz/jre/", siteLabel: "dlogos.xyz/d/x-on-y" })).toBe(
      "dlogos.xyz/d/x-on-y",
    );
    expect(resolveSiteLabel({ label: "", url: "https://www.dlogos.xyz/jre/" })).toBe("dlogos.xyz/jre");
  });

  it("falls back to the configured URL, then the domain, when the link does not fit", () => {
    expect(fitSiteLabel("dlogos.xyz/d/a-very-long-alias-name", perChar(10), 200, "dlogos.xyz/jre")).toBe("dlogos.xyz/jre");
    expect(fitSiteLabel("dlogos.xyz/d/a-very-long-alias-name", perChar(10), 100, "dlogos.xyz/jre")).toBe(SITE_LABEL);
  });

  it("layerCta keeps the card's share link under a template config", () => {
    const out = layerCta("nomination-default", { label: "", siteLabel: "dlogos.xyz/d/x-on-y" }, {
      defaults: { url: "https://dlogos.xyz/jre" },
      templates: {},
    } as never);
    expect(out?.siteLabel).toBe("dlogos.xyz/d/x-on-y");
    expect(out?.url).toBe("https://dlogos.xyz/jre");
  });
});
