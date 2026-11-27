/** @jest-environment node */
import { fitStyleBytes, SKELETON_FIT_INLINE_LIMIT } from "@/app/_shared/lib/skeletonFit";
import type { PanelFormResponse } from "@/services/podcasts/types";
import { responsesBodyFitVars } from "../responsesFit";
import { EVENT_FIT_ROOT, EVENT_RESPONSES_FIT_ID } from "../eventFit";

const row = (i: number, over: Partial<PanelFormResponse> = {}): PanelFormResponse =>
  ({
    id: `r${i}`,
    name: `Person ${i}`,
    email: `person${i}@example.com`,
    occupation: i % 2 ? "Founder" : null,
    involvement: i % 3 ? ["sponsor"] : [],
    question: `Question ${i}?`,
    questionFor: null,
    context: null,
    createdAt: "2026-10-01T10:00:00.000Z",
    ...over,
  }) as PanelFormResponse;

const px = (v: string | number) => parseFloat(String(v));
const heights = (vars: Record<string, string | number>) => ({ m: px(vars["--ev-rb-m"]), d: px(vars["--ev-rb-d"]) });

it("sizes the sign-in box: the border, padding, title, line and the button", () => {
  const { d } = heights(responsesBodyFitVars({ kind: "denied", showName: "Beyond", podcastName: "The Beyond Tomorrow Podcast", viewerEmail: null }));
  // 2 + 48 (border, padding) + 30 (title) + 8 + 22.5 (one line) + 16 + 48 (the button).
  expect(d).toBe(174.5);
});

it("a no-access box wraps its copy, and a narrow column is taller than a wide one", () => {
  const { m, d } = heights(responsesBodyFitVars({ kind: "denied", showName: "Beyond", podcastName: "The Beyond Tomorrow Podcast", viewerEmail: "someone.with.a.long.address@example.com" }));
  expect(m).toBeGreaterThan(d);
  expect(d).toBeGreaterThan(2 + 48 + 30 + 8 + 22.5);
});

it("the host's list grows with its rows, and the 'all' view (contact lines, chips) is taller than the questions", () => {
  const rows = Array.from({ length: 12 }, (_, i) => row(i, i === 3 ? { context: "More context\nand a second line", questionFor: "Dr. Roman Yampolskiy" } : {}));
  const few = heights(responsesBodyFitVars({ kind: "ok", rows: rows.slice(0, 2), view: "questions" }));
  const many = heights(responsesBodyFitVars({ kind: "ok", rows, view: "questions" }));
  const all = heights(responsesBodyFitVars({ kind: "ok", rows, view: "all" }));
  expect(many.d).toBeGreaterThan(few.d);
  expect(all.d).toBeGreaterThan(many.d);
  expect(all.m).toBeGreaterThan(all.d);
  const empty = heights(responsesBodyFitVars({ kind: "ok", rows: [], view: "questions" }));
  // Count line, tabs, the list's margin and the empty line.
  expect(empty.d).toBe(21 + 16 + 35 + 20 + 24 + 22.5);
});

it("every answer's fit is one small <style>, never outlined", () => {
  const rows = Array.from({ length: 1000 }, (_, i) => row(i, { context: "x ".repeat(200) }));
  expect(fitStyleBytes(EVENT_FIT_ROOT, EVENT_RESPONSES_FIT_ID, responsesBodyFitVars({ kind: "ok", rows, view: "all" }))).toBeLessThan(SKELETON_FIT_INLINE_LIMIT);
});
