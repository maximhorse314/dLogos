/**
 * Checks every external image, video and dLogos slug in the speaker endgame data (spec §6): each
 * image must answer 200 with an image/* type, each YouTube id must resolve through oEmbed, and each
 * show's and speaker's dLogos slug must resolve on its database (prod through dlogos.xyz, staging
 * through testnet.dlogos.xyz; read-only public GETs), or the Vote links lose half their pair.
 * Usage (from the worktree root): npx tsx scripts/prototypes/check-speaker-media.ts
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { ResearchDossierSchema, SPEAKER_KEYS } from "../../app/(app)/prototypes/speakers/_lib/schema";
import { SHOWS } from "../../app/(app)/prototypes/speakers/_data/mock/shows";

const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0 Safari/537.36";
const RESEARCH = path.join(process.cwd(), "app/(app)/prototypes/speakers/_data/research");
async function imageProblem(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, { headers: { "user-agent": UA } });
    const type = res.headers.get("content-type") ?? "";
    return res.ok && type.startsWith("image/") ? null : `${res.status} ${type || "no content-type"}`;
  } catch (error) {
    return String(error);
  }
}

async function videoProblem(id: string): Promise<string | null> {
  const watch = encodeURIComponent(`https://www.youtube.com/watch?v=${id}`);
  try {
    const res = await fetch(`https://www.youtube.com/oembed?url=${watch}&format=json`, { headers: { "user-agent": UA } });
    return res.ok ? null : `oEmbed ${res.status}`;
  } catch (error) {
    return String(error);
  }
}

const DATABASES = { prod: "https://dlogos.xyz", staging: "https://testnet.dlogos.xyz" } as const;

/**
 * Does `slug` resolve to itself on that deployment? Through the page, which must answer 200 with a
 * canonical link to itself: an unknown slug is a real 404, and a handle or username 308s to the
 * canonical slug, so only the exact slug passes. Not the read APIs: on 2026-10-06 GET
 * /api/v2/podcasts?slug= answered 404 on dlogos.xyz for every show, and /api/v2/profiles/<slug>
 * matches a username before a slug, so a junk row whose username is the real slug answered for it
 * (testnet elon-musk-bd8ff6). The Vote links resolve the exact slug, as the pages do.
 */
async function slugProblem(kind: "podcasts" | "profiles", base: string, slug: string): Promise<string | null> {
  const url = `${base}/${kind}/${encodeURIComponent(slug)}`;
  const proof = `rel="canonical" href="${base}/${kind}/${slug}"`;
  try {
    const res = await fetch(url, { headers: { "user-agent": UA } });
    const text = await res.text();
    return res.ok && text.includes(proof) ? null : `${base} ${res.status}`;
  } catch (error) {
    return `${base} ${String(error)}`;
  }
}

async function main() {
  let failures = 0;
  const report = (label: string, problem: string | null) => {
    if (!problem) return;
    failures += 1;
    console.log(`FAIL ${label}: ${problem}`);
  };
  for (const show of Object.values(SHOWS)) {
    report(`mock show ${show.name}`, await imageProblem(show.artworkUrl));
    report(`mock show ${show.name} prod slug`, await slugProblem("podcasts", DATABASES.prod, show.dlogosSlug.prod));
    report(`mock show ${show.name} staging slug`, await slugProblem("podcasts", DATABASES.staging, show.dlogosSlug.staging));
  }
  for (const key of SPEAKER_KEYS) {
    const d = ResearchDossierSchema.parse(JSON.parse(readFileSync(path.join(RESEARCH, `${key}.json`), "utf8")));
    const { prod, staging } = d.identity.dlogosSlug;
    report(`${key} prod slug`, await slugProblem("profiles", DATABASES.prod, prod));
    if (staging) report(`${key} staging slug`, await slugProblem("profiles", DATABASES.staging, staging));
    const images = new Set([
      d.identity.portraitUrl,
      ...d.appearances.map((a) => a.show.artworkUrl),
      ...d.causes.flatMap((c) => (c.org.logoUrl ? [c.org.logoUrl] : [])),
    ]);
    const videos = new Set([...d.appearances.flatMap((a) => (a.youtubeId ? [a.youtubeId] : [])), ...d.clips.map((c) => c.youtubeId)]);
    for (const url of Array.from(images)) report(`${key} image ${url}`, await imageProblem(url));
    for (const id of Array.from(videos)) report(`${key} video ${id}`, await videoProblem(id));
    console.log(`${key}: ${images.size} images and ${videos.size} videos checked`);
  }
  console.log(failures ? `${failures} problems` : "all media OK");
  process.exit(failures ? 1 : 0);
}

void main();
