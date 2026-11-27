// ops-runner/src/scripts/podcast-index/sttBakeoff.ts
// P0 transcription bake-off (spec §10). Transcribes the first 30 minutes of two
// gold episodes per pinned show (20 episodes) with each vendor whose key is set,
// scores name spelling and speaker counts, and prints a table. Costs money:
// prints the estimate and needs --yes.
//
//   cd ops-runner
//   DEEPGRAM_API_KEY=... [ASSEMBLYAI_API_KEY=... ASSEMBLYAI_MODEL=...] [ELEVENLABS_API_KEY=... ELEVENLABS_MODEL=...] \
//     npx tsx src/scripts/podcast-index/sttBakeoff.ts [--clip-seconds 120] [--yes]
import fs from "fs";
import path from "path";
import { loadGoldSet, type GoldEpisode } from "../../podcastIndex/speakers/gold";
import { id3TagEnd, nameAccuracy, speakerShares } from "../../podcastIndex/bakeoff/score";
import { assemblyai, deepgram, elevenlabs, type VendorResult } from "../../podcastIndex/bakeoff/vendors";

const UA = "dLogosIndexer/1.0 (+https://dlogos.xyz/bot)";
const BYTES_PER_SECOND = 16_000; // 128 kbps MP3
const OUT = path.join(__dirname, "../../../.bakeoff");

function arg(name: string, fallback: number): number {
  const i = process.argv.indexOf(name);
  return i >= 0 ? Number(process.argv[i + 1]) : fallback;
}

async function getRange(url: string, from: number, to: number): Promise<Buffer> {
  const res = await fetch(url, { headers: { "User-Agent": UA, Range: `bytes=${from}-${to}` }, redirect: "follow" });
  if (!res.ok) throw new Error(`audio HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  // A host that ignores Range sends the whole file from byte 0.
  return res.status === 206 ? buf : buf.subarray(from, to + 1);
}

/** The first `seconds` of audio, starting after any ID3 tag (see id3TagEnd). */
async function downloadHead(url: string, seconds: number): Promise<Buffer> {
  const start = id3TagEnd(await getRange(url, 0, 9));
  return getRange(url, start, start + seconds * BYTES_PER_SECOND - 1);
}

/** Keyterms a production run would also have: the hosts, and gold names that appear in the title. */
function keytermsFor(ep: GoldEpisode): string[] {
  const title = ep.title.toLowerCase();
  return ep.speakers
    .filter((s) => s.role === "host" || title.includes(s.name.split(" ").pop()!.toLowerCase()))
    .map((s) => s.name);
}

async function main(): Promise<void> {
  const clip = arg("--clip-seconds", 1800);
  const gold = loadGoldSet(path.join(__dirname, "../../podcastIndex/__fixtures__/gold"));
  // Two per show: the gold files hold the three most recent, newest first.
  const perShow = new Map<string, GoldEpisode[]>();
  for (const e of gold) perShow.set(e.podcastSlug, [...(perShow.get(e.podcastSlug) ?? []), e]);
  const sample = [...perShow.values()].flatMap((eps) => eps.slice(0, 2));
  const vendors: Array<{ name: string; perHour: number; run: (audio: Buffer, ep: GoldEpisode) => Promise<VendorResult> }> = [];
  const dg = process.env.DEEPGRAM_API_KEY;
  if (!dg) throw new Error("DEEPGRAM_API_KEY is required");
  vendors.push({ name: "deepgram", perHour: 0.258, run: (a) => deepgram(a, { apiKey: dg, keyterms: [] }) });
  vendors.push({ name: "deepgram+keyterms", perHour: 0.336, run: (a, ep) => deepgram(a, { apiKey: dg, keyterms: keytermsFor(ep) }) });
  if (process.env.ASSEMBLYAI_API_KEY && process.env.ASSEMBLYAI_MODEL) {
    const key = process.env.ASSEMBLYAI_API_KEY;
    const model = process.env.ASSEMBLYAI_MODEL;
    vendors.push({ name: `assemblyai:${model}`, perHour: 0.28, run: (a, ep) => assemblyai(a, { apiKey: key, model, keyterms: keytermsFor(ep) }) });
  }
  if (process.env.ELEVENLABS_API_KEY && process.env.ELEVENLABS_MODEL) {
    const key = process.env.ELEVENLABS_API_KEY;
    const model = process.env.ELEVENLABS_MODEL;
    vendors.push({ name: `elevenlabs:${model}`, perHour: 0.27, run: (a) => elevenlabs(a, { apiKey: key, model }) });
  }

  const hours = (sample.length * clip) / 3600;
  const estimate = vendors.reduce((sum, v) => sum + v.perHour * hours, 0);
  console.log(`${sample.length} episodes x ${clip}s x ${vendors.length} vendors, estimated $${estimate.toFixed(2)}`);
  if (!process.argv.includes("--yes")) return;

  fs.mkdirSync(OUT, { recursive: true });
  const rows: string[] = ["vendor\tepisode\taccuracy\tnear\tspeakers\tgoldSpeakers\tseconds"];
  for (const ep of sample) {
    const audio = await downloadHead(ep.audioUrl, clip);
    const names = ep.speakers.map((s) => s.name);
    for (const v of vendors) {
      try {
        const r = await v.run(audio, ep);
        fs.writeFileSync(path.join(OUT, `${ep.podcastSlug}.${v.name.replace(/[^a-z0-9]+/gi, "_")}.json`), JSON.stringify(r, null, 2));
        const acc = nameAccuracy(r.text, names);
        const near = acc.perName.reduce((n, p) => n + p.near, 0);
        rows.push(`${v.name}\t${ep.podcastSlug}\t${acc.accuracy.toFixed(2)}\t${near}\t${speakerShares(r.utterances).speakers}\t${ep.speakers.length}\t${(r.elapsedMs / 1000).toFixed(1)}`);
      } catch (err) {
        rows.push(`${v.name}\t${ep.podcastSlug}\tERROR ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }
  console.log(rows.join("\n"));
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
