import { useCallback, useMemo, useState } from "react";
import { crossedMilestones, insertPledge, receiptFor, resolveLadder } from "./potLogic";
import type { Backer, PledgeReceipt, PledgerRole, PotData, PotSnapshot, UpdateEntry } from "./types";

/**
 * Client-side pot state machine. Seeds from one of data.ts's snapshots and
 * applies mock pledges on top: leaderboard insertion, milestone crossings,
 * a ledger entry per crossing. Nothing is written anywhere.
 */

export interface PotState {
  totalCents: number;
  backers: Backer[];
  updates: UpdateEntry[];
  /** The visitor's confirmed pledge this session, if any. */
  myReceipt: PledgeReceipt | null;
  ladder: ReturnType<typeof resolveLadder>;
  biggestPledgeCents: number;
  pledge: (amountCents: number, role?: PledgerRole) => PledgeReceipt;
}

const YOU_ID = "you";

export function usePot(data: PotData, snapshot: PotSnapshot): PotState {
  const [totalCents, setTotalCents] = useState(snapshot.totalCents);
  const [backers, setBackers] = useState<Backer[]>(snapshot.backers);
  const [updates, setUpdates] = useState<UpdateEntry[]>(snapshot.updates);
  const [myReceipt, setMyReceipt] = useState<PledgeReceipt | null>(null);

  const pledge = useCallback(
    (amountCents: number, role: PledgerRole = "fan"): PledgeReceipt => {
      const isFounding = backers.length === 0;
      const you: Backer = {
        id: YOU_ID,
        name: "You",
        amountCents: amountCents + (myReceipt?.amountCents ?? 0),
        pledgedAt: "2026-07-29",
        role,
        isYou: true,
        isFounder: isFounding,
      };
      const board = backers.filter((b) => b.id !== YOU_ID);
      const { backers: nextBackers, rank } = insertPledge(board, you);
      const newTotal = totalCents + amountCents;
      const crossed = crossedMilestones(totalCents, newTotal, data.milestones);
      const receipt = receiptFor(amountCents, rank, newTotal, crossed);

      setBackers(nextBackers);
      setTotalCents(newTotal);
      setMyReceipt(receipt);
      if (isFounding || crossed.length > 0) {
        setUpdates((prev) => [
          ...prev,
          ...(isFounding
            ? [
                {
                  id: "you-opened",
                  kind: "opened" as const,
                  dateLabel: "Today",
                  title: "Founding pledge: yours",
                  detail: "Your name starts the board.",
                },
              ]
            : []),
          ...crossed.map((m) => ({
            id: `you-${m.name}`,
            kind: "milestone" as const,
            dateLabel: "Today",
            title: `Crossed ${m.name === "Undeniable" ? "$100,000" : `$${(m.thresholdCents / 100).toLocaleString("en-US")}`}. ${m.name} unlocked`,
            detail: m.unlock,
          })),
        ]);
      }
      return receipt;
    },
    [backers, totalCents, myReceipt, data.milestones]
  );

  const ladder = useMemo(() => resolveLadder(totalCents, data.milestones), [totalCents, data.milestones]);
  const biggestPledgeCents = useMemo(
    () => backers.reduce((max, b) => Math.max(max, b.amountCents), 0),
    [backers]
  );

  return { totalCents, backers, updates, myReceipt, ladder, biggestPledgeCents, pledge };
}
