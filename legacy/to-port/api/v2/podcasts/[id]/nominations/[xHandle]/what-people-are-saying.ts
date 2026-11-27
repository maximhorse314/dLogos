// pages/api/v2/podcasts/[id]/nominations/[xHandle]/what-people-are-saying.ts
//
// Public GET endpoint that returns the AI-seeded "What People Are Saying" topic
// (if it exists) and its top-level comments for a given podcast + nominee.
//
// The seed-comments endpoint stores one pinned topic per nomination with:
//   title = "What People Are Saying"
//   podcast_id = <id>
//   speaker_profile_id = <profiles.id for the nominee>
//   source = 'ai'
// ...and inserts top-level `topic_comments` rows under that topic (all
// authored by the shared seeder profile). We look up the nominee's profile
// first and filter by speaker_profile_id so the feed works for X-less
// nominees too. If the profile is not found, we return an empty list (same
// semantics as a topic not found — 200 with empty comments).

import type { NextApiRequest, NextApiResponse } from "next";
import { z } from "zod";
import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { withPublicReadApi } from "@/utils/apiSecurity";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { formatTwitterHandle } from "@/utils/utils";
import { resolveNomineeIdentifier } from "@/services/nomineeProfileService";
import { ApiResponse } from "@/types/api";

const PINNED_TOPIC_TITLE = "What People Are Saying";

const QuerySchema = z.object({
  id: z.string().uuid("Invalid podcast ID"),
  xHandle: z.string().min(1, "Invalid speaker handle"),
});

interface WhatPeopleAreSayingComment {
  id: string;
  content: string;
  created_at: string;
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse>
) {
  if (req.method !== "GET") {
    return res.status(405).json(errorResponse("Method not allowed"));
  }

  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) {
    return;
  }

  const queryResult = QuerySchema.safeParse(req.query);
  if (!queryResult.success) {
    return res
      .status(400)
      .json(errorResponse(`Invalid parameters: ${queryResult.error.message}`));
  }

  const { id: podcastId, xHandle } = queryResult.data;
  const normalizedHandle = formatTwitterHandle(xHandle);
  if (!normalizedHandle) {
    return res.status(400).json(errorResponse("Invalid x_handle"));
  }

  const supabase = createBackendSupabaseClient(req);

  try {
    // 0. Resolve nominee profile (slug or handle). Unknown identifiers return
    // empty list (same semantics as "no pinned topic found") rather than 404.
    const nomineeProfile = await resolveNomineeIdentifier(xHandle);
    if (!nomineeProfile) {
      return res
        .status(200)
        .json(successResponse({ topic_id: null, comments: [] }));
    }

    // 1. Look up the pinned topic. Filter on source='ai' so a human topic
    // that happens to share the same title doesn't get mistaken for the
    // pinned seeded one.
    const { data: topicRows, error: topicErr } = await supabase
      .from("topics")
      .select("id")
      .eq("podcast_id", podcastId)
      .eq("speaker_profile_id", nomineeProfile.id)
      .eq("title", PINNED_TOPIC_TITLE)
      .eq("source", "ai")
      .limit(1);

    if (topicErr) {
      console.error("[what-people-are-saying] Topic lookup error:", topicErr);
      return res
        .status(500)
        .json(errorResponse("fetch_topic_failed", "Couldn't fetch topic. Please try again."));
    }

    if (!topicRows || topicRows.length === 0) {
      return res
        .status(200)
        .json(successResponse({ topic_id: null, comments: [] }));
    }

    const topicId = topicRows[0].id;

    // 2. Fetch top-level comments for that topic
    const { data: comments, error: commentsErr } = await supabase
      .from("topic_comments")
      .select("id, content, created_at")
      .eq("topic_id", topicId)
      .is("parent_id", null)
      .order("created_at", { ascending: true });

    if (commentsErr) {
      console.error("[what-people-are-saying] Comments fetch error:", commentsErr);
      return res
        .status(500)
        .json(errorResponse("fetch_comments_failed", "Couldn't fetch comments. Please try again."));
    }

    const response: WhatPeopleAreSayingComment[] = (comments || []).map((c) => ({
      id: c.id,
      content: c.content,
      created_at: c.created_at,
    }));

    return res
      .status(200)
      .json(successResponse({ topic_id: topicId, comments: response }));
  } catch (error) {
    console.error("[what-people-are-saying] Unexpected error:", error);
    return res.status(500).json(errorResponse("Internal server error"));
  }
}
