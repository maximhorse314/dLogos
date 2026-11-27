"use server";

import { z } from "zod";
import { after } from "next/server";
import type { Envelope } from "@/types/api";
import { reportError } from "@/lib/errors";
import { submitSeedingEnsure } from "@/services/opsRunner";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { captureServerEvent } from "@/lib/analytics/server";
import { guard, ok, toEnvelope } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { PanelFormSubmissionSchema } from "@/schemas/podcastFormResponse";
import { listPublicSignatures } from "@/services/votes";
import { savePanelResponse } from "@/services/podcasts";
import { autoseedMissing, type AutoseedSuggestion } from "@/services/seeding";

/**
 * The podcast page's own Server Actions over its services, each `guard` → `callService` → effects:
 * the voters dialog, the event form, the suggest dialog's AI suggestions. The page's `data-action`
 * clicks (favourite, topic upvote, episode save) run the shared actions (`./pageActions.ts`); voting,
 * nominating and rallying are links into the nominate flow, not actions.
 */

const VotersInput = z.object({
  podcastId: z.string().uuid(),
  handle: z.string().trim().min(1).max(200),
  /** The previous page's `nextCursor`; null for the first page. */
  cursor: z.string().max(200).nullable(),
});

/** One voter as the voters dialog shows them: public only, newest first. */
export interface NomineeVoter {
  id: string;
  displayName: string;
  comment: string | null;
  createdAt: string | null;
  source: string;
  contentUrl: string | null;
  signer: { slug: string | null; xHandle: string | null; imageUrl: string | null } | null;
}

/** A nominee's public voters, 30 a page (`services/votes` `listPublicSignatures`); the first page is counted. */
export async function loadNomineeVoters(raw: unknown): Promise<Envelope<{ voters: NomineeVoter[]; nextCursor: string | null; total?: number }>> {
  try {
    const { input } = await guard(raw, {
      schema: VotersInput,
      limit: { key: "/api/v2/podcasts/[id]/nominations/[xHandle]/signatures", max: 60 },
      messages: { invalid_input: "We couldn't load the voters." },
    });
    const reply = await callService(listPublicSignatures, { podcastId: input.podcastId, nominee: input.handle, cursor: input.cursor, limit: 30 }, (r) => {
      if (!r.ok) return { message: "We couldn't load the voters." };
      const voters = (r.data?.rows ?? []).map((v) => ({
        id: v.id,
        displayName: v.displayName,
        comment: v.comment,
        createdAt: v.createdAt,
        source: v.source,
        contentUrl: v.contentUrl,
        signer: v.signer ? { slug: v.signer.slug, xHandle: v.signer.xHandle, imageUrl: v.signer.imageUrl } : null,
      }));
      return { data: { voters, nextCursor: r.data?.nextCursor ?? null, ...(r.data?.total !== undefined ? { total: r.data.total } : {}) } };
    });
    return ok(reply as { data: { voters: NomineeVoter[]; nextCursor: string | null; total?: number } });
  } catch (error) {
    return toEnvelope(error);
  }
}

const PANEL_FAILED = "We couldn't send that. Please try again.";
const PANEL_CHECK = "Some of that didn't go through. Check the form and try again.";
const PanelFormInput = z.object({ podcastSlug: z.string().trim().min(1).max(200), form: PanelFormSubmissionSchema });

/** The form's own sentence for a refused submission: the name or email field's, else the generic one. */
function panelRefusal(raw: unknown): string {
  const issue = PanelFormSubmissionSchema.safeParse(raw).error?.issues[0];
  if (issue?.path[0] === "website") return PANEL_FAILED;
  return issue && (issue.path[0] === "name" || issue.path[0] === "email") ? issue.message : PANEL_CHECK;
}

/**
 * A podcast event's question form (`services/podcasts` `savePanelResponse`). No sign-in needed
 * (people fill it in at the venue); a signed-in fan's profile is attached from the identity cookie.
 * The venue shares one wifi IP, so the limit is loose.
 */
export async function submitPanelForm(podcastSlug: unknown, raw: unknown): Promise<Envelope<{ id: string }>> {
  try {
    const { input, viewer } = await guard(
      { podcastSlug, form: raw },
      { schema: PanelFormInput, limit: { key: "podcast-event-form", max: 60 }, messages: { invalid_input: panelRefusal(raw) } },
    );
    const { form } = input;
    const reply = await callService(savePanelResponse, { podcastSlug: input.podcastSlug, form, profileId: viewer?.profile_id ?? null }, (r) => {
      if (!r.ok) {
        if (r.error.code === "not_found") return { message: "This form isn't available." };
        return { message: r.error.code === "invalid_input" ? (r.error.details?.field === "website" ? PANEL_FAILED : PANEL_CHECK) : PANEL_FAILED };
      }
      const { event, asked, id, podcastId } = r.data;
      after(() =>
        captureServerEvent(ANALYTICS_EVENTS.podcastForms.submitted, {
          form_key: form.formKey,
          podcast_id: podcastId,
          surface: form.source,
          has_question: !!form.question,
          question_for: form.question ? form.questionFor : null,
          involvement: form.involvement,
          has_context: !!form.context,
        }),
      );
      return { data: { id }, message: asked ? event.questionSaved : `Thanks. The ${event.showName} team has your details.` };
    });
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

/**
 * The suggest dialog's AI suggestions for the show (`services/seeding` `autoseedMissing`): the show's
 * existing AI topics; whatever the show is missing is asked of ops-runner off the response path.
 */
export async function loadTopicSuggestions(podcastId: unknown): Promise<Envelope<{ suggestions: AutoseedSuggestion[] }>> {
  try {
    const { input } = await guard({ podcastId }, { schema: z.object({ podcastId: z.string().uuid() }), limit: { key: "/api/v2/autoseed", max: 60 }, messages: { invalid_input: "We couldn't load suggestions." } });
    const reply = await callService(autoseedMissing, input, (r) => {
      if (!r.ok) return { message: "We couldn't load suggestions." };
      const seed = r.data.seed;
      if (seed) after(() => submitSeedingEnsure(seed).then(() => undefined, (err) => reportError(err, { where: "suggest dialog seed" })));
      return { data: { suggestions: r.data.suggestions }, message: seed ? "Preparing missing content." : undefined };
    });
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}
