import type { Row } from "../store";
import { IDS, seqId } from "./ids";

// One fully-processed episode on JRE, thematically tied to the Carmack
// nomination (campaign_guest_profile_id = Carmack) so the episode page's
// "this conversation happened" guest tie-in renders. Columns mirror
// migration 20260610200000 (episodes) + 20260612200000 (pipeline tables).
// It is also JRE's featured episode (is_featured_on_pod, 20260930130000), so the
// podcast page's Featured Episode section renders it.
const EP = seqId(801, 1);
export const EPISODE_SLUG = "john-carmack-on-agi";

export const episodes: Row[] = [
  {
    id: EP,
    podcast_id: IDS.podcastJre,
    guid: "demo-guid-carmack-agi",
    slug: EPISODE_SLUG,
    title: "John Carmack on AGI, Doom, and Building Alone",
    description:
      "John Carmack joins Joe for a wide-ranging conversation on artificial general intelligence, the craft of programming, the decade he spent building rockets, and why he left Meta to chase AGI with a tiny team.",
    date_published: "2026-07-30T15:00:00Z",
    duration_seconds: 11400,
    audio_url: null,
    episode_url: null,
    image_url: null,
    youtube_url: "https://www.youtube.com/watch?v=I845O57ZSy4",
    transcript_status: "ready",
    transcript_source: "asr",
    campaign_guest_profile_id: IDS.profCarmack,
    ai_summary:
      "Carmack argues AGI will come from a handful of people who can hold the whole system in their heads, not a mega-lab. He explains leaving Meta once VR became an execution problem, what a decade of rockets taught him about failure, and why he is betting on a tiny team at Keen.",
    is_featured_on_pod: true,
    created_at: "2026-07-30T16:00:00Z",
    updated_at: "2026-07-30T16:00:00Z",
  },
];

const takeaway = (n: number, text: string, tags: string[], startMs: number): Row => ({
  id: seqId(802, n),
  episode_id: EP,
  text,
  tags,
  position: n,
  start_ms: startMs,
});

export const episodeTakeaways: Row[] = [
  takeaway(1, "Carmack thinks the first real AGI breakthroughs will come from a small team, not a mega-lab - a few people who can hold the whole system in their heads.", ["AGI", "teams"], 320000),
  takeaway(2, "He walked away from Meta because VR had become an execution problem, not a research one - and he wanted to be back at the frontier.", ["VR", "career"], 1450000),
  takeaway(3, "The Armadillo Aerospace decade taught him more about failure and iteration than any of his software work.", ["rockets", "failure"], 3200000),
  takeaway(4, "His advice to young engineers: pick the hardest problem you can actually make progress on, then go absurdly deep.", ["advice"], 6900000),
];

const chapter = (n: number, title: string, startMs: number): Row => ({
  id: seqId(803, n),
  episode_id: EP,
  title,
  start_ms: startMs,
  position: n,
});

export const episodeChapters: Row[] = [
  chapter(1, "Cold open: what AGI actually needs", 0),
  chapter(2, "Leaving Meta and the state of VR", 1450000),
  chapter(3, "The Armadillo Aerospace years", 3200000),
  chapter(4, "Keen Technologies and the AGI bet", 5100000),
  chapter(5, "Advice for the next generation", 6900000),
];

const claim = (
  n: number,
  claim: string,
  verdict: "verified" | "context" | "disputed",
  explanation: string,
  sourceName: string,
  sourceUrl: string,
  startMs: number,
): Row => ({
  id: seqId(804, n),
  episode_id: EP,
  claim,
  verdict,
  explanation,
  source_name: sourceName,
  source_url: sourceUrl,
  start_ms: startMs,
  position: n,
  model: "demo",
  created_at: "2026-07-30T16:30:00Z",
});

export const episodeClaims: Row[] = [
  claim(1, "Carmack wrote the Doom engine largely by himself in the early 1990s.", "verified",
    "Widely documented; Carmack was id Software's lead programmer on Doom (1993).",
    "Wikipedia", "https://en.wikipedia.org/wiki/John_Carmack", 210000),
  claim(2, "Armadillo Aerospace won the Lunar Lander Challenge outright.", "context",
    "Armadillo won a Level 1 prize; the full challenge history is more nuanced than a single outright win.",
    "NASA", "https://www.nasa.gov/", 3260000),
];

// A short transcript sample (idx/start_ms/text) so the transcript tab renders.
const seg = (idx: number, startMs: number, speaker: string, text: string): Row => ({
  id: seqId(805, idx),
  episode_id: EP,
  idx,
  start_ms: startMs,
  end_ms: startMs + 8000,
  speaker,
  text,
});

export const episodeTranscriptSegments: Row[] = [
  seg(0, 0, "Joe Rogan", "John Carmack, welcome back. People have been asking for this one for years."),
  seg(1, 8000, "John Carmack", "Happy to be here. There's a lot I've been wanting to talk through."),
  seg(2, 16000, "Joe Rogan", "Let's start with AGI. Everyone has a take. What's actually missing?"),
  seg(3, 24000, "John Carmack", "Honestly, I think we're missing a few core ideas, not just more compute. A small team could still find them."),
];
