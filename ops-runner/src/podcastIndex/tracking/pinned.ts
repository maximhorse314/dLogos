// ops-runner/src/podcastIndex/tracking/pinned.ts
// Ruling R5: the 10 shows backfilled at launch (last 30 days). They are always
// tracked in the realtime tier (reason 'manual'), whatever the ranking says.
// itunesId comes from `selectTracked.ts --resolve-pinned`: each is the Apple
// result whose title and artist match exactly (2026-10-07), awaiting a person's
// confirmation. Win-Win replaced Relentless (no clear match) on 2026-10-28.
export const PINNED_BACKFILL_SHOWS: ReadonlyArray<{ label: string; term: string; itunesId: number | null }> = [
  { label: "The Joe Rogan Experience", term: "The Joe Rogan Experience", itunesId: 360084272 },
  { label: "Call Her Daddy", term: "Call Her Daddy Alex Cooper", itunesId: 1418960261 },
  { label: "All-In", term: "All-In Chamath Jason Sacks Friedberg", itunesId: 1502871393 },
  { label: "Lex Fridman Podcast", term: "Lex Fridman Podcast", itunesId: 1434243584 },
  { label: "Dwarkesh Podcast", term: "Dwarkesh Podcast", itunesId: 1516093381 },
  { label: "Win-Win with Liv Boeree", term: "Win-Win Liv Boeree", itunesId: 1724791350 },
  { label: "Founders", term: "Founders David Senra", itunesId: 1141877104 },
  { label: "The PBD Podcast", term: "PBD Podcast Patrick Bet-David", itunesId: 1526697745 },
  { label: "Flagrant", term: "Flagrant Andrew Schulz", itunesId: 1288641267 },
  { label: "The Shawn Ryan Show", term: "Shawn Ryan Show", itunesId: 1492492083 },
];
