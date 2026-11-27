// Demo-mode full-flow verification: drives the demo journey through the App Router pages in
// headless chromium and asserts each step against the server's answer (the Server Action's
// envelope, a live count on the page, a demo API read). Exits non-zero on any failed step or any
// "unmocked" / "un-fixtured" / route-error-boundary / 5xx leak.
//
// Run against a server started with (docs/features/demo-mode/architecture.md, Runbook):
//   DEMO_MODE=1 NEXT_PUBLIC_DEMO_MODE=1 DEMO_STRICT=1 <the .env.demo.example values> npm run dev
// Then:
//   node mocks/demo/verify/full-flow.mjs            (DEMO_BASE_URL=http://localhost:<port> for another port)
//
// Screenshots land in mocks/demo/verify/shots/ (gitignored).
//
// Driver notes:
// - Votes, topic upvotes and the boost are Server Actions: a step reads the action's answer from
//   its response (a POST carrying a `next-action` header), not from a JSON route.
// - Totals are read from what a page renders (server HTML), never from a retired JSON route: the
//   vote count from the nomination page, the boost total from the boost step's board line.
// - The nomination page opens a welcome sheet on a first visit; "Look around first" closes it.
// - Sign-in is the demo's: an email code is any six digits, X is a canned OAuth (no redirect).
import { chromium } from "playwright";
import { mkdirSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";

const BASE = process.env.DEMO_BASE_URL || "http://localhost:3000";
const PAIR = "podcast=the-joe-rogan-experience&guest=john-carmack-d3a001";
const NOM_URL = `${BASE}/podcasts/the-joe-rogan-experience/guests/john-carmack-d3a001`;
const SHAPE_URL = `${BASE}/nominate/comment?entry=quick&${PAIR}&door=1`;
const BOOST_URL = `${BASE}/nominate/boost?entry=boost&${PAIR}`;
const SPARSE_URL = `${BASE}/podcasts/acquired/guests/jensen-huang-d3a004`;
const LONG = { timeout: 120000 };

const SHOTS = join(dirname(fileURLToPath(import.meta.url)), "shots");
mkdirSync(SHOTS, { recursive: true });

// ---------------------------------------------------------------------------
// harness
// ---------------------------------------------------------------------------
const results = [];
let leaks = [];

async function step(name, fn) {
  try {
    const detail = await fn();
    results.push({ name, ok: true, detail: detail ?? "" });
    console.log(`PASS  ${name}${detail ? `  (${detail})` : ""}`);
  } catch (e) {
    results.push({ name, ok: false, detail: String(e).slice(0, 200) });
    console.log(`FAIL  ${name}\n      ${process.env.DEMO_VERBOSE ? String(e) : String(e).slice(0, 300)}`);
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

/** The live vote count the nomination page renders ("N people want this"). */
async function pageVotes() {
  const html = await (await fetch(NOM_URL)).text();
  const m = html.match(/(\d+) people want this/);
  return m ? Number(m[1]) : null;
}
/**
 * The pair's paid boosts as the boost step renders them ("$X from N boosters so far.", the board
 * line read per request on the server). Null when the line is missing (no paid boost, or the read
 * failed): a step that expects boosts fails on it rather than reading it as zero.
 */
async function boostBoard() {
  const html = await (await fetch(BOOST_URL)).text();
  const m = html.match(/data-testid="boost-board-line"[^>]*>\s*\$([\d,]+(?:\.\d{1,2})?) from (\d+) boosters? so far/);
  return m ? { totalCents: Math.round(Number(m[1].replace(/,/g, "")) * 100), count: Number(m[2]) } : null;
}
const reset = async () =>
  (await (await fetch(`${BASE}/api/dev/reset`, { method: "POST" })).json()).success;

// ---------------------------------------------------------------------------
// browser
// ---------------------------------------------------------------------------
const browser = await chromium.launch();

async function newPage() {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1400 } });
  page.on("console", (m) => {
    const t = m.text();
    if (/unmocked|un-fixtured|error boundary/.test(t)) leaks.push(t.slice(0, 160));
  });
  page.on("response", (r) => {
    if (r.status() >= 500 && r.url().includes("/api/")) leaks.push(`api ${r.status()} ${r.url().replace(BASE, "")}`);
  });
  return page;
}

/**
 * The envelope a Server Action answered with: the last `{"success"…}` object in its flight response.
 * The action's reply is fetched through the test (`route.fetch`) and handed to the page whole: the
 * page cancels an action's RSC stream when it navigates right after reading the result (a step's
 * next screen, the onboarding `?auth=` param going on or off the URL), and a cancelled body cannot
 * be read back from the network, which left this waiting for a reply the app had already used.
 */
async function actionAnswer(page, run, match) {
  let found;
  const answered = new Promise((resolve) => (found = resolve));
  const intercept = async (route) => {
    const request = route.request();
    if (request.method() !== "POST" || !request.headers()["next-action"]) return route.fallback();
    const response = await route.fetch().catch(() => null);
    if (!response) return route.abort().catch(() => undefined);
    const text = await response.text();
    await route.fulfill({ response, body: text }).catch(() => undefined);
    if (match(text)) found(text);
  };
  let timer;
  const late = new Promise((_, reject) => (timer = setTimeout(() => reject(new Error(`no matching Server Action reply in ${LONG.timeout} ms`)), LONG.timeout)));
  await page.route("**/*", intercept);
  try {
    await run();
    const text = await Promise.race([answered, late]);
    const json = text.slice(text.lastIndexOf("{\"success\""));
    return JSON.parse(json.slice(0, json.lastIndexOf("}") + 1));
  } finally {
    clearTimeout(timer);
    late.catch(() => undefined);
    await page.unroute("**/*", intercept);
  }
}

async function openNomination(page) {
  await page.goto(NOM_URL, { waitUntil: "load", ...LONG });
  // A moment after load the page may open the welcome sheet (once per visitor) or, after a
  // sign-up, onboarding: close whichever opens.
  for (let i = 0; i < 2; i++) {
    const welcome = page.locator("[data-nomination-welcome]");
    const onboarding = page.getByRole("button", { name: "Exit onboarding" });
    const opened = await Promise.any([
      welcome.waitFor({ timeout: 15000 }).then(() => welcome),
      onboarding.waitFor({ timeout: 15000 }).then(() => onboarding),
    ]).catch(() => null);
    if (!opened) return;
    if (opened === welcome) await welcome.getByRole("button", { name: "Look around first" }).click();
    else await onboarding.click();
    await opened.waitFor({ state: "detached", ...LONG });
  }
}

// ---------------------------------------------------------------------------
// the flow
// ---------------------------------------------------------------------------
let baseline;
const page = await newPage();

await step("reset to fixture baseline", async () => {
  assert(await reset(), "reset failed");
  baseline = await pageVotes();
  assert(baseline > 0, `no baseline votes on the nomination page (got ${baseline})`);
  return `baseline=${baseline}`;
});

await step("rich nomination page renders", async () => {
  leaks = [];
  await openNomination(page);
  const html = await page.content();
  assert(html.includes("John Carmack"), "hero name missing");
  assert(/AGI timelines/.test(html), "topics missing");
  await page.screenshot({ path: join(SHOTS, "01-nomination.png"), fullPage: true });
});

await step("vote: Shape signs the fan in by email code and records the vote", async () => {
  await page.goto(SHAPE_URL, { waitUntil: "networkidle", ...LONG });
  await page.getByRole("tab", { name: "Write a comment" }).click();
  await page.locator("textarea").first().fill("Carmack on JRE would be an instant classic. Demo vote!");
  await page.getByRole("button", { name: /Add your voice/ }).click();
  await page.locator("#sign-in-email").fill("demo.visitor@example.com");
  await page.getByRole("button", { name: /Continue with email/ }).click();
  await page.locator("#sign-in-title", { hasText: "Check your email." }).waitFor(LONG);
  // The code signs the fan in and the vote action moves to Rally with the new signature (`sig=`):
  // the step reads the outcome from that URL and the page's count, not from the action's body.
  await page.keyboard.type("123456");
  await page.waitForURL(/\/nominate\/rally\?.*sig=/, LONG);
  await page.getByText("You have voted.").waitFor(LONG);
  await page.screenshot({ path: join(SHOTS, "02-rally.png") });
  const total = await pageVotes();
  assert(total === baseline + 1, `expected ${baseline + 1} on the page, got ${total}`);
  return `${baseline} -> ${total}`;
});

await step("dedup: a second vote on the pair is the already-voted answer", async () => {
  await page.goto(SHAPE_URL, { waitUntil: "networkidle", ...LONG });
  const vote = await actionAnswer(page, () => page.getByRole("button", { name: "Skip for now" }).click(), (t) => t.includes("signatureId"));
  assert(vote.success && vote.data?.alreadySigned === true, `expected alreadySigned, got ${JSON.stringify(vote.data)}`);
  await page.screenshot({ path: join(SHOTS, "03-already-voted.png") });
  const total = await pageVotes();
  assert(total === baseline + 1, `count moved unexpectedly: ${total}`);
});

await step("topic upvote: the page's action answers and the vote shows", async () => {
  await openNomination(page);
  const upvote = page.locator("#shape button[aria-label^=\"Upvote (\"]").first();
  await upvote.waitFor(LONG);
  const answer = await actionAnswer(page, () => upvote.click(), (t) => t.includes("\"success\""));
  assert(answer.success, `topic upvote: ${answer.message ?? answer.error}`);
  await page.locator("#shape button[aria-label^=\"Remove your upvote (\"]").first().waitFor(LONG);
});

await step("share: Copy link records a share", async () => {
  // The share chokepoint records a guest share through `recordShareAction` (services/shareLinks).
  const share = await actionAnswer(page, () => page.locator("button:visible", { hasText: /^Copy link/ }).first().click(), (t) => t.includes("\"recorded\""));
  assert(share.success && typeof share.data?.recorded === "boolean", `share: ${share.message ?? share.error}`);
  return `recorded ${share.data.recorded}`;
});

await step("boost: the step's checkout records a paid $25 boost", async () => {
  const before = await boostBoard();
  assert(before, "no boost board on the boost step before checkout (the fixture has paid boosts)");
  await page.goto(BOOST_URL, { waitUntil: "load", ...LONG });
  await page.locator("button:visible", { hasText: /^\$25$/ }).click();
  const checkout = await actionAnswer(
    page,
    () => page.locator("button:visible", { hasText: /Continue to payment/ }).click(),
    (t) => t.includes("clientSecret"),
  );
  assert(checkout.success && checkout.data?.boostId, `checkout: ${checkout.message ?? checkout.error}`);
  await page.getByText("Complete your boost.").waitFor(LONG);
  await page.screenshot({ path: join(SHOTS, "04-boost.png") });
  const after = await boostBoard();
  assert(after, "no boost board on the boost step after checkout");
  assert(after.totalCents === before.totalCents + 2500 && after.count === before.count + 1, `boost board ${JSON.stringify(before)} -> ${JSON.stringify(after)}`);
  return `${before.totalCents / 100} (${before.count}) -> ${after.totalCents / 100} (${after.count})`;
});

await step("sparse page holds up", async () => {
  await page.goto(SPARSE_URL, { waitUntil: "load", ...LONG });
  const html = await page.content();
  assert(html.includes("Jensen Huang"), "sparse nominee missing");
  await page.screenshot({ path: join(SHOTS, "05-sparse.png") });
});

// Sign-in with X in a fresh, signed-out page: the nav's Sign in -> Continue with X -> the demo's
// canned OAuth -> the real callback -> deep_login_x against the store.
await step("X sign-in: the canned OAuth signs a fan in", async () => {
  const fresh = await browser.newContext().then((c) => c.newPage());
  fresh.on("console", (m) => {
    if (/unmocked|un-fixtured|error boundary/.test(m.text())) leaks.push(m.text().slice(0, 160));
  });
  try {
    await openNomination(fresh);
    await fresh.locator("button:visible", { hasText: /^Sign in$/ }).first().click();
    await fresh.getByRole("button", { name: /Continue with X/ }).click();
    // The callback navigates: read the stored fan until it is there, across those navigations.
    let who = null;
    for (let i = 0; i < 60 && !who?.x_handle; i++) {
      await fresh.waitForTimeout(1000);
      who = await fresh.evaluate(() => JSON.parse(localStorage.getItem("userInfo") || "null")).catch(() => null);
    }
    await fresh.screenshot({ path: join(SHOTS, "06-x-login.png") });
    assert(who?.x_handle === "@demo_fan", `expected @demo_fan, got ${JSON.stringify(who)}`);
    return `signed in as ${who.x_handle}`;
  } finally {
    await fresh.context().close();
  }
});

await step("reset restores every surface", async () => {
  assert(await reset(), "reset failed");
  const total = await pageVotes();
  const boost = await boostBoard();
  assert(total === baseline, `votes ${total} != baseline ${baseline}`);
  assert(boost?.count === 2, `boosts not reset (${JSON.stringify(boost)})`);
  return "all baselines restored";
});

await browser.close();

// ---------------------------------------------------------------------------
// verdict
// ---------------------------------------------------------------------------
const failed = results.filter((r) => !r.ok);
console.log("\n==============================");
console.log(`steps: ${results.length - failed.length}/${results.length} passed`);
if (leaks.length > 0) {
  console.log("LEAKS (unmocked/un-fixtured/error boundary/5xx observed in browser):");
  [...new Set(leaks)].forEach((l) => console.log("  " + l));
}
if (failed.length > 0 || leaks.length > 0) {
  console.log("VERDICT: FAIL");
  process.exit(1);
}
console.log("VERDICT: PASS");
