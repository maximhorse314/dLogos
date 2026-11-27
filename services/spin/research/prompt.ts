import { z } from "zod";
import { formatCategorySlugRegistryForPrompt } from "../../../constants/categories";
import { LANE_LABEL, SPIN_LANES, type SpinLane } from "../../../lib/spin/research/lanes";

/**
 * THE repeatable prompt behind Spin's pool, in two stages that always run together:
 *
 *   1. RESEARCH (web search): who in a lane made news in the last 30 days, each
 *      with what happened and the pages that say so.
 *   2. WRITE (no tools): pair those researched people with shows and write the
 *      cards, citing only pages stage 1 found.
 *
 * The one-off build of the first ~250 cards and the admin "Generate 100 more"
 * button both run exactly this, so a card made today and one made next month
 * were asked the same questions. Change the wording, bump the version; every
 * card records the version that wrote it.
 */
export const RESEARCH_PROMPT_VERSION = "spin-research/v2";

export interface PromptShow {
  key: string;
  name: string;
  host: string;
  lanes: SpinLane[];
}

// ─── Stage 1: research ────────────────────────────────────────────────────────

export interface ResearchRequest {
  today: string;
  /** Find people in this lane... */
  lane?: SpinLane;
  /** ...or research exactly these people (real nominations). */
  names?: string[];
  count: number;
  avoidPeople: string[];
}

export function buildResearchPrompt(req: ResearchRequest): { system: string; user: string } {
  const system = `You research people for Spin, a slot machine on dLogos, the site where fans vote on which famous person should go on which podcast. You use web search and report only what the pages you found say. TODAY is ${req.today}.

REGISTRY (the only category slugs that exist):
${formatCategorySlugRegistryForPrompt()}

OUTPUT: reply with ONE fenced \`\`\`json block and nothing after it:
{
  "people": [
    {
      "name": "Full real name as commonly written",
      "xHandle": "their X handle without @, or null",
      "tagline": "who they are, 5 words or fewer",
      "lanes": ["one or two of: ${SPIN_LANES.join(", ")}"],
      "categories": ["1 to 3 slugs from the REGISTRY, exactly as written"],
      "recent": true,
      "happened": "One sentence: what they did or what happened to them, with the date. No em dashes.",
      "sources": [{ "publisher": "...", "title": "...", "url": "https://...", "date": "YYYY-MM-DD" }]
    }
  ]
}
Every "happened" must be supported by its sources (1 or 2 real pages you found), and a source must REPORT the thing as having happened, published on or after it: an article announcing an event in advance does not prove it took place. Never speculate about health, crimes or private life.`;

  if (req.names && req.names.length > 0) {
    return {
      system,
      user: `Research exactly these people, in this order, keeping each name as written: ${req.names.join("; ")}.
For each, find the most notable thing they did in the 30 days before ${req.today} (set "recent": true); if there is nothing that recent, use their most recent notable, sourced moment and set "recent": false.`,
    };
  }

  const lane = req.lane ? LANE_LABEL[req.lane] : "any lane";
  const avoid = req.avoidPeople.length ? `\nSkip these people, they are already in the pool: ${req.avoidPeople.slice(0, 500).join("; ")}.` : "";
  return {
    system,
    user: `LANE: ${lane}.
Find ${req.count} famous, instantly recognizable, living adults in ${lane} (people a casual fan knows by name) who made news in the 30 days before ${req.today}: a win, a record, a launch, a viral moment, a new job, a book, a feud, a ruling. Prefer the biggest names and the biggest moments. If fewer than ${req.count} are genuinely in the news, fill the rest with evergreen giants of ${lane} and set "recent": false for them. Every person must have a DIFFERENT story: never let two people hang on the same event. Mix across the political spectrum if the lane is political.${avoid}`,
  };
}

export const ResearchedPersonSchema = z.object({
  name: z.string().trim().min(3).max(80),
  xHandle: z.string().trim().max(40).nullable().optional(),
  tagline: z.string().trim().min(2).max(60),
  lanes: z.array(z.string()).min(1).max(3),
  categories: z.array(z.string()).max(5),
  recent: z.boolean(),
  happened: z.string().trim().min(10).max(400),
  sources: z
    .array(
      z.object({
        publisher: z.string().trim().min(1).max(80),
        title: z.string().trim().min(1).max(220),
        url: z.string().trim().url().refine((u) => /^https?:\/\//.test(u), "http(s) only"),
        date: z.string().trim().max(30).optional().nullable(),
      })
    )
    .min(1)
    .max(3),
});
export type ResearchedPerson = z.infer<typeof ResearchedPersonSchema>;

// ─── Stage 2: write ───────────────────────────────────────────────────────────

export interface WriteRequest {
  /** People who survived stage 1 AND resolved to a real dLogos profile. `ref` is how the model names them back. */
  people: Array<{ ref: string; name: string; tagline: string; happened: string; recent: boolean; sources: ResearchedPerson["sources"] }>;
  shows: PromptShow[];
  avoidPairs: string[];
  /** Fixed pairings (real nominations): the model writes copy but may not re-pair. */
  fixed?: Array<{ ref: string; showKey: string; votes: number }>;
}

const COPY_RULES = `COPY RULES (every string you write):
- No em dashes or en dashes. Use a comma, a colon or a full stop.
- headline: 7 words or fewer, punchy, no exclamation mark, no hashtag, no emoji.
- line: ONE sentence, 25 words or fewer, specific to these two, no exclamation mark.
- whyNow: 1 or 2 sentences stating what happened, with the date, taken from the person's research.
- sources: copy 1 or 2 of THAT person's research sources exactly (same URL). Never add a URL that is not in their research.
- share.hype / share.ask / share.direct: three posts a fan would send, first person, 220 characters or fewer each, no hashtags, no em dashes. hype = excitement; ask = the question they want asked on the show; direct = addressed to the host or the guest by name.
- Never state a fact the research does not contain. Funny is fine, cruel is not.`;

export function buildWritePrompt(req: WriteRequest): { system: string; user: string } {
  const system = `You write cards for Spin, a slot machine on dLogos where fans vote on which famous person should go on which podcast. A card pairs one PERSON with one SHOW and makes the case in a few words. You work only from the research you are given.

${COPY_RULES}

OUTPUT: reply with ONE fenced \`\`\`json block and nothing after it:
{
  "pairings": [
    {
      "ref": "the person's ref, exactly",
      "showKey": "a key from the SHOW LIST",
      "verdict": "hilarious | absurd | timely | great_pick",
      "headline": "...",
      "line": "...",
      "whyNow": "...",
      "sources": [{ "publisher": "...", "title": "...", "url": "...", "date": "YYYY-MM-DD" }],
      "share": { "hype": "...", "ask": "...", "direct": "..." }
    }
  ]
}`;

  const people = req.people
    .map((p) => `- ref ${p.ref}: ${p.name} (${p.tagline})${p.recent ? "" : " [evergreen]"}\n  happened: ${p.happened}\n  sources: ${p.sources.map((s) => `${s.publisher} | ${s.title} | ${s.url} | ${s.date ?? ""}`).join(" || ")}`)
    .join("\n");
  const shows = req.shows.map((s) => `- ${s.key}: ${s.name} (host: ${s.host}; lanes: ${s.lanes.join(", ")})`).join("\n");

  if (req.fixed && req.fixed.length > 0) {
    const fixed = req.fixed.map((f) => `- ref ${f.ref} on ${f.showKey} (already ${f.votes} fan votes on dLogos)`).join("\n");
    return {
      system,
      user: `These are REAL nominations: fans already voted for each person to go on that show. Write one card for each, keeping ref and showKey exactly as given. Choose the verdict that fits (it will be shown as a live nomination either way).

PAIRINGS:
${fixed}

RESEARCH:
${people}

SHOW LIST:
${shows}`,
    };
  }

  const avoid = req.avoidPairs.length ? `\nDo NOT repeat these person|show pairings: ${req.avoidPairs.slice(0, 500).join("; ")}.` : "";
  return {
    system,
    user: `Pair EVERY person below with the ONE show from the SHOW LIST that makes the pairing sing: an obvious fit (great_pick), a news hook (timely), a funny collision (hilarious) or a wildly unexpected room (absurd). Mix the verdicts. Use each show at most twice. One card per person.${avoid}

RESEARCH:
${people}

SHOW LIST:
${shows}`,
  };
}

export const WrittenCardSchema = z.object({
  ref: z.string().trim().min(1),
  showKey: z.string().trim().min(1),
  verdict: z.enum(["hilarious", "absurd", "timely", "great_pick", "jackpot"]),
  headline: z.string().trim().min(3).max(70),
  line: z.string().trim().min(10).max(260),
  whyNow: z.string().trim().min(10).max(600),
  sources: z
    .array(z.object({ publisher: z.string().trim().min(1).max(80), title: z.string().trim().min(1).max(220), url: z.string().trim().min(8), date: z.string().trim().max(30).optional().nullable() }))
    .min(1)
    .max(3),
  share: z.object({
    hype: z.string().trim().min(10).max(300),
    ask: z.string().trim().min(10).max(300),
    direct: z.string().trim().min(10).max(300),
  }),
});
export type WrittenCard = z.infer<typeof WrittenCardSchema>;
