import { isValidElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  chunkFitVars,
  fitRoot,
  fitSlotStyle,
  fitStyleBytes,
  fitStyleHtml,
  hiddenFitVars,
  sectionFitVars,
  SKELETON_FIT_INLINE_LIMIT,
  SkeletonFitStyle,
  skeletonFitCss,
} from "../skeletonFit";
import { fitMatches } from "./fitInPlace";

const LIST = ["hero", "board", "media", "fans"] as const;

describe("sectionFitVars", () => {
  it("hides the slots the entity does not render and orders the ones it moved", () => {
    const vars = sectionFitVars(LIST, new Map([["fans", 1], ["board", 2], ["hero", 0]]));
    expect(vars).toEqual({ "--sk-d-media": "none", "--sk-o-fans": 1, "--sk-o-board": 2 });
  });

  it("writes nothing for the default layout", () => {
    expect(sectionFitVars(LIST, new Map(LIST.map((id, i) => [id, i])))).toEqual({});
  });
});

describe("hiddenFitVars", () => {
  it("hides each slot with nothing to render", () => {
    expect(hiddenFitVars(["media", "fans"])).toEqual({ "--sk-d-media": "none", "--sk-d-fans": "none" });
  });
});

describe("skeletonFitCss / SkeletonFitStyle", () => {
  it("sets the variables on the page root, and writes nothing when nothing differs", () => {
    expect(skeletonFitCss("[data-x]", { "--sk-d-media": "none", "--sk-o-fans": 1 })).toBe("[data-x]{--sk-d-media:none;--sk-o-fans:1}");
    expect(skeletonFitCss("[data-x]", {})).toBe("");
    expect(SkeletonFitStyle({ root: "[data-x]", id: "fx", vars: {} })).toBeNull();
    expect(isValidElement(SkeletonFitStyle({ root: "[data-x]", id: "fx", vars: { "--sk-soc": 2 } }))).toBe(true);
  });

  it("writes the hole's own <style id> with its rule on the root once that <style> is in place", () => {
    const html = "<style id=\"fx\">html:not(:has([hidden] #fx)) [data-x]{--sk-soc:2}</style>";
    expect(renderToStaticMarkup(SkeletonFitStyle({ root: "[data-x]", id: "fx", vars: { "--sk-soc": 2 } })!)).toBe(html);
    expect(fitStyleHtml("[data-x]", "fx", { "--sk-soc": 2 })).toBe(html);
    expect(fitStyleBytes("[data-x]", "fx", { "--sk-soc": 2 })).toBe(html.length);
    expect(fitStyleHtml("[data-x]", "fx", {})).toBe("");
    expect(fitRoot("[data-x]", "fx")).toBe("html:not(:has([hidden] #fx)) [data-x]");
  });
});

describe("fitRoot: the rule applies only once its <style> is in place (page playbook §5)", () => {
  it.each(["inside", "before", "beside-ancestor"] as const)("never while the <style> waits in React's hidden block, and once revealed (hole: %s)", (placement) => {
    expect(fitMatches("[data-x]", "fx", placement)).toEqual({ waiting: false, inPlace: true });
  });
});

describe("chunkFitVars", () => {
  it("spreads a fit over one hole per id, each <style> under the limit", () => {
    const vars = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`--sk-v${i}`, `${i}px`]));
    const ids = ["fa", "fb"];
    const chunks = chunkFitVars("[data-x]", vars, ids);
    expect(chunks).toHaveLength(2);
    expect(Object.assign({}, ...chunks)).toEqual(vars);
    chunks.forEach((chunk, i) => expect(fitStyleBytes("[data-x]", ids[i], chunk)).toBeLessThan(SKELETON_FIT_INLINE_LIMIT));
  });
});

describe("fitSlotStyle", () => {
  it("reads the slot's place and visibility with the defaults as fallbacks", () => {
    expect(fitSlotStyle("media", 2)).toEqual({ order: "var(--sk-o-media,2)", display: "var(--sk-d-media,block)" });
  });
});
