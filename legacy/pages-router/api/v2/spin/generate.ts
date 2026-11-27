import type { NextApiRequest, NextApiResponse } from "next";
import { requireAdmin } from "@/lib/api/adminGate";
import { errorResponse, successResponse } from "@/utils/apiHelpers";
import { spinCards, spinShows, spinSpeakers } from "@/prototypes/spin/components/data";
import { OUT_OF_CREDIT, ResearchCallError } from "@/prototypes/spin/research/anthropic";
import { runLaneBatch } from "@/prototypes/spin/research/generate";
import { LANE_LABEL, isSpinLane } from "@/prototypes/spin/research/lanes";
import { makeFetchJson } from "@/prototypes/spin/research/prod";
import { appendStored, readStored } from "@/prototypes/spin/research/store";

/**
 * Admin only: one batch of new Spin pairings for one lane, written by the SAME
 * research prompt that built the committed pool, then saved to the
 * `spin_generated_pool` app_configs row. The admin panel calls this once per
 * lane, a few lanes at a time, until about 100 have landed (the save is a
 * compare-and-swap, so parallel calls merge rather than overwrite).
 *
 * Research runs on Claude with web search (ANTHROPIC_API_KEY is set for every
 * environment; the Gemini key is not set for previews). People are matched to
 * real PRODUCTION dLogos profiles with read-only lookups; a person with no
 * profile is dropped, never created.
 */
export const config = { maxDuration: 300 };

/** People researched per call. A 10-person lane runs about 3 minutes, inside the 300s ceiling; more risks the timeout. */
const DEFAULT_COUNT = 10;
const MAX_COUNT = 12;

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const gate = await requireAdmin(req, res, { allowedMethods: ["POST"], rateLimit: { maxRequests: 20, windowMs: 60_000 } });
  if (!gate) return;

  const body = (req.body ?? {}) as { lane?: unknown; count?: unknown };
  if (!isSpinLane(body.lane)) {
    return res.status(400).json(errorResponse("INVALID_LANE", "Pick one of the seven lanes to generate for."));
  }
  const lane = body.lane;
  const count = Math.min(MAX_COUNT, Math.max(4, typeof body.count === "number" ? Math.round(body.count) : DEFAULT_COUNT));

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return res.status(503).json(errorResponse("RESEARCH_NOT_CONFIGURED", "Generation isn't set up in this environment."));
  }

  try {
    const stored = await readStored(gate.serviceClient);
    const pool = {
      speakers: [...spinSpeakers, ...stored.speakers.filter((s) => !spinSpeakers.some((b) => b.key === s.key))],
      shows: spinShows,
      cards: [...spinCards, ...stored.cards],
    };
    const result = await runLaneBatch({ apiKey, fetchJson: makeFetchJson(), today: new Date().toISOString().slice(0, 10) }, pool, lane, count);
    const saved = result.cards.length > 0 ? await appendStored(gate.serviceClient, result) : stored;
    const added = result.cards.length;
    return res.status(200).json(
      successResponse(
        {
          lane,
          added,
          dropped: result.dropped.length,
          storedTotal: saved.cards.length,
          cards: result.cards.map((c) => ({ speakerKey: c.speakerKey, showKey: c.showKey, headline: c.headline })),
          usage: result.usage,
        },
        added > 0 ? `Added ${added} ${LANE_LABEL[lane]} pairing${added === 1 ? "" : "s"}.` : `No new ${LANE_LABEL[lane]} pairings this time.`
      )
    );
  } catch (e) {
    if (e instanceof ResearchCallError && e.code === OUT_OF_CREDIT) {
      console.error("[spin-generate] research account out of credit");
      return res.status(503).json(errorResponse("RESEARCH_OUT_OF_CREDIT", "Generation is paused: the research account is out of credit."));
    }
    const code = e instanceof ResearchCallError ? `RESEARCH_${e.code.toUpperCase()}` : e instanceof Error && /^(read|write)_failed$/.test(e.message) ? `STORE_${e.message.toUpperCase()}` : "GENERATE_FAILED";
    console.error("[spin-generate] failed", lane, e);
    return res.status(502).json(errorResponse(code, `Couldn't generate ${LANE_LABEL[lane]} pairings. Try that lane again.`));
  }
}
