"use server";

import { after } from "next/server";
import { z } from "zod";
import type { Envelope } from "@/types/api";
import { SITE_URL } from "@/lib/seo";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { captureServerEvent } from "@/lib/analytics/server";
import { guard, ok, toEnvelope } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { postInquiry, recordInquiry, type InquiryKind } from "@/services/feedback";
import { requestSender } from "@/app/_shared/lib/inquiries";
import { SPONSOR_BUDGETS, SPONSOR_CONTACT_EMAIL, SPONSOR_TOPICS, briefComment } from "./brief";

const text = (max: number) => z.string().trim().max(max);
const BriefInput = z.object({
  brand: text(200).min(1),
  website: text(300),
  name: text(200),
  email: z.string().trim().email().max(254),
  budget: z.enum(SPONSOR_BUDGETS.map((b) => b.id) as [string, ...string[]]).nullable(),
  tier: z.enum(["gold", "silver", "bronze"]).nullable(),
  topics: z.array(z.enum(SPONSOR_TOPICS as unknown as [string, ...string[]])).max(SPONSOR_TOPICS.length),
  conversation: text(300),
  /** A nomination page's path, never a URL. */
  nominationHref: z.string().regex(/^\/podcasts\/[^/\s]+\/guests\/[^/\s]+$/).max(300).nullable(),
  message: text(1000),
  source: z.enum(["form", "estimator"]),
});

/**
 * The sponsor brief: a `feedbacks` row (`recordInquiry`), then, off the response path, a message
 * in the team's feedback Slack channel and the `sponsors.briefSubmitted` capture. Written on the
 * server from the parsed answers (`briefComment`), under the feedback route's own per-IP limit.
 * The reference shape of a Server Action (docs/playbooks/actions.md §2).
 */
export async function sendSponsorBrief(raw: unknown): Promise<Envelope<{ kind: InquiryKind }>> {
  try {
    const { input, viewer, ip } = await guard(raw, {
      schema: BriefInput,
      limit: { key: "/api/v2/feedbacks", max: 5 },
      messages: { invalid_input: "Add your brand and an email we can reply to." },
    });
    const draft = input as Parameters<typeof briefComment>[0];
    const comment = briefComment(draft, SITE_URL);
    const from = await requestSender({ viewer, ip });
    const reply = await callService(recordInquiry, { kind: "sponsor_brief" as const, comment, from }, (r) => {
      if (!r.ok) return { message: `We couldn't send your brief. Email ${SPONSOR_CONTACT_EMAIL} and we'll take it from there.` };
      after(() => postInquiry("sponsor_brief", comment, from));
      after(() =>
        captureServerEvent(ANALYTICS_EVENTS.sponsors.briefSubmitted, {
          source: draft.source,
          tier: draft.tier,
          budget: draft.budget,
          topics_count: draft.topics.length,
          has_conversation: !!draft.conversation,
          has_nomination: !!draft.nominationHref,
          has_message: !!draft.message,
        }),
      );
      return { data: { kind: r.data.kind }, message: "Brief sent. We'll reply within a business day." };
    });
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}
