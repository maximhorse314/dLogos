import { groundTakeaways } from "../jobs/breakdownHelpers";

const hms = new Set(["0:52:10", "1:15:51"]);
const CEILING = 3 * 3600 * 1000;

test("resolves at_hms to start_ms when grounded in candidate markers", () => {
  const out = groundTakeaways(
    [{ text: "Scaling laws are empirical.", tags: ["AI"], at_hms: "0:52:10" }],
    hms,
    CEILING
  );
  expect(out).toEqual([
    { text: "Scaling laws are empirical.", tags: ["AI"], start_ms: 3_130_000 },
  ]);
});

test("hallucinated / missing / out-of-range markers degrade to null, keeping the takeaway", () => {
  const out = groundTakeaways(
    [
      { text: "Ungrounded marker", at_hms: "0:11:11" },
      { text: "No marker at all" },
      { text: "Past the end", at_hms: "1:15:51" },
    ],
    new Set(["1:15:51"]),
    60_000 // 1-minute episode → 1:15:51 exceeds ceiling
  );
  expect(out.map((t) => t.start_ms)).toEqual([null, null, null]);
  expect(out).toHaveLength(3);
});

test("drops empty-text takeaways", () => {
  const out = groundTakeaways(
    [{ text: "  " }, { text: "Real one", at_hms: "0:52:10" }],
    hms,
    CEILING
  );
  expect(out).toHaveLength(1);
  expect(out[0].start_ms).toBe(3_130_000);
});
