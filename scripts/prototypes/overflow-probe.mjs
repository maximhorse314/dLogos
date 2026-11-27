/**
 * The horizontal-overflow check for the speaker endgame verifier (verify-speaker-endgame.mjs).
 *
 * The page root clips horizontally (overflow-x: clip) and the hero hides its overflow, so the
 * document never grows wider than the screen and a check on its scrollWidth passes whatever the
 * content does. This one measures the content instead: the orbit's plates, every visible element and
 * every run of text on the page must sit inside the page's column. Text is measured on its own
 * because a line that cannot wrap runs past its block without making the block any wider: a long
 * show name overflows as text, not as a box. Two things take content past an edge on purpose and
 * are let through: a scroller (the conversations rail), which the reader can scroll, and a line cut
 * short with an ellipsis, which says it was cut. Any other clip, the page root's, the hero's or a
 * card's, is exactly how an overflow hides, so it never counts. Decoration (aria-hidden: the hero's
 * grid and light, the orbit's plane) may bleed.
 */

/** Runs in the page: what reaches past either edge of the page's column, outermost first, described. */
export function overflowProbe() {
  const page = document.querySelector("main[data-speaker]");
  if (!page) return ["no speaker page on screen"];
  const column = page.getBoundingClientRect();
  const crossesRight = (r) => r.right > column.right + 1;
  const crossesLeft = (r) => r.left < column.left - 1;
  // Whether a box between `start` (inclusive) and the page root scrolls, or ends the line with an ellipsis.
  const held = (start) => {
    for (let a = start; a && a !== page; a = a.parentElement) {
      const style = getComputedStyle(a);
      if (style.overflowX === "auto" || style.overflowX === "scroll") return true;
      if (style.textOverflow === "ellipsis" && style.overflowX !== "visible") return true;
    }
    return false;
  };
  const candidates = [
    ...page.querySelectorAll("[data-orbit-spin] > span"),
    ...[...page.querySelectorAll("*")].filter((el) => !el.closest("[aria-hidden=\"true\"]")),
  ];
  const crosses = (r) => r.width > 0 && r.height > 0 && (crossesRight(r) || crossesLeft(r));
  const out = new Map();
  for (const el of candidates) {
    if (getComputedStyle(el).visibility === "hidden") continue;
    const box = el.getBoundingClientRect();
    if (crosses(box) && !held(el.parentElement)) out.set(el, box);
    for (const node of el.childNodes) {
      if (node.nodeType !== Node.TEXT_NODE || !node.textContent.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const text = range.getBoundingClientRect();
      if (crosses(text) && !held(el)) out.set(el, text);
    }
  }
  return [...out]
    .filter(([el]) => !out.has(el.parentElement))
    .map(([el, r]) => {
      const text = (el.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 48);
      return `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""} "${text}" at ${Math.round(r.left)}..${Math.round(r.right)} of ${Math.round(column.left)}..${Math.round(column.right)}`;
    });
}

/**
 * A phone-width page built like the speaker pages that overflows on purpose. Two lines run past the
 * screen and must be found: one hidden by the root's clip, one by a card's. Three things also cross
 * the edge and must not be: a title cut short with an ellipsis, a rail inside its own scroller, and
 * an aria-hidden decoration. Meanwhile the document reports no overflow at all.
 */
export const OVERFLOW_FIXTURE = `<!doctype html>
<html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>
  body { margin: 0; font: 16px/1.4 sans-serif; }
  main { display: block; overflow-x: clip; }
  .hero { overflow: hidden; }
  .rail { overflow-x: auto; }
  .card { overflow: hidden; margin: 0 16px; }
  .ellipsis { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
</style></head><body><main data-speaker="fixture">
  <section id="overview" class="hero"><div><h1 id="speaker-name">A Speaker</h1></div>
    <nav aria-label="At a glance"><a href="#conversations">10 appearances</a></nav></section>
  <section id="conversations"><div data-section-body style="position: relative">
    <p style="white-space: nowrap">A show title long enough to run past the right edge of a phone screen and keep on going</p>
    <div class="card"><p style="white-space: nowrap">A guest name inside a card that clips it, long enough to run past the screen</p></div>
    <div class="card"><p class="ellipsis">An episode title cut short on purpose with an ellipsis, however long it runs on</p></div>
    <div class="rail"><div style="width: 900px">A rail of cards wider than the screen, held by its own scroller</div></div>
    <div aria-hidden="true" style="position: absolute; left: -200px; width: 1200px; height: 10px"></div>
  </div></section>
</main></body></html>`;
