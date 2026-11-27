// ops-runner/src/scripts/podcast-index/speakerGoldEval.ts
// P3 gate (spec §11): plans every gold episode's speakers against the database
// DATABASE_URL_POOLER points at, READ-ONLY (planEpisodeSpeakers writes nothing),
// maps the linked profiles to slugs and prints link precision and recall. Needs
// the gold episodes transcribed in that database and the key of the LLM the
// prompt rows name. The gold slugs are production slugs: run it against prod.
//   cd ops-runner && npx tsx src/scripts/podcast-index/speakerGoldEval.ts
import path from "path";
import { callService } from "@/lib/services/callService";
import { getPodcastIndexSettings } from "@/services/appConfig";
import { findEpisodeByShowGuid } from "@/services/podcastIndex";
import { DEFAULT_SPEAKER_SETTINGS } from "@/schemas/podcast-index";
import { evaluateLinks, loadGoldSet, type PredictedEpisode } from "../../podcastIndex/speakers/gold";
import { planEpisodeSpeakers } from "../../podcastIndex/speakers/plan";
import { createSpeakerRepo } from "../../podcastIndex/speakers/repo";
import { realGenerate } from "../../podcastIndex/speakers/wiring";

const PRECISION_BAR = 0.98;

async function main(): Promise<void> {
  const gold = loadGoldSet(path.join(__dirname, "../../podcastIndex/__fixtures__/gold"));
  const settings = (await callService(getPodcastIndexSettings, undefined)).data.speakers ?? DEFAULT_SPEAKER_SETTINGS;
  const repo = createSpeakerRepo();
  const predicted: PredictedEpisode[] = [];

  for (const g of gold) {
    const { podcastId, episodeId } = (await callService(findEpisodeByShowGuid, { podcastSlug: g.podcastSlug, guid: g.episodeGuid })).data;
    if (!podcastId) {
      console.log(`skip ${g.podcastSlug}: show not in this database`);
      continue;
    }
    if (!episodeId) {
      console.log(`skip "${g.title}": episode not in this database`);
      continue;
    }
    const plan = await planEpisodeSpeakers({ repo, generate: realGenerate, settings }, episodeId);
    if (plan.skipped === "no_segments") {
      console.log(`skip "${g.title}": no transcript yet`);
      continue;
    }
    const ids = plan.rows.map((r) => r.profile_id).filter((id): id is string => Boolean(id));
    const slugs = new Map((await repo.loadProfiles(ids)).map((p) => [p.id, p.slug]));
    predicted.push({
      episodeGuid: g.episodeGuid,
      speakers: plan.rows.map((r) => ({
        name: r.name,
        role: r.role,
        profileSlug: r.resolution === "resolved" && r.profile_id ? slugs.get(r.profile_id) ?? null : null,
      })),
    });
  }

  const report = evaluateLinks(gold, predicted);
  console.log(JSON.stringify(report, null, 2));
  const pass = report.missingEpisodes.length === 0 && report.precision >= PRECISION_BAR;
  console.log(pass ? "GATE PASS" : `GATE FAIL (precision ${report.precision.toFixed(3)}, missing ${report.missingEpisodes.length})`);
  process.exit(pass ? 0 : 1);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
