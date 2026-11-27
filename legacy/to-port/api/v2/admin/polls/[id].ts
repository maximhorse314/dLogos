import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import type { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { requireAdmin } from "@/admin-legacy/lib/api/adminGate";
import { normalizeCategorySlugs } from "@/constants/categories";

/**
 * PATCH /api/v2/admin/polls/[id] — the admin's four powers over a poll, minus
 * the prompt (which is the ai-prompts API): edit the copy, show/hide, decide,
 * archive, re-target the subject, and link an option to a real dLogos page.
 *
 * `slug` is deliberately NOT editable. A permalink is minted once; letting an
 * edit rewrite it would break every link already shared.
 */
const OptionPatch = z.object({
  id: z.string().uuid(),
  label: z.string().min(1).optional(),
  position: z.number().int().min(0).optional(),
  option_profile_id: z.string().uuid().nullable().optional(),
  option_podcast_id: z.string().uuid().nullable().optional(),
});

const Body = z.object({
  question: z.string().min(8).max(160).optional(),
  stake: z.string().min(4).max(200).optional(),
  kind: z.enum(["guest", "format", "cause"]).optional(),
  categories: z.array(z.string()).optional(),
  status: z.enum(["open", "draft", "hidden", "decided", "archived"]).optional(),
  outcome: z.string().max(400).nullable().optional(),
  /** Which option carried, when deciding. */
  winning_option_id: z.string().uuid().optional(),
  /** Re-target: exactly one, when moving the poll to another subject. */
  subject_nomination_id: z.string().uuid().nullable().optional(),
  subject_speaker_id: z.string().uuid().nullable().optional(),
  subject_podcast_id: z.string().uuid().nullable().optional(),
  options: z.array(OptionPatch).optional(),
});

async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const gate = await requireAdmin(req, res, { allowedMethods: ["PATCH"] });
  if (!gate) return;

  const id = Array.isArray(req.query.id) ? req.query.id[0] : req.query.id;
  if (!id) return res.status(400).json(errorResponse("missing_id", "No poll specified."));

  const parsed = Body.safeParse(req.body ?? {});
  if (!parsed.success) {
    return res.status(400).json(errorResponse("invalid_body", "Those changes couldn't be read."));
  }
  const body = parsed.data;

  try {
    const client = gate.serviceClient;
    const { data: existing, error: readError } = await client
      .from("polls")
      .select("id, status")
      .eq("id", id)
      .maybeSingle();
    if (readError) throw new Error(readError.message);
    if (!existing) return res.status(404).json(errorResponse("poll_not_found", "That poll is gone."));

    const nowIso = new Date().toISOString();
    const patch: Record<string, unknown> = { edited_at: nowIso };

    if (body.question !== undefined) patch.question = body.question;
    if (body.stake !== undefined) patch.stake = body.stake;
    if (body.kind !== undefined) patch.kind = body.kind;
    // Categories always go through the registry, in both directions, so an admin
    // cannot introduce a slug the rest of the app does not know.
    if (body.categories !== undefined) patch.categories = normalizeCategorySlugs(body.categories).slice(0, 3);
    if (body.outcome !== undefined) patch.outcome = body.outcome;

    if (body.status !== undefined) {
      patch.status = body.status;
      if (body.status === "hidden") patch.hidden_at = nowIso;
      if (body.status === "open") {
        patch.hidden_at = null;
        patch.opened_at = nowIso;
        // Reopening has to undo the decision, not just the status. A poll left
        // with its decided_at and outcome would keep rendering a receipt for a
        // result that is open again; the winner flag is cleared below.
        if (existing.status === "decided") {
          patch.decided_at = null;
          patch.outcome = null;
        }
      }
      // The table's CHECK refuses a decided poll with no date, so this is the
      // one status that must stamp as it writes.
      if (body.status === "decided") patch.decided_at = nowIso;
    }

    // Re-target: only the column that was sent changes, and the others are
    // cleared, because the table's CHECK allows exactly one subject.
    const retarget =
      body.subject_nomination_id !== undefined ||
      body.subject_speaker_id !== undefined ||
      body.subject_podcast_id !== undefined;
    if (retarget) {
      patch.subject_nomination_id = body.subject_nomination_id ?? null;
      patch.subject_speaker_id = body.subject_speaker_id ?? null;
      patch.subject_podcast_id = body.subject_podcast_id ?? null;
    }

    const { error: updateError } = await client.from("polls").update(patch).eq("id", id);
    if (updateError) throw new Error(updateError.message);

    if (body.options?.length) {
      for (const o of body.options) {
        const optionPatch: Record<string, unknown> = {};
        if (o.label !== undefined) optionPatch.label = o.label;
        if (o.position !== undefined) optionPatch.position = o.position;
        if (o.option_profile_id !== undefined) optionPatch.option_profile_id = o.option_profile_id;
        if (o.option_podcast_id !== undefined) optionPatch.option_podcast_id = o.option_podcast_id;
        if (Object.keys(optionPatch).length === 0) continue;
        const { error } = await client
          .from("poll_options")
          .update(optionPatch)
          .eq("id", o.id)
          .eq("poll_id", id);
        if (error) throw new Error(error.message);
      }
      // Once every entity-shaped option resolves, the poll stops being flagged.
      const { data: opts } = await client
        .from("poll_options")
        .select("option_profile_id, option_podcast_id")
        .eq("poll_id", id);
      const stillUnlinked = (opts ?? []).some(
        (o: { option_profile_id: string | null; option_podcast_id: string | null }) =>
          !o.option_profile_id && !o.option_podcast_id,
      );
      await client.from("polls").update({ needs_link: stillUnlinked }).eq("id", id);
    }

    if (body.winning_option_id) {
      await client.from("poll_options").update({ is_winner: false }).eq("poll_id", id);
      await client
        .from("poll_options")
        .update({ is_winner: true })
        .eq("id", body.winning_option_id)
        .eq("poll_id", id);
    } else if (body.status === "open" && existing.status === "decided") {
      await client.from("poll_options").update({ is_winner: false }).eq("poll_id", id);
    }

    return res.status(200).json(successResponse({ id }, "Poll updated."));
  } catch (error) {
    const detail = error instanceof Error ? error.message : "unknown";
    console.error("[admin/polls] patch failed:", detail);
    return res.status(500).json(errorResponse("poll_update_failed", "Couldn't save those changes."));
  }
}

export default handler;
