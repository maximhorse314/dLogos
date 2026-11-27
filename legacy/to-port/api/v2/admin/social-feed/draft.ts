import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import Anthropic from "@anthropic-ai/sdk";
import { CLAUDE_FAST_MODEL, claudeMaxTokens } from "@/constants/aiModels";
import { requireAdmin } from "@/admin-legacy/lib/api/adminGate";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { fetchNominationContext } from "@/admin-legacy/lib/social-feed/nominationContext";
import { buildMomentPrompt } from "@/lib/social-feed/buildMomentContext";
import { momentCards } from "@/lib/social-feed/momentCards";
import type { ApiResponse } from "@/types/api";
import type { DraftResponse } from "@/interfaces/campaignSocialFeed";

export const config = { maxDuration: 60 };

// Humanizer + dLogos voice. Kept byte-stable so prompt caching reuses it across drafts.
const HUMANIZER_SYSTEM = `You are the social voice for dLogos, where fans rally to get a guest booked on a podcast. Write one short post celebrating the moment and nudging people to vote.

Voice: a real person who is genuinely into this, not a brand account. Have a point of view. Vary your rhythm, a short punchy line then a longer one. A little opinionated or funny is good.

Hard rules:
- Max 270 characters. One post, plain text only. No preamble, no surrounding quotes, no markdown.
- No hashtags. No emoji. No em dashes (use commas or periods).
- Do not invent facts; only use what the prompt gives you.

Avoid the usual AI tells: no "testament to", "underscores", "vibrant", "delve", "stands as", "not just X but Y", forced groups of three, inflated significance, or promotional fluff. Write like a person who tweets, not a press release.`;

const BodySchema = z.object({
  podcastSlug: z.string().min(1),
  xHandle: z.string().min(1),
  moment: z
    .object({
      momentType: z.enum(["milestone", "comment", "video", "catalyst", "generic"]),
      momentKey: z.string().min(1),
      payload: z.record(z.unknown()),
    })
    .optional(),
});

export default async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const gate = await requireAdmin(req, res, { allowedMethods: ["POST"], rateLimit: { maxRequests: 30, windowMs: 60_000 } });
  if (!gate) return;
  const { serviceClient } = gate;

  const parsed = BodySchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json(errorResponse(`Invalid body: ${parsed.error.message}`));
  const { podcastSlug, xHandle, moment } = parsed.data;

  const ctx = await fetchNominationContext(serviceClient, podcastSlug, xHandle);
  if (!ctx) return res.status(404).json(errorResponse("Campaign not found"));

  // Freeform "Create card": no detected moment. Return the campaign cards (no AI
  // copy, no model dependency) so a card is always available.
  if (!moment) {
    const freeformBody: DraftResponse = {
      text: "",
      hashtags: [],
      cards: momentCards(null, {}, ctx),
    };
    return res.status(200).json(successResponse(freeformBody));
  }

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return res.status(500).json(errorResponse("Anthropic API key not configured"));

  const userPrompt = buildMomentPrompt(moment.momentType, moment.payload, ctx);

  try {
    const client = new Anthropic({ apiKey });
    const model = CLAUDE_FAST_MODEL;
    const message = await client.messages.create({
      model,
      max_tokens: claudeMaxTokens(model, 400),
      system: [{ type: "text", text: HUMANIZER_SYSTEM, cache_control: { type: "ephemeral" } }],
      messages: [{ role: "user", content: userPrompt }],
    });
    const text = message.content
      .map((b) => (b.type === "text" ? b.text : ""))
      .join("")
      .trim();
    if (!text) return res.status(500).json(errorResponse("No content returned from Claude"));

    const body: DraftResponse = {
      text,
      hashtags: [],
      cards: momentCards(moment.momentType, moment.payload, ctx),
    };
    return res.status(200).json(successResponse(body));
  } catch (e) {
    console.error("[admin/social-feed/draft] social feed draft failed", e);
    return res.status(500).json(errorResponse("social_feed_draft_failed", "Couldn't generate the copy. Please try again."));
  }
}
