import { totalVotes } from "./derive";
import type { MockLayer, ResearchDossier } from "./schema";

function holders<T>(values: T[], best: T): number {
  return values.filter((v) => v === best).length;
}

/**
 * The mock layer's relationships, to itself and to the real dossier (spec §6). What can be
 * derived is derived in derive.ts; what cannot is asserted here. An empty list means sound.
 */
export function mockIntegrityIssues(research: ResearchDossier, mock: MockLayer): string[] {
  const issues: string[] = [];
  const showIds = new Set(mock.requested.map((s) => s.id));
  const fanIds = new Set(mock.fans.map((f) => f.id));
  const votes = totalVotes(mock);

  for (const show of mock.requested) {
    const weekly = show.weekly.reduce((n, v) => n + v, 0);
    if (weekly > show.votes) issues.push(`${show.id}: its 8-week series (${weekly}) exceeds its votes (${show.votes})`);
    for (const id of show.backerIds) if (!fanIds.has(id)) issues.push(`${show.id}: unknown backer ${id}`);
  }
  for (const topic of mock.topics) {
    if (topic.showId && !showIds.has(topic.showId)) issues.push(`${topic.id}: unknown show ${topic.showId}`);
  }
  for (const c of mock.campaigns) {
    if (c.causeIndex >= research.causes.length) issues.push(`${c.id}: no cause at index ${c.causeIndex}`);
    if (!showIds.has(c.showId)) issues.push(`${c.id}: unknown show ${c.showId}`);
    if (c.pledgedUsd >= c.goalUsd) issues.push(`${c.id}: pledged must stay under the goal`);
  }

  if (mock.fans.length > mock.fanCount) issues.push("more fans listed than the fan count");
  if (mock.fanCount > votes) {
    issues.push(`every fan casts at least one vote, so ${mock.fanCount} fans cannot cast only ${votes} votes`);
  }
  if (votes > mock.fanCount * mock.requested.length) issues.push("total votes exceed one vote per fan per show");
  const recruited = mock.fans.reduce((n, f) => n + f.recruited, 0);
  if (recruited > votes) issues.push("the listed fans brought more voters than there are votes");
  for (const fan of mock.fans) {
    if (fan.votes > mock.requested.length) issues.push(`${fan.id}: votes on more shows than exist`);
    if (fan.firstBackedAt > research.researchedAt) issues.push(`${fan.id}: backed after the snapshot date`);
  }

  const fans = mock.fans;
  const unique = (label: string, values: (number | string)[], best: number | string) => {
    if (holders(values, best) !== 1) issues.push(`exactly one fan should hold "${label}"`);
  };
  unique("Most voters brought", fans.map((f) => f.recruited), Math.max(...fans.map((f) => f.recruited)));
  unique("Top pledger", fans.map((f) => f.pledgedUsd), Math.max(...fans.map((f) => f.pledgedUsd)));
  unique("Most questions", fans.map((f) => f.questions), Math.max(...fans.map((f) => f.questions)));
  const dates = fans.map((f) => f.firstBackedAt);
  unique("Earliest backer", dates, [...dates].sort()[0]);

  mock.live.forEach((e, i) => {
    if (!fanIds.has(e.fanId)) issues.push(`${e.id}: unknown fan ${e.fanId}`);
    if (e.showId && !showIds.has(e.showId)) issues.push(`${e.id}: unknown show ${e.showId}`);
    if (i > 0 && e.minutesAgo < mock.live[i - 1].minutesAgo) issues.push(`${e.id}: the feed must be newest first`);
    if (e.kind === "vote" && !e.showId) issues.push(`${e.id}: a vote names its show`);
    if (e.kind === "pledge" && (!e.amountUsd || !e.showId)) issues.push(`${e.id}: a pledge names its amount and show`);
    if (e.kind === "question" && !e.text) issues.push(`${e.id}: a question carries its text`);
  });
  if (mock.clipShares.some((n, i) => i > 0 && n > mock.clipShares[i - 1])) issues.push("clip shares are listed highest first");

  const ids = [...mock.requested, ...mock.topics, ...mock.campaigns, ...mock.fans, ...mock.live].map((x) => x.id);
  for (const id of Array.from(new Set(ids.filter((id, i) => ids.indexOf(id) !== i)))) issues.push(`duplicate id ${id}`);
  return issues;
}
