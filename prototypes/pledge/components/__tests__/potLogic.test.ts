import {
  crossedMilestones,
  formatUsd,
  insertPledge,
  PLATFORM_FEE_RATE,
  receiptFor,
  resolveLadder,
} from "../potLogic";
import type { Backer, Milestone } from "../types";

const LADDER: Milestone[] = [
  { thresholdCents: 100_000, name: "Broadcast", unlock: "posted from dLogos channels" },
  { thresholdCents: 1_000_000, name: "Delivered", unlock: "offer to the show within 7 days" },
  { thresholdCents: 5_000_000, name: "Redelivered", unlock: "second delivery + report" },
  { thresholdCents: 10_000_000, name: "Undeniable", unlock: "press push" },
];

function backer(id: string, amountCents: number, pledgedAt: string): Backer {
  return { id, name: id, amountCents, pledgedAt };
}

describe("formatUsd", () => {
  it("renders whole dollars without cents", () => {
    expect(formatUsd(1_245_000)).toBe("$12,450");
  });

  it("pads cents only when the amount is not whole dollars", () => {
    expect(formatUsd(1_250)).toBe("$12.50");
  });

  it("compacts thousands for tight strips", () => {
    expect(formatUsd(10_450_000, { compact: true })).toBe("$104.5K");
    expect(formatUsd(2_500_000, { compact: true })).toBe("$25K");
    expect(formatUsd(75_00, { compact: true })).toBe("$75");
  });
});

describe("resolveLadder", () => {
  it("starts before the first rung with zero progress", () => {
    const pos = resolveLadder(0, LADDER);
    expect(pos.current).toBeNull();
    expect(pos.next?.name).toBe("Broadcast");
    expect(pos.progressPct).toBe(0);
  });

  it("measures progress within the current rung, not from zero", () => {
    // $27,150 sits between Delivered ($10K) and Redelivered ($50K):
    // (27150 - 10000) / (50000 - 10000) = 42.875 → 43
    const pos = resolveLadder(2_715_000, LADDER);
    expect(pos.current?.name).toBe("Delivered");
    expect(pos.next?.name).toBe("Redelivered");
    expect(pos.progressPct).toBe(43);
  });

  it("treats an exact threshold as crossed", () => {
    const pos = resolveLadder(100_000, LADDER);
    expect(pos.current?.name).toBe("Broadcast");
    expect(pos.next?.name).toBe("Delivered");
  });

  it("completes the ladder past the last rung", () => {
    const pos = resolveLadder(10_450_000, LADDER);
    expect(pos.current?.name).toBe("Undeniable");
    expect(pos.next).toBeNull();
    expect(pos.progressPct).toBe(100);
  });
});

describe("insertPledge", () => {
  const board = [
    backer("whale", 2_500_000, "2026-07-01"),
    backer("mid", 50_000, "2026-07-02"),
    backer("small", 2_500, "2026-07-03"),
  ];

  it("ranks by amount descending", () => {
    const { rank, backers } = insertPledge(board, backer("you", 100_000, "2026-07-29"));
    expect(rank).toBe(2);
    expect(backers.map((b) => b.id)).toEqual(["whale", "you", "mid", "small"]);
  });

  it("breaks ties in favour of the earlier pledge", () => {
    const { rank } = insertPledge(board, backer("you", 50_000, "2026-07-29"));
    expect(rank).toBe(3); // mid pledged the same amount first
  });

  it("does not mutate the input board", () => {
    const before = board.map((b) => b.id);
    insertPledge(board, backer("you", 9_999_900, "2026-07-29"));
    expect(board.map((b) => b.id)).toEqual(before);
  });
});

describe("crossedMilestones", () => {
  it("returns every rung the pledge pushed the pot across", () => {
    const crossed = crossedMilestones(90_000, 1_200_000, LADDER);
    expect(crossed.map((m) => m.name)).toEqual(["Broadcast", "Delivered"]);
  });

  it("returns nothing when no rung was crossed", () => {
    expect(crossedMilestones(150_000, 200_000, LADDER)).toEqual([]);
  });

  it("does not re-cross a rung the pot already passed", () => {
    expect(crossedMilestones(100_000, 150_000, LADDER)).toEqual([]);
  });
});

describe("receiptFor", () => {
  it("splits fee and released amounts, fee rounded to the cent", () => {
    const receipt = receiptFor(10_000, 3, 1_255_000, []);
    expect(receipt.feeCents).toBe(Math.round(10_000 * PLATFORM_FEE_RATE));
    expect(receipt.releasedCents).toBe(10_000 - receipt.feeCents);
    expect(receipt.releasedCents + receipt.feeCents).toBe(10_000);
  });
});
