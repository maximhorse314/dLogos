import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { SkeletonFitStyle } from "../skeletonFit";

/** Where a page mounts its fit hole relative to its root (`root` is an attribute selector, `[data-…]`). */
export type FitPlacement = "inside" | "before" | "beside-ancestor";

/**
 * Whether a fit's rule matches its page root while its `<style>` waits in React's hidden block, and
 * once React has put it in place (docs/playbooks/page.md §5). The page is built as React streams a
 * first visit with no saved page: the hole's boundary (`<template id="B:1">`) where `placement` puts
 * it, the hidden block at the end of the body, plus a page `<style>` and another fit already in place,
 * which must not make the rule match early. The `<style>` is the hole's own output (`SkeletonFitStyle`).
 */
export function fitMatches(root: string, id: string, placement: FitPlacement): { waiting: boolean; inPlace: boolean } {
  const fit = renderToStaticMarkup(createElement(SkeletonFitStyle, { root, id, vars: { "--sk-test": 1 } }));
  const other = renderToStaticMarkup(createElement(SkeletonFitStyle, { root, id: "zz", vars: { "--sk-other": 1 } }));
  const attr = root.slice(1, -1);
  const hole = "<!--$?--><template id=\"B:1\"></template><!--/$-->";
  const page = `<style>.page{color:red}</style>${other}`;
  const body =
    placement === "inside"
      ? `<div ${attr}>${page}${hole}<div data-skeleton="hero"></div></div>`
      : placement === "before"
        ? `${page}${hole}<div ${attr}><div data-skeleton="hero"></div></div>`
        : `${page}${hole}<div><div ${attr}><div data-skeleton="hero"></div></div></div>`;
  document.body.innerHTML = `<main>${body}</main><div hidden id="S:1">${fit}</div>`;
  const style = document.getElementById("S:1")!.querySelector("style")!;
  const selector = style.textContent!.slice(0, style.textContent!.indexOf("{"));
  const el = document.querySelector(root)!;
  const waiting = el.matches(selector);
  // React's reveal: the block's content replaces the boundary, the hidden block goes.
  document.querySelector("template")!.replaceWith(style);
  document.getElementById("S:1")!.remove();
  return { waiting, inPlace: el.matches(selector) };
}
