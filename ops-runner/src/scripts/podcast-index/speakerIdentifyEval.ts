// ops-runner/src/scripts/podcast-index/speakerIdentifyEval.ts
// P3 gate (spec §11): runs the real web search and the context pick for every
// hand-checked same-name case. Nothing is created. Exits non-zero with fewer
// than 20 cases or any wrong pick.
//   cd ops-runner && npx tsx src/scripts/podcast-index/speakerIdentifyEval.ts
import path from "path";
import { callService } from "@/lib/services/callService";
import { nameNorm } from "@/schemas/podcast-index";
import { searchWebPeople } from "@/services/webPeopleSearch";
import { pickPerson, sameNamePeople } from "../../podcastIndex/speakers/identify";
import { MIN_IDENTIFY_CASES, loadIdentifyCases, pickMatches } from "../../podcastIndex/speakers/identifyCases";
import { realGenerate } from "../../podcastIndex/speakers/wiring";

async function main(): Promise<void> {
  const cases = loadIdentifyCases(path.join(__dirname, "../../podcastIndex/__fixtures__/identify"));
  if (cases.length < MIN_IDENTIFY_CASES) {
    console.log(`GATE FAIL: ${cases.length} cases; the gate needs ${MIN_IDENTIFY_CASES} hand-checked ones`);
    process.exit(1);
  }
  let right = 0;
  for (const c of cases) {
    const { data: found } = await callService(searchWebPeople, { query: c.name, callerHash: null, callerTier: "external" });
    const { person } = await pickPerson(realGenerate, {
      name: c.name,
      descriptor: c.descriptor,
      showName: c.showName,
      episodeTitle: c.episodeTitle,
      people: sameNamePeople(found.people, nameNorm(c.name)),
    });
    const ok = pickMatches(c, person);
    if (ok) right++;
    console.log(`${ok ? "ok  " : "MISS"} ${c.name} (${c.showName}): picked ${person ? `${person.name}, ${person.headline}` : "nobody"}`);
  }
  const pass = right === cases.length;
  console.log(pass ? `GATE PASS ${right}/${cases.length}` : `GATE FAIL ${right}/${cases.length}`);
  process.exit(pass ? 0 : 1);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
