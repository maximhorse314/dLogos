/**
 * Verifies the speaker endgame prototype against a running PRODUCTION build (spec §8;
 * docs/archive/superpowers/plans/2026-10-06-speaker-endgame-prototype.md, Task 15). A dev server cannot
 * stand in: it neither minifies nor bundles the way production does (gotcha g115).
 * Usage, from the worktree root, with `next start` on BASE:
 *   BASE=http://localhost:3266 OUT=<dir> node scripts/prototypes/verify-speaker-endgame.mjs
 * Prints one line per check, then a total; exits 1 if any check failed. Screenshots land in OUT.
 */
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import jwt from "jsonwebtoken";
import { chromium } from "playwright";
import { OVERFLOW_FIXTURE, overflowProbe } from "./overflow-probe.mjs";

const BASE = process.env.BASE ?? "http://localhost:3266";
const OUT = process.env.OUT ?? path.join(process.cwd(), ".next-endgame-shots");
const HOST = new URL(BASE).host;
const SPEAKERS = ["hassabis", "mamdani", "lebron", "musk"];
const SECTIONS = ["conversations", "intelligence", "requested", "topics", "causes", "fans", "live"];
const VIEWPORTS = [
  { name: "1440", width: 1440, height: 900 },
  { name: "390", width: 390, height: 844 },
];
const BACKGROUND = { light: "rgb(251, 246, 240)", dark: "rgb(14, 11, 22)" };

mkdirSync(OUT, { recursive: true });

const results = [];
function check(label, ok, detail = "") {
  results.push(ok);
  console.log(`${ok ? "PASS" : "FAIL"} ${label}${detail && !ok ? `: ${detail}` : ""}`);
}

/** The identity cookie's secret, read from .env.local and never printed (gotcha g35). */
function cookieSecret() {
  const line = readFileSync(path.join(process.cwd(), ".env.local"), "utf8")
    .split("\n")
    .find((l) => l.startsWith("DLOGOS_USER_COOKIE_SECRET="));
  if (!line) throw new Error("DLOGOS_USER_COOKIE_SECRET is not in .env.local");
  return line
    .slice("DLOGOS_USER_COOKIE_SECRET=".length)
    .trim()
    .replace(/^["']|["']$/g, "");
}

async function newContext(browser, { theme, viewport, reducedMotion = "no-preference" }) {
  const context = await browser.newContext({ viewport: { width: viewport.width, height: viewport.height }, reducedMotion });
  context.setDefaultTimeout(90_000);
  const domain = new URL(BASE).hostname;
  const cookies = [{ name: "site-access", value: "granted", domain, path: "/" }];
  if (theme === "dark") {
    // Dark exists only for a signed-in visitor (gotchas g137, g170): the shell verifies this JWT.
    // The profile does not exist, which the shell's viewer read treats as an empty viewer.
    const token = jwt.sign(
      { profile_id: "00000000-0000-4000-8000-000000000001", email: "endgame-verify@example.com", x_handle: null },
      cookieSecret(),
      { expiresIn: 3600 },
    );
    cookies.push({ name: "dlogos_user", value: token, domain, path: "/" });
    await context.addInitScript(() => window.localStorage.setItem("theme", "dark"));
  }
  await context.addCookies(cookies);
  return context;
}

/**
 * Page errors, failed images, and images fetched from anywhere but our own host. Every image on these
 * pages renders through AvatarPhoto (next/image, optimized), so even a trusted-CDN source that
 * resolveAvatarSrc passes through unproxied arrives via /_next/image on our host. A request to another
 * host therefore means a raw external <img> slipped in. Only the speaker pages assert this: they hold
 * no iframes until a click.
 */
function watch(page) {
  const seen = { errors: [], broken: [], unproxied: [] };
  page.on("pageerror", (error) => seen.errors.push(error.message));
  page.on("response", (response) => {
    if (response.request().resourceType() !== "image") return;
    const url = response.url();
    if (url.startsWith("data:")) return;
    if (response.status() >= 400) seen.broken.push(`${response.status()} ${url}`);
    if (new URL(url).host !== HOST) seen.unproxied.push(url);
  });
  return seen;
}

async function waitForSections(page) {
  for (const id of SECTIONS) await page.waitForSelector(`#${id} [data-section-body]`);
}

/** Top to bottom so lazy images load, then back to the top. */
async function scrollThrough(page) {
  await page.evaluate(async () => {
    const step = Math.max(400, Math.floor(window.innerHeight * 0.8));
    for (let y = 0; y < document.documentElement.scrollHeight; y += step) {
      window.scrollTo(0, y);
      await new Promise((resolve) => setTimeout(resolve, 120));
    }
    window.scrollTo(0, 0);
  });
  await page.waitForTimeout(800);
}

/**
 * The overflow probe must be able to fail: on a page that overflows on purpose it finds the two lines
 * the clips hide, and passes the ellipsis, the scroller and the decoration, while the document's own
 * width shows nothing at all (the reason the probe exists).
 */
async function overflowCanary(browser) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await page.setContent(OVERFLOW_FIXTURE);
  const found = await page.evaluate(overflowProbe);
  const documentOverflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  const ok =
    found.length === 2 &&
    found.some((f) => f.startsWith("p \"A show title")) &&
    found.some((f) => f.startsWith("p \"A guest name")) &&
    documentOverflow <= 1;
  check("the overflow check catches lines the clips hide, which the document's width never shows", ok, `${found.join(" | ")}; document ${documentOverflow}px`);
  await context.close();
}

async function speakerPage(browser, { theme, viewport, key }) {
  const tag = `${theme} ${viewport.name} ${key}`;
  const context = await newContext(browser, { theme, viewport });
  const page = await context.newPage();
  const seen = watch(page);
  const response = await page.goto(`${BASE}/prototypes/speakers/${key}?stream=off`, { waitUntil: "domcontentloaded" });
  check(`${tag}: status 200`, response?.status() === 200, String(response?.status()));
  await waitForSections(page);
  await scrollThrough(page);
  const facts = await page.evaluate(() => {
    const root = document.documentElement;
    const ld = [...document.querySelectorAll("script[type=\"application/ld+json\"]")].map((el) => el.textContent ?? "");
    let ldParses = ld.length > 0;
    for (const text of ld) {
      try {
        JSON.parse(text);
      } catch {
        ldParses = false;
      }
    }
    const mark = document.querySelector("[data-prototype-mark]")?.getBoundingClientRect();
    return {
      h1: document.querySelectorAll("h1").length,
      ldParses,
      ldProfile: ld.some((text) => text.includes("\"ProfilePage\"")),
      robots: document.querySelector("meta[name=\"robots\"]")?.getAttribute("content") ?? "",
      mark: Boolean(mark && mark.width > 0 && mark.top >= 0 && mark.top < 240),
      dark: root.classList.contains("dark"),
      background: getComputedStyle(document.querySelector("main")).backgroundColor,
    };
  });
  check(`${tag}: one h1`, facts.h1 === 1, String(facts.h1));
  // Element by element and line by line: the root clips, so the document's own width never shows an overflow.
  const crossing = await page.evaluate(overflowProbe);
  check(`${tag}: nothing reaches past the page's edges`, crossing.length === 0, crossing.slice(0, 4).join(" | "));
  check(`${tag}: JSON-LD parses`, facts.ldParses && facts.ldProfile);
  check(`${tag}: robots noindex`, facts.robots.includes("noindex"), facts.robots);
  check(`${tag}: Prototype mark in the hero`, facts.mark);
  check(`${tag}: ${theme} theme`, facts.dark === (theme === "dark") && facts.background === BACKGROUND[theme], `${facts.dark} ${facts.background}`);
  check(`${tag}: zero page errors`, seen.errors.length === 0, seen.errors.join(" | "));
  // The site footer (its nomination ticker and constellation) is shared chrome fed by the live
  // database, not this prototype: a rotted avatar there falls back to initials and is the footer's
  // data (staging's), so it is printed as a note instead of failing the prototype's own images.
  const chrome = await page.evaluate(() =>
    [...document.querySelectorAll("[class*=\"siteFooter-module\"] img, footer img")]
      .map((img) => `${img.getAttribute("src") ?? ""} ${img.getAttribute("srcset") ?? ""}`)
      .join("\n"),
  );
  const broken = seen.broken.filter((entry) => !chrome.includes(entry.slice(entry.indexOf(" ") + 1).replace(BASE, "")));
  for (const entry of seen.broken) if (!broken.includes(entry)) console.log(`NOTE ${tag}: a site footer image failed (shared chrome): ${entry}`);
  check(`${tag}: every image loaded`, broken.length === 0, broken.join(" | "));
  check(`${tag}: every image through our host`, seen.unproxied.length === 0, seen.unproxied.join(" | "));
  await page.screenshot({ path: path.join(OUT, `${theme}-${viewport.name}-${key}-hero.png`) });
  if (theme === "light" || viewport.name === "390") {
    await page.screenshot({ path: path.join(OUT, `${theme}-${viewport.name}-${key}-full.png`), fullPage: true });
  }
  await context.close();
}

async function streamingCheck(browser) {
  const context = await newContext(browser, { theme: "light", viewport: VIEWPORTS[0] });
  const page = await context.newPage();
  await page.goto(`${BASE}/prototypes/speakers/musk?stream=slow`, { waitUntil: "commit" });
  const skeleton = await page
    .waitForSelector("#intelligence [aria-busy='true']", { timeout: 5_000 })
    .then(() => true)
    .catch(() => false);
  check("stream=slow: the briefing's skeleton shows first", skeleton);
  await waitForSections(page);
  const left = await page.locator("main [aria-busy='true']").count();
  check("stream=slow: every skeleton gives way to its section", left === 0, `${left} left`);
  await context.close();
}

async function reducedMotionCheck(browser) {
  const context = await newContext(browser, { theme: "light", viewport: VIEWPORTS[0], reducedMotion: "reduce" });
  const page = await context.newPage();
  await page.goto(`${BASE}/prototypes/speakers/hassabis?stream=off`, { waitUntil: "domcontentloaded" });
  await waitForSections(page);
  await page.waitForTimeout(500);
  const state = await page.evaluate(() => ({
    faded: [...document.querySelectorAll("[data-section-body]")].filter((el) => getComputedStyle(el).opacity !== "1").length,
    orbit: getComputedStyle(document.querySelector("[data-orbit-spin]")).animationName,
  }));
  check("reduced motion: every section ends fully visible", state.faded === 0, `${state.faded} below opacity 1`);
  check("reduced motion: the orbit stands still", state.orbit === "none", state.orbit);
  await context.close();
}

async function gateAndIndexChecks(browser) {
  const context = await newContext(browser, { theme: "light", viewport: VIEWPORTS[0] });
  const page = await context.newPage();
  const missing = await page.goto(`${BASE}/prototypes/speakers/obama`, { waitUntil: "domcontentloaded" });
  check("an unknown speaker is a real 404", missing?.status() === 404, String(missing?.status()));
  const seen = watch(page);
  const index = await page.goto(`${BASE}/prototypes/speakers`, { waitUntil: "domcontentloaded" });
  check("index: status 200", index?.status() === 200, String(index?.status()));
  const cards = await page.locator("main a[href^=\"/prototypes/speakers/\"]").count();
  check("index: four speaker cards", cards === 4, String(cards));
  const robots = (await page.locator("meta[name=\"robots\"]").getAttribute("content")) ?? "";
  check("index: robots noindex", robots.includes("noindex"), robots);
  check("index: Prototype mark", (await page.locator("[data-prototype-mark]").count()) === 1);
  check("index: zero page errors", seen.errors.length === 0, seen.errors.join(" | "));
  await page.screenshot({ path: path.join(OUT, "light-1440-index.png"), fullPage: true });
  await context.close();
}

async function interactionChecks(browser) {
  const context = await newContext(browser, { theme: "light", viewport: VIEWPORTS[0] });
  const page = await context.newPage();
  const seen = watch(page);
  await page.goto(`${BASE}/prototypes/speakers/hassabis?stream=off`, { waitUntil: "domcontentloaded" });
  await waitForSections(page);

  // Under "All", the newest eight until "Show all" is ticked. The CSS matches the inputs by
  // attribute: CSS Modules renames an #id selector, which once left this cap (and the filter) dead.
  const visibleEntries = () =>
    page.evaluate(() => [...document.querySelectorAll("#intelligence li[data-kind]")].filter((el) => getComputedStyle(el).display !== "none").length);
  const totalEntries = await page.locator("#intelligence li[data-kind]").count();
  const capped = await visibleEntries();
  await page.locator("#intelligence label[for='brief-more']").click();
  const revealed = await visibleEntries();
  check("the briefing shows the newest eight, and Show all reveals the rest", totalEntries > 8 && capped === 8 && revealed === totalEntries, `${capped}, then ${revealed} of ${totalEntries}`);

  // The briefing's CSS-only filter: one kind remains.
  const kind = await page.locator("#intelligence input[name='brief-filter']:not([value='all'])").first().getAttribute("value");
  await page.locator(`#intelligence label[for='brief-${kind}']`).click();
  const shown = await page.evaluate(() =>
    [...document.querySelectorAll("#intelligence [data-kind]")]
      .filter((el) => getComputedStyle(el).display !== "none")
      .map((el) => el.getAttribute("data-kind")),
  );
  check(`the briefing filter shows only ${kind}`, shown.length > 0 && shown.every((k) => k === kind), shown.join(","));

  // The live feed spends its queue only while it is on screen (each line arrives once), so a visitor
  // who scrolls down to it still sees lines come in. Here the briefing is in view, the feed is not.
  const newest = () => page.locator("#live [data-live-key]").first().getAttribute("data-live-key");
  const before = await newest();
  await page.waitForTimeout(7_000);
  const held = await newest();
  check("the live feed holds its lines while it is off screen", held === before, `${before} then ${held}`);
  await page.locator("#live").scrollIntoViewIfNeeded();
  await page.waitForTimeout(7_000);
  const after = await newest();
  check("the live feed brings in new lines once it is on screen", before !== after, `${before} then ${after}`);

  // Share opens the app's share sheet (the useShare chokepoint) and Escape closes it.
  await page.getByRole("button", { name: "Share", exact: true }).first().click();
  const sheet = page.getByRole("dialog", { name: "Share speaker" });
  check("Share opens the share sheet", await sheet.waitFor().then(() => true, () => false));
  await page.keyboard.press("Escape");
  await sheet.waitFor({ state: "detached" }).catch(() => {});
  check("Escape closes the share sheet", (await sheet.count()) === 0);

  // Asserted BEFORE the clip click: the YouTube player is a cross-origin iframe, and Playwright reports
  // an uncaught exception inside it as a pageerror of this page. Our own code is covered up to here.
  check("interactions: zero page errors", seen.errors.length === 0, seen.errors.join(" | "));

  // A clip's player loads on click, from youtube-nocookie. Only the iframe's src is asserted.
  await page.locator("#conversations button[aria-label^='Play: ']").first().click();
  const src = (await page.locator("#conversations iframe").first().getAttribute("src")) ?? "";
  check("a clip loads its player on click", src.startsWith("https://www.youtube-nocookie.com/embed/"), src || "no iframe");

  // A row's Vote opens the real flow with both the speaker and the show placed.
  const votes = page.locator("#requested a[aria-label^='Vote for ']");
  const hrefs = await votes.evaluateAll((links) => links.map((a) => a.getAttribute("href") ?? ""));
  check("every requested show's Vote names the pair", hrefs.length > 0 && hrefs.every((h) => h.includes("podcast=") && h.includes("guest=")), `${hrefs.length} links`);
  const label = (await votes.first().getAttribute("aria-label")) ?? "";
  const [, first = "", show = ""] = /^Vote for (.+?) on (.+)$/.exec(label) ?? [];
  const flow = await page.goto(`${BASE}${hrefs[0]}`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(1_500);
  const text = await page.locator("body").innerText();
  check("the nominate flow opens with the pair placed", flow?.status() === 200 && text.includes(first) && text.includes(show), `${first} on ${show}`);
  await page.screenshot({ path: path.join(OUT, "light-1440-vote-flow.png") });
  await context.close();
}

const browser = await chromium.launch();
try {
  await overflowCanary(browser);
  for (const theme of ["light", "dark"]) {
    for (const viewport of VIEWPORTS) {
      for (const key of SPEAKERS) await speakerPage(browser, { theme, viewport, key });
    }
  }
  await streamingCheck(browser);
  await reducedMotionCheck(browser);
  await gateAndIndexChecks(browser);
  await interactionChecks(browser);
} finally {
  await browser.close();
}

const failed = results.filter((ok) => !ok).length;
console.log(failed ? `${failed} of ${results.length} checks FAILED` : `ALL ${results.length} CHECKS PASSED`);
process.exit(failed ? 1 : 0);
