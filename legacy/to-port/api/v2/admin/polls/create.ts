import { randomUUID } from "crypto";
import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import type { ApiResponse } from "@/types/api";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { requireAdmin } from "@/admin-legacy/lib/api/adminGate";
import { normalizeCategorySlugs } from "@/constants/categories";
import { getArchetype } from "@/constants/pollArchetypes";
import { pollSlug } from "@/services/polls/slug";

/**
 * POST /api/v2/admin/polls/create — a poll an admin writes themselves.
 *
 * The table already anticipated this: `source` accepts 'admin', and the
 * evidence constraint only binds generated polls, because "trending" is a claim
 * only the generator makes. An editorial poll rests on the admin's judgement
 * and needs no sources.
 *
 * The shape (archetype) is asked for rather than defaulted, and it supplies
 * `kind` — one control for two NOT NULL columns, and it keeps a hand-written
 * poll legible to the same variety weighting the generator uses.
 */

const Body = z.object({
  subject: z.discriminatedUnion("type", [
    z.object({ type: z.literal("speaker"), id: z.string().uuid() }),
    z.object({ type: z.literal("podcast"), id: z.string().uuid() }),
  ]),
  archetype: z.string().min(1),
  question: z.string().trim().min(8).max(160),
  stake: z.string().trim().min(4).max(200),
  options: z
    .array(z.object({ label: z.string().trim().min(1).max(80) }))
    .min(2)
    .max(4),
  categories: z.array(z.string()).optional(),
  status: z.enum(["open", "draft"]).default("open"),
});

/** Postgres unique violation: the slug, or one-open-poll-per-subject. */
const UNIQUE_VIOLATION = "23505";

async function handler(req: NextApiRequest, res: NextApiResponse<ApiResponse>) {
  const gate = await requireAdmin(req, res, { allowedMethods: ["POST"] });
  if (!gate) return;

  const parsed = Body.safeParse(req.body ?? {});
  if (!parsed.success) {
    return res
      .status(400)
      .json(errorResponse("invalid_body", "Check the question, the stake and the options."));
  }
  const body = parsed.data;

  const archetype = getArchetype(body.archetype);
  if (!archetype) {
    return res.status(400).json(errorResponse("unknown_archetype", "Pick a question shape."));
  }
  if (!archetype.appliesTo.includes(body.subject.type)) {
    return res
      .status(400)
      .json(errorResponse("archetype_subject_mismatch", `That shape does not apply to a ${body.subject.type}.`));
  }

  const labels = body.options.map((o) => o.label.trim().toLowerCase());
  if (new Set(labels).size !== labels.length) {
    return res.status(400).json(errorResponse("duplicate_options", "Two options say the same thing."));
  }
  if (!body.question.trim().endsWith("?")) {
    return res.status(400).json(errorResponse("not_a_question", "The question needs a question mark."));
  }

  const client = gate.serviceClient;
  const subjectColumn =
    body.subject.type === "speaker" ? "subject_speaker_id" : "subject_podcast_id";

  const row = {
    [subjectColumn]: body.subject.id,
    kind: archetype.kind,
    archetype: archetype.key,
    question: body.question.trim(),
    stake: body.stake.trim(),
    categories: normalizeCategorySlugs(body.categories ?? []).slice(0, 3),
    status: body.status,
    opened_at: body.status === "open" ? new Date().toISOString() : null,
    source: "admin",
    evidence: [],
    model_meta: { written_by: gate.adminEmail },
  };

  try {
    // Two things can collide here and they need different answers, so the retry
    // is deliberately only for the slug: a second attempt with a fresh suffix
    // fixes a slug clash, and cannot fix "this subject already has an open poll".
    let created: { id: string; slug: string } | null = null;
    let lastError: { code?: string; message?: string } | null = null;

    for (let attempt = 0; attempt < 2 && !created; attempt++) {
      const slug = pollSlug(body.question, randomUUID());
      const { data, error } = await client
        .from("polls")
        .insert({ ...row, slug })
        .select("id, slug")
        .maybeSingle();
      if (!error) {
        created = data as { id: string; slug: string };
        break;
      }
      lastError = error as { code?: string; message?: string };
      if (lastError.code !== UNIQUE_VIOLATION) break;
      // A subject clash is not retryable; say so rather than trying again.
      if (!/slug/i.test(lastError.message ?? "")) break;
    }

    if (!created) {
      if (lastError?.code === UNIQUE_VIOLATION) {
        return res
          .status(409)
          .json(
            errorResponse(
              "subject_already_open",
              "That speaker or show already has an open poll. Close or archive it first.",
            ),
          );
      }
      throw new Error(lastError?.message ?? "insert returned no row");
    }

    const { error: optionsError } = await client.from("poll_options").insert(
      body.options.map((o, position) => ({
        poll_id: created.id,
        label: o.label.trim(),
        position,
      })),
    );
    if (optionsError) {
      // A poll with no options is unanswerable, so it must not survive as a
      // half-written row — the same cleanup the generator does.
      await client.from("polls").delete().eq("id", created.id);
      throw new Error(optionsError.message);
    }

    return res
      .status(201)
      .json(
        successResponse(
          { id: created.id, slug: created.slug, status: body.status },
          body.status === "open" ? "Poll published." : "Poll saved as a draft.",
        ),
      );
  } catch (error) {
    const detail = error instanceof Error ? error.message : "unknown";
    console.error("[admin/polls] create failed:", detail);
    return res.status(500).json(errorResponse("poll_create_failed", "Couldn't create that poll."));
  }
}

export default handler;
