import { readFileSync } from "fs";
import { join } from "path";
import { PLEDGE_PROGRESS_COPY, pledgeProgressLines } from "../pledgeLogic";

const states = (lines: ReturnType<typeof pledgeProgressLines>) => lines.map((l) => `${l.phase}:${l.state}`);

describe("pledgeProgressLines", () => {
  it("shows nothing when no press is running", () => {
    expect(pledgeProgressLines(null, true)).toEqual([]);
  });

  it("runs card, vote, save, confirm in the island's order when the press casts the vote", () => {
    expect(states(pledgeProgressLines("card", true))).toEqual(["card:active", "vote:pending", "save:pending", "confirm:pending"]);
    expect(states(pledgeProgressLines("vote", true))).toEqual(["card:done", "vote:active", "save:pending", "confirm:pending"]);
    expect(states(pledgeProgressLines("save", true))).toEqual(["card:done", "vote:done", "save:active", "confirm:pending"]);
    expect(states(pledgeProgressLines("confirm", true))).toEqual(["card:done", "vote:done", "save:done", "confirm:active"]);
  });

  it("leaves the vote line out when the press does not cast a vote", () => {
    expect(states(pledgeProgressLines("save", false))).toEqual(["card:done", "save:active", "confirm:pending"]);
  });

  it("says the done sentence for finished lines and the doing sentence for the rest", () => {
    const lines = pledgeProgressLines("save", false);
    expect(lines.map((l) => l.label)).toEqual([
      PLEDGE_PROGRESS_COPY.card.done,
      PLEDGE_PROGRESS_COPY.save.active,
      PLEDGE_PROGRESS_COPY.confirm.active,
    ]);
  });

  it("keeps the copy plain: no em dashes, no trailing full stops", () => {
    for (const { active, done } of Object.values(PLEDGE_PROGRESS_COPY)) {
      for (const line of [active, done]) {
        expect(line).not.toMatch(/\u2014|\.$/);
      }
    }
  });
});

describe("the checklist's motion", () => {
  it("stops sliding and spinning under prefers-reduced-motion", () => {
    const css = readFileSync(join(process.cwd(), "app/(standalone)/nominate/_components/nominate.module.css"), "utf8");
    const block = css.slice(css.indexOf("Still for reduced motion: the ticks swap"));
    const media = block.slice(block.indexOf("@media (prefers-reduced-motion: reduce)"), block.indexOf("@media (prefers-reduced-motion: reduce)") + 300);
    expect(media).toMatch(/\.pledgeProgress \{\s*transition: none;/);
    expect(media).toMatch(/\.pledgeSpin \{\s*animation: none;/);
  });
});
