// Demo Spin research: the admin hub's "add Spin pairings" round without Claude or
// production lookups. services/spin/generate.ts calls this instead of
// `runLaneBatch` in demo mode, so the hub's loading and result states can be
// walked with no key and no outbound request. Pairs pool people and shows that
// already share the lane and have no card yet; plausible, not researched.
import type { BatchResult, PoolSnapshot } from "@/services/spin/research/generate";
import type { SpinLane } from "@/lib/spin/types";

/** Long enough to see the round's loading state, short enough to walk. */
const DEMO_DELAY_MS = 2500;

export async function demoLaneBatch(pool: PoolSnapshot, lane: SpinLane, count: number): Promise<BatchResult> {
  await new Promise((r) => setTimeout(r, DEMO_DELAY_MS));
  const taken = new Set(pool.cards.map((c) => `${c.speakerKey}|${c.showKey}`));
  const shows = pool.shows.filter((s) => s.lanes?.includes(lane));
  const people = pool.speakers.filter((s) => s.lanes?.includes(lane));
  const result: BatchResult = { speakers: [], cards: [], dropped: [], usage: { inputTokens: 0, outputTokens: 0, searches: 0 } };
  const now = new Date().toISOString();
  for (const person of people) {
    if (result.cards.length >= Math.ceil(count / 2)) break;
    const show = shows.find((s) => !taken.has(`${person.key}|${s.key}`));
    if (!show) {
      result.dropped.push({ name: person.name, showKey: "-", reason: "already paired with every show in the lane" });
      continue;
    }
    taken.add(`${person.key}|${show.key}`);
    result.speakers.push(person);
    result.cards.push({
      speakerKey: person.key,
      showKey: show.key,
      verdict: "great_pick",
      headline: `${person.name} on ${show.name}`,
      line: "A demo pairing: written without research, for walking the admin hub.",
      sources: [{ publisher: "dLogos demo", title: "Demo pairing", url: "https://dlogos.xyz/spin" }],
      existing: null,
      lane,
      origin: "researched",
      promptVersion: "demo",
      createdAt: now,
    });
  }
  return result;
}
