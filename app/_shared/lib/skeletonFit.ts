import { createElement, type CSSProperties } from "react";

/**
 * THE SKELETON FIT — how a page whose sections vary per entity (order, hidden sections, variable
 * heights) gets skeletons that fit each entity from the first paint (docs/playbooks/page.md §5).
 *
 * The page keeps static Suspense skeletons (its default order and shapes) that read CSS variables
 * with their defaults: `order: var(--sk-o-<id>, <index>)`, `display: var(--sk-d-<id>, block)`, and
 * any page-specific `var(--sk-…, <default>)`. A hole (entity-cached, keyed by the slug) writes the
 * entity's values as one `<style>` rule on the page root.
 *
 * Why variables and not a per-entity skeleton list: React sends every finished region over 500 B as
 * a hidden block plus a reveal script (page playbook §14), so a list rendered from the entity's
 * layout inside a boundary is never what the reader sees first: the boundary's fallback is. A
 * `<style>` under 500 B is not outlined, so the saved page carries it inline. An unknown entity
 * (the App Shell) keeps the defaults. Each page pins its busiest fit under the limit in a test.
 *
 * The rule applies only once its `<style>` is in place (`fitRoot`): on a first visit with no saved
 * page the `<style>` streams in React's hidden block and waits for the batched reveal of the regions
 * it sizes, and a `<style>` takes effect where it is parsed.
 */

export type SkeletonFitVars = Record<string, string | number>;

/** React outlines a finished boundary of this many bytes or more; a fit `<style>` stays under it. */
export const SKELETON_FIT_INLINE_LIMIT = 500;

/** What a list skeleton slot reads: its place and whether it shows (`--sk-o-<id>`, `--sk-d-<id>`). */
export function fitSlotStyle(id: string, index: number): CSSProperties {
  return { order: `var(--sk-o-${id},${index})` as unknown as number, display: `var(--sk-d-${id},block)` };
}

/**
 * The list's order and visibility for one entity: `shown` maps each section the entity renders to
 * its place. A list id it does not render is hidden; one whose place differs from its default index
 * gets an order. Writes into `vars` and returns it.
 */
export function sectionFitVars<Id extends string>(
  listIds: readonly Id[],
  shown: ReadonlyMap<Id, number>,
  vars: SkeletonFitVars = {},
): SkeletonFitVars {
  listIds.forEach((id, index) => {
    const order = shown.get(id);
    if (order === undefined) vars[`--sk-d-${id}`] = "none";
    else if (order !== index) vars[`--sk-o-${id}`] = order;
  });
  return vars;
}

/** Hides these slots (`--sk-d-<id>: none`): sections with nothing to render. Writes into `vars`. */
export function hiddenFitVars(ids: readonly string[], vars: SkeletonFitVars = {}): SkeletonFitVars {
  for (const id of ids) vars[`--sk-d-${id}`] = "none";
  return vars;
}

/** The rule that sets the variables on the page root (`root`, a selector). Empty when nothing differs. */
export function skeletonFitCss(root: string, vars: SkeletonFitVars): string {
  const body = Object.entries(vars)
    .map(([name, value]) => `${name}:${value}`)
    .join(";");
  return body ? `${root}{${body}}` : "";
}

/**
 * What a fit's rule targets: the page root (`root`), once the fit's own `<style id="<id>">` has left
 * React's hidden block (`<div hidden id="S:…">`). A saved page carries the `<style>` inline, so the
 * rule matches from the first paint. On a first visit with no saved page the `<style>` streams in the
 * hidden block until React reveals it, batched with the regions it sizes; a `<style>` applies where
 * it is parsed, so a rule on the root alone resized skeletons on screen just before the content replaced
 * them (the blog post: CLS up to 0.28 on a preview). Keyed by the hole's id, so neither another
 * `<style>` nor another fit already in place makes it match early, wherever the hole sits (before the
 * root, inside it, beside an ancestor). The `:has()` only switches away from the default skeletons:
 * a browser without it drops the rule and shows the defaults (page playbook §5).
 */
export function fitRoot(root: string, id: string): string {
  return `html:not(:has([hidden] #${id})) ${root}`;
}

/** The fit's `<style>` as React sends it (what `SKELETON_FIT_INLINE_LIMIT` bounds): `""` when nothing differs. */
export function fitStyleHtml(root: string, id: string, vars: SkeletonFitVars): string {
  const css = skeletonFitCss(fitRoot(root, id), vars);
  return css ? `<style id="${id}">${css}</style>` : "";
}

/** `fitStyleHtml`'s size in bytes. */
export const fitStyleBytes = (root: string, id: string, vars: SkeletonFitVars) => new TextEncoder().encode(fitStyleHtml(root, id, vars)).length;

/**
 * A fit too large for one `<style>` under the limit, spread over one hole per id in `ids`, in order:
 * each part takes variables while its `<style>` stays under `SKELETON_FIT_INLINE_LIMIT`; whatever is
 * left goes in the last part (the page's busiest-fit test catches that). Each part is its own boundary.
 */
export function chunkFitVars(root: string, vars: SkeletonFitVars, ids: readonly string[]): SkeletonFitVars[] {
  const chunks: SkeletonFitVars[] = [{}];
  for (const [name, value] of Object.entries(vars)) {
    const current = chunks[chunks.length - 1];
    const id = ids[chunks.length - 1];
    if (fitStyleBytes(root, id, { ...current, [name]: value }) >= SKELETON_FIT_INLINE_LIMIT && Object.keys(current).length > 0 && chunks.length < ids.length) {
      chunks.push({ [name]: value });
    } else current[name] = value;
  }
  return chunks;
}

/**
 * The fit hole's output: the `<style id>` whose rule applies once it is in place (`fitRoot`), or
 * nothing when the entity matches the defaults. `id` is the hole's own, unique on the page.
 */
export function SkeletonFitStyle({ root, id, vars }: { root: string; id: string; vars: SkeletonFitVars }) {
  const css = skeletonFitCss(fitRoot(root, id), vars);
  return css ? createElement("style", { id }, css) : null;
}
