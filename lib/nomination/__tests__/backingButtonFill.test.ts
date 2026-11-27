import fs from "fs";
import path from "path";
import { BACKING_FILL_BOOST, BACKING_FILL_PLEDGE, BACKING_FILL_PLEDGE_HERO } from "../backingButtonFill";

const css = fs.readFileSync(path.join(process.cwd(), "styles/global.css"), "utf8");

it("paints every Pledge button with the one gold material", () => {
  expect(BACKING_FILL_PLEDGE.split(" ")).toContain("pledge-gold");
  expect(BACKING_FILL_PLEDGE).not.toMatch(/bg-\[#/);
});

it("gives the section's button the same gold plus its glow", () => {
  expect(BACKING_FILL_PLEDGE_HERO.startsWith(BACKING_FILL_PLEDGE)).toBe(true);
  expect(BACKING_FILL_PLEDGE_HERO.split(" ")).toContain("pledge-gold-glow");
});

it("keeps pledge and boost apart", () => {
  expect(BACKING_FILL_BOOST).not.toContain("pledge-gold");
});

it("defines the gold as plain CSS no content set can purge, with motion off on request", () => {
  expect(css).toMatch(/\n\.pledge-gold \{/);
  expect(css).toMatch(/\.pledge-gold\.pledge-gold-glow \{/);
  expect(css).toMatch(/@keyframes pledge-gold-sheen/);
  const reduced = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)", css.indexOf("\n.pledge-gold {")));
  expect(reduced).toMatch(/\.pledge-gold-glow::after\s*\{\s*display: none;/);
});
