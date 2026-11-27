import type { Side } from "./types";

const RED_GRADIENT = "linear-gradient(135deg, #fb7185, #e11d48, #9f1239)";
const BLUE_GRADIENT = "linear-gradient(135deg, #60a5fa, #2563eb, #1e3a8a)";

export function sideGradient(side: Side): string {
  return side === "A" ? RED_GRADIENT : BLUE_GRADIENT;
}

export function sideHexColor(side: Side): string {
  return side === "A" ? "#e11d48" : "#2563eb";
}

export function sideLabel(side: Side): "red" | "blue" {
  return side === "A" ? "red" : "blue";
}

export function splitPercent(potCentsA: number, potCentsB: number): { a: number; b: number } {
  const total = potCentsA + potCentsB;
  if (total <= 0) return { a: 50, b: 50 };
  const a = Math.round((potCentsA / total) * 100);
  return { a, b: 100 - a };
}

export function formatUsdFromCents(cents: number): string {
  const dollars = Math.round(cents / 100);
  return `$${dollars.toLocaleString("en-US")}`;
}

export interface EstimateReturnArgs {
  stakeUsd: number;
  pickedSide: Side;
  potUsdA: number;
  potUsdB: number;
  winnersPct: number; // 70 by default
}

/**
 * Estimate dollars a $stakeUsd backer would receive if their picked side wins.
 * Returns rounded integer dollars.
 *   - Stake is always returned to the backer.
 *   - On top: backer's share of (winnersPct% of the losing pot), pro-rata to their stake
 *     inside the (winning-pot + stake) total.
 */
export function estimateReturn(args: EstimateReturnArgs): number {
  const { stakeUsd, pickedSide, potUsdA, potUsdB, winnersPct } = args;
  const winningPot = pickedSide === "A" ? potUsdA : potUsdB;
  const losingPot = pickedSide === "A" ? potUsdB : potUsdA;
  if (losingPot <= 0) return stakeUsd;
  const winnersPool = losingPot * (winnersPct / 100);
  const proRata = (stakeUsd / (winningPot + stakeUsd)) * winnersPool;
  return Math.round(stakeUsd + proRata);
}
