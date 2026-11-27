// Central id map for demo fixtures. Ids must be REAL uuid-shaped strings
// because API routes zod-validate them with .uuid() - readable ids like
// "pod-jre" would 400 the moment a client hook echoes one back. The tail
// digits encode the entity (0001 = first podcast, 01xx = profiles, 02xx =
// signatures, ...) so cross-references stay greppable.
export const IDS = {
  // podcasts
  podcastJre: "d3000000-0000-4000-8000-000000000001",
  podcastAcquired: "d3000000-0000-4000-8000-000000000002",
  // The next 6 exist so OnboardingFlow's "pick at least 3 podcasts" step has
  // enough rows to pick from (mocks/demo/fixtures/podcasts.ts comment).
  podcastLexFridman: "d3000000-0000-4000-8000-000000000003",
  podcastAllIn: "d3000000-0000-4000-8000-000000000004",
  podcastHubermanLab: "d3000000-0000-4000-8000-000000000005",
  podcastSmartless: "d3000000-0000-4000-8000-000000000006",
  podcastCallHerDaddy: "d3000000-0000-4000-8000-000000000007",
  podcastBankless: "d3000000-0000-4000-8000-000000000008",
  // The event pages' show (constants/podcastEvents.ts, at its first slug) and its manager (fixtures/events.ts).
  podcastBeyondTomorrow: "d3000000-0000-4000-8000-000000000009",
  managerBeyondTomorrow: "d3000000-0000-4000-8000-000000000a01",

  // nominee / host profiles (profile_type "reserved")
  profCarmack: "d3000000-0000-4000-8000-000000000101",
  profAltman: "d3000000-0000-4000-8000-000000000102",
  profRogan: "d3000000-0000-4000-8000-000000000103",
  profJensen: "d3000000-0000-4000-8000-000000000104",
  // The next 6 all carry an x_handle so OnboardingFlow's "pick at least 3
  // speakers" step (get_user_list filters on profile_type=reserved AND
  // x_handle - mocks/demo/supabase/rpcs/speakers.ts:13) has enough rows.
  profVitalik: "d3000000-0000-4000-8000-000000000105",
  profPeterson: "d3000000-0000-4000-8000-000000000106",
  profCuban: "d3000000-0000-4000-8000-000000000107",
  profObama: "d3000000-0000-4000-8000-000000000108",
  profLebron: "d3000000-0000-4000-8000-000000000109",
  profTyson: "d3000000-0000-4000-8000-000000000118",
  // dLogos' own system profile (@dlogosxyz): what admin writes and AI-seeded rows are attributed to.
  profDlogos: "d3000000-0000-4000-8000-000000000119",

  // voter profiles (profile_type "user")
  voterMaya: "d3000000-0000-4000-8000-000000000110",
  voterDev: "d3000000-0000-4000-8000-000000000111",
  voterSofia: "d3000000-0000-4000-8000-000000000112",
  voterTom: "d3000000-0000-4000-8000-000000000113",
  voterAisha: "d3000000-0000-4000-8000-000000000114",
  voterLiam: "d3000000-0000-4000-8000-000000000115",
  voterNina: "d3000000-0000-4000-8000-000000000116",
  voterMarcus: "d3000000-0000-4000-8000-000000000117",
  // catalysts (fixtures/catalystShowcase.ts): one invited, one championing
  catalystNora: "d3000000-0000-4000-8000-000000000127",
  catalystEllis: "d3000000-0000-4000-8000-000000000120",
  // voters who came through Ellis's link, with photos for the card's face row
  fanDaniel: "d3000000-0000-4000-8000-000000000121",
  fanClara: "d3000000-0000-4000-8000-000000000122",
  fanMartin: "d3000000-0000-4000-8000-000000000123",
  fanLea: "d3000000-0000-4000-8000-000000000124",
  fanJonas: "d3000000-0000-4000-8000-000000000125",
  fanIris: "d3000000-0000-4000-8000-000000000126",
  // podcast_hosts rows (09xx)
  podcastHostJreRogan: "d3000000-0000-4000-8000-000000000901",
  // verified organizations: the pledge showcase's three causes (10xx)
  orgStJude: "d3000000-0000-4000-8000-000000001001",
  orgEff: "d3000000-0000-4000-8000-000000001002",
  orgKhanAcademy: "d3000000-0000-4000-8000-000000001003",
} as const;

/** Deterministic uuid for the Nth row of a numbered fixture family. */
export function seqId(family: number, n: number): string {
  const fam = String(family).padStart(4, "0");
  const seq = String(n).padStart(12, "0");
  return `d3000000-${fam}-4000-8000-${seq}`;
}
