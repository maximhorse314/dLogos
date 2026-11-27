// THE DASHBOARD'S SKELETON FIT on real dashboards (`app/(app)/home/_lib/skeletonFit.ts`): for Maya, the
// rich fan and the empty fan (`_homeFixture.ts`), the fit the board and the band stream beside their
// content, from the same models the regions render. The rich fan is the busiest case the demo build
// cannot show (its rows live only in this fixture): its fit's rules follow the geometry rules (one
// skeleton row per next action, card and episode; each wrapped label's lines from `textFit`; nothing for
// the updates panel, a fixed frame of its own), and every fit stays under the 500 B a `<style>` may weigh
// before React outlines it. `npm run test:pglite`.
import { before, test } from "node:test";
import assert from "node:assert/strict";
import type { Db } from "@/db/client";
import { getDemoDb } from "@/db/demo";
import { lineCount } from "@/app/_shared/lib/textFit";
import { seedHomeFans, type HomeFan } from "./_homeFixture";
import { installServerRender } from "./_render";

process.env.DEMO_MODE = "1";

type Model = typeof import("@/app/(app)/home/_lib/model");
type Fit = typeof import("@/app/(app)/home/_lib/skeletonFit");
type Logic = typeof import("@/app/(app)/home/_components/dashboard/lib/fanLogic");

const CLASSES = { act: "act", card: "card", ep: "ep" };
let fans: { maya: HomeFan; rich: HomeFan; empty: HomeFan };
let model: Model;
let fit: Fit;
let logic: Logic;

before(async () => {
  const db: Db = await getDemoDb();
  fans = await seedHomeFans(db);
  installServerRender();
  model = require("@/app/(app)/home/_lib/model");
  fit = require("@/app/(app)/home/_lib/skeletonFit");
  logic = require("@/app/(app)/home/_components/dashboard/lib/fanLogic");
});

async function fits(fan: HomeFan) {
  const board = await model.boardModel(fan.profileId, fan.email, null);
  const updates = await model.boardUpdates(fan.profileId, fan.email, null);
  const band = await model.suggestionsModel(fan.profileId, fan.email, null);
  const boardFit = fit.boardFit({ ...board, pledgingUi: true }, CLASSES);
  const bandFit = fit.bandFit(band.suggestions);
  return { board, updates, band, boardFit, bandFit, css: { board: fit.homeFitCss(boardFit), band: fit.homeFitCss(bandFit) } };
}

const shownRule = (rules: string[], cls: string) => rules.find((r) => r.includes(`.${cls}:nth-child(`));
/** How many of a list the skeleton shows: the fit's rule, else the default. */
function shown(rules: string[], cls: string, byDefault: number): number {
  const rule = shownRule(rules, cls);
  if (!rule) return byDefault;
  const more = /nth-child\(-n\+(\d+)\)/.exec(rule);
  if (more) return Number(more[1]);
  return Number(/nth-child\(n\+(\d+)\)/.exec(rule)![1]) - 1;
}

test("the rich fan: one skeleton row per next action, card and episode; nothing for the updates; wrapped lines from textFit; under 500 B", async () => {
  const { board, updates, band, boardFit, bandFit, css } = await fits(fans.rich);
  const d = fit.HOME_SKELETON_DEFAULTS;
  const actions = logic.buildNextActions(board.campaigns, board.episodes, true);
  assert.equal(shown(boardFit.rules, "act", d.actions), actions.length, "next actions");
  assert.ok(!boardFit.rules.some((r) => r.includes("upd")) && !Object.keys(boardFit.vars).some((v) => /^--(u\d|hb-upd)/.test(v)), "the updates panel needs no fit (a fixed frame)");
  assert.equal(shown(boardFit.rules, "card", d.cards), Math.min(12, board.campaigns.length), "cards");
  assert.equal(boardFit.vars["--hb-ep"], "block", "the episodes shelf shows");
  assert.equal(shown(boardFit.rules, "ep", d.episodes), board.episodes.length, "episodes");
  assert.ok(board.episodes.length > 0 && updates.length > 0 && board.campaigns.length > 2, "the busy case has every list");
  // Each wrapped label: its line count at the phone's width, set only where it is not one line.
  actions.forEach((a, i) => {
    const n = lineCount(a.label, fit.FIT_WIDTH.actionLabel, { face: "author", weight: 600, size: 15 });
    assert.equal(boardFit.vars[`--a${i + 1}`] ?? 1, n, `next action ${i + 1}: ${n} lines`);
  });
  board.campaigns.slice(0, 12).forEach((c, i) => {
    const n = lineCount(c.guestName, fit.FIT_WIDTH.boardCard.m, { face: "author", weight: 550, size: 17 });
    assert.equal(boardFit.vars[`--c${i + 1}nm`] ?? 1, n, `card ${i + 1}'s name on a phone: ${n} lines`);
  });
  assert.equal(boardFit.vars["--hb-fit"], "visible", "the board shows its fitted skeletons and the band's");
  assert.ok(band.suggestions.length > 0 && bandFit.vars["--hb-bd"] === undefined, "the band shows");
  for (const [name, text] of Object.entries(css)) {
    const bytes = fit.fitBytes(text);
    console.info(`[fit] rich ${name}: ${bytes} B  ${text}`);
    assert.ok(bytes < 500, `the rich fan's ${name} fit is ${bytes} B, under 500`);
  }
});

test("Maya (the reference) needs almost nothing; the empty fan swaps the variant", async () => {
  const maya = await fits(fans.maya);
  console.info(`[fit] maya board: ${fit.fitBytes(maya.css.board)} B  ${maya.css.board}`);
  console.info(`[fit] maya band: ${fit.fitBytes(maya.css.band)} B  ${maya.css.band}`);
  const empty = await fits(fans.empty);
  assert.deepEqual(empty.boardFit.vars, { "--hb-fit": "visible", "--hb-full": "none", "--hb-empty": "flex", "--hb-stats": "none", ...(empty.boardFit.vars["--hb-tm"] ? { "--hb-tm": empty.boardFit.vars["--hb-tm"] } : {}) });
  assert.deepEqual(empty.boardFit.rules, []);
});
