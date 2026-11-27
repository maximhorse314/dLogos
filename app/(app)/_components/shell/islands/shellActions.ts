"use server";

import { cacheLife } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import type { Envelope } from "@/types/api";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { captureServerEvent } from "@/lib/analytics/server";
import { guard, limit, ok, toEnvelope } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { postFeedback, prepareFeedbackUploads, submitFeedback } from "@/services/feedback";
import { UPLOAD_POLICIES, type UploadSlot } from "@/services/uploads";
import { toDeckNomination, type HottestNomination } from "@/app/_shared/lib/deckNomination";
import { listHottestNominations, rankPodcasts, rankSpeakers, type RankedPodcast, type RankedSpeaker } from "@/services/discovery";
import { TRENDING_PERIOD_DAYS } from "@/constants/trending";
import { requestSender } from "@/app/_shared/lib/inquiries";
import { nullOnFailure } from "@/app/_shared/lib/nullOnFailure";
import { AppError } from "@/lib/errors";

/**
 * THE SHELL ISLANDS' ACTIONS: the Feedback dialog (its attachments go straight to Storage through
 * signed URLs, docs/features/uploads) and the ⌘K empty state's three rows. Each calls its service in
 * process and keeps its former route's rate limit and bucket (`<ip>:<path>`).
 */

const ROW_SIZE = 6;

const FEEDBACK_POLICY = UPLOAD_POLICIES.feedbackAttachment;
const ATTACHMENTS_DOWN = "Attachments can't be uploaded right now. Remove them to send your feedback, or try again later.";

const PrepareInput = z.object({
  files: z.array(z.object({ size: z.number().int().positive(), type: z.string().max(100) })).min(1).max(FEEDBACK_POLICY.maxFiles),
});

/**
 * Step 1 of feedback with attachments: one signed upload URL per file (`prepareFeedbackUploads`);
 * the browser PUTs the bytes straight to Storage. 5 a minute and 20 a day per IP.
 */
export async function prepareFeedbackAttachments(raw: unknown): Promise<Envelope<UploadSlot[]>> {
  try {
    const { input, viewer, ip } = await guard(raw, {
      schema: PrepareInput,
      limit: { key: "feedback-upload", max: 5 },
      messages: { invalid_input: `Attach up to ${FEEDBACK_POLICY.maxFiles} files.` },
    });
    await limit(ip, { key: "feedback-upload-day", max: 20, windowMs: 86_400_000 });
    const reply = await callService(prepareFeedbackUploads, { sender: { profileId: viewer?.profile_id ?? null }, files: input.files }, (r) => {
      if (r.ok) return {};
      if (r.error.code === "uploads_unavailable") return { message: ATTACHMENTS_DOWN };
      if (r.error.code === "unsupported_type") return { message: "Attach images (PNG, JPEG, GIF, WebP) or PDFs only." };
      if (r.error.code === "payload_too_large") return { message: `Each file must be ${FEEDBACK_POLICY.maxBytes / (1024 * 1024)} MB or less.` };
      return {};
    });
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

const FeedbackInput = z.object({
  comment: z.string().trim().min(1).max(1000),
  attachments: z.array(z.string().max(200)).max(FEEDBACK_POLICY.maxFiles).default([]),
});

/**
 * The Feedback dialog's Send: the row (`submitFeedback`, which first checks and keeps the uploaded
 * attachments), then, off the response path, the team's Slack message and the capture.
 */
export async function sendFeedback(raw: unknown): Promise<Envelope<{ id: string }>> {
  try {
    const guarded = await guard(raw, {
      schema: FeedbackInput,
      limit: { key: "/api/v2/feedbacks", max: 5 },
      messages: { invalid_input: "Please provide feedback before submitting." },
    });
    const { comment, attachments } = guarded.input;
    const sender = await requestSender(guarded);
    const reply = await callService(submitFeedback, { sender, rating: 5, comment, attachments }, (r) => {
      if (!r.ok) {
        if (r.error.code === "uploads_unavailable") return { message: ATTACHMENTS_DOWN };
        return { message: r.error.code === "internal" ? "We couldn't send your feedback. Please try again." : undefined };
      }
      after(() => postFeedback(5, comment, sender, r.data.attachments));
      after(() => captureServerEvent(ANALYTICS_EVENTS.feedback.submitted, { attachments: r.data.attachments.length, signed_in: !!sender.profileId }));
      return { data: { id: r.data.id }, message: "Thanks for your feedback!" };
    });
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

/*
 * The ⌘K empty state's three rows: trending nominations, "hot speakers" and "rising podcasts", each
 * the discovery ranking over the 30-day trending window (TRENDING_PERIOD_DAYS), content tier, shared
 * by every viewer. Each cached read runs its service through `callService` inside `nullOnFailure`
 * (a failure is held for seconds, never thrown from the cache fill); each action is `guard` (its
 * former route's limit) and the cached read. A hidden nomination is in no ranking and no count (SQL).
 */
const NoInput = z.undefined();
type Row<T> = { data: T; message?: string };

async function trendingRow(): Promise<Row<HottestNomination[]> | null> {
  "use cache";
  cacheLife("content");
  return nullOnFailure(
    "search trending",
    () => callService(listHottestNominations, { recentDays: TRENDING_PERIOD_DAYS, limit: ROW_SIZE }, (r) => (r.ok ? { data: r.data.map(toDeckNomination) } : {})),
    { page: "search" },
  );
}

async function hotSpeakersRow(): Promise<Row<RankedSpeaker[]> | null> {
  "use cache";
  cacheLife("content");
  return nullOnFailure("search speakers", () => callService(rankSpeakers, { sort: "month", limit: ROW_SIZE }), { page: "search" });
}

async function risingPodcastsRow(): Promise<Row<RankedPodcast[]> | null> {
  "use cache";
  cacheLife("content");
  return nullOnFailure("search podcasts", () => callService(rankPodcasts, { sort: "window", windowDays: TRENDING_PERIOD_DAYS, limit: ROW_SIZE }), {
    page: "search",
  });
}

/** A held failure (`null`) as the row's refusal, worded for the viewer (already logged in the read). */
function rowOrRefusal<T>(row: Row<T> | null, message: string): Row<T> {
  if (row) return row;
  const error = new AppError("search_unavailable");
  error.userMessage = message;
  error.handled = true;
  throw error;
}

/** The ⌘K empty state's "trending nominations" row. */
export async function loadSearchTrending(): Promise<Envelope<HottestNomination[]>> {
  try {
    await guard(undefined, { schema: NoInput, limit: { key: "/api/v2/nominations/hottest", max: 60 } });
    return ok(rowOrRefusal(await trendingRow(), "Trending nominations aren't available right now."));
  } catch (error) {
    return toEnvelope(error);
  }
}

/** The ⌘K empty state's "hot speakers" row. */
export async function loadSearchSpeakers(): Promise<Envelope<RankedSpeaker[]>> {
  try {
    await guard(undefined, { schema: NoInput, limit: { key: "/api/v2/kols", max: 60 } });
    return ok(rowOrRefusal(await hotSpeakersRow(), "Speakers aren't available right now."));
  } catch (error) {
    return toEnvelope(error);
  }
}

/** The ⌘K empty state's "rising podcasts" row. */
export async function loadSearchPodcasts(): Promise<Envelope<RankedPodcast[]>> {
  try {
    await guard(undefined, { schema: NoInput, limit: { key: "/api/v2/podcasts", max: 60 } });
    return ok(rowOrRefusal(await risingPodcastsRow(), "Podcasts aren't available right now."));
  } catch (error) {
    return toEnvelope(error);
  }
}
