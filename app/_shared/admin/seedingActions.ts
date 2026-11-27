"use server";

import { z } from "zod";
import type { Envelope } from "@/types/api";
import { guard, ok, toEnvelope } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import {
  candidatePodcasts,
  formatCandidatePodcasts,
  getPrompt,
  listPrompts,
  parseJobIds,
  pollManageJobs,
  pollSeedJob,
  PromptPatchSchema,
  savePrompt,
  submitGenerate,
  submitManageSave,
  type AdminPromptRow,
  type JobPoll,
} from "@/services/seeding";
import type { FeaturedEpisodesForEdit } from "@/services/episodes";
import { hubFeaturedEpisodes } from "@/services/admin";
import type { JobStatus, SubmitResult } from "@/services/opsRunner";
import type { SaveJobResult } from "@/services/seeding";
import { HUB_MESSAGES } from "./guard";

/**
 * THE ADMIN HUB'S SEED AND MANAGE ACTIONS, over `services/seeding`: generate and save through
 * ops-runner, poll the jobs, and the reads the two flows need (prompts, podcast candidates,
 * featured episodes). `guard` verifies the caller's deep access token (`auth: "hub"`); the grant
 * (a dLogos admin, or a manager of the context's podcast) is the service's. Editing a prompt changes
 * it for every podcast and stays dLogos-admin only (`auth: "admin"`).
 *
 * The seed and manage polls keep the routes' high limit (600 a minute): the modal fans out a poll
 * per section every few seconds.
 */

const SEED = "/api/v2/admin/seed";
const MANAGE = "/api/v2/admin/manage";
const UNAVAILABLE = "The seeding service is unavailable. Please try again.";

const hub = (token: unknown, key: string, max: number) => ({ auth: "hub" as const, token, limit: { key, max }, messages: HUB_MESSAGES });

export async function seedJobStatusAction(rawToken: unknown, jobId: unknown): Promise<Envelope<JobStatus>> {
  try {
    const { input, admin } = await guard({ jobId }, { schema: z.object({ jobId: z.string().trim().min(1).max(200) }), ...hub(rawToken, SEED, 600) });
    return ok(await callService(pollSeedJob, { jobId: input.jobId, actor: admin! }, (r) => (r.ok ? {} : { message: r.error.code === "unavailable" ? UNAVAILABLE : undefined })));
  } catch (error) {
    return toEnvelope(error);
  }
}

const GenerateInput = z.object({
  section_id: z.string().min(1).max(100),
  context: z.record(z.unknown()),
  providerOverride: z.string().max(50).optional(),
});

/** Seed's generate: `{ section_id, context, providerOverride? }`. */
export async function submitGenerateAction(rawToken: unknown, body: unknown): Promise<Envelope<SubmitResult>> {
  try {
    const { input, admin } = await guard(body, { schema: GenerateInput, ...hub(rawToken, SEED, 600) });
    const reply = await callService(submitGenerate, { sectionId: input.section_id, context: input.context, providerOverride: input.providerOverride, actor: admin! }, (r) => {
      if (r.ok) return {};
      if (r.error.code === "unavailable") return { message: UNAVAILABLE };
      if (r.error.code === "forbidden") return { message: "You can only change this podcast's pages." };
      if (r.error.code === "invalid_input") return { message: "That section can't be generated for this page." };
      return {};
    });
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

export async function manageJobStatusesAction(rawToken: unknown, jobIds: unknown): Promise<Envelope<Record<string, JobPoll>>> {
  try {
    const { input, admin } = await guard(
      { jobIds: parseJobIds(jobIds) },
      { schema: z.object({ jobIds: z.array(z.string()).min(1) }), ...hub(rawToken, MANAGE, 600), messages: { ...HUB_MESSAGES, invalid_input: "jobId is required" } },
    );
    return ok(await callService(pollManageJobs, { jobIds: input.jobIds, actor: admin! }));
  } catch (error) {
    return toEnvelope(error);
  }
}

const ManageInput = z.object({
  section_id: z.string().min(1).max(100),
  context: z.record(z.unknown()),
  queue: z.unknown().optional(),
  sections: z.unknown().optional(),
  pageConfig: z.unknown().optional(),
  custom_title: z.string().max(300).nullable().optional(),
  postAsDlogos: z.boolean().optional(),
});

/** A content section's queue, a page_config save, or a page_config bundle (`services/seeding` `submitManageSave`). */
export async function submitManageSaveAction(rawToken: unknown, body: unknown): Promise<Envelope<SaveJobResult>> {
  try {
    const { input, admin } = await guard(body, { schema: ManageInput, ...hub(rawToken, MANAGE, 600) });
    const reply = await callService(
      submitManageSave,
      {
        sectionId: input.section_id,
        context: input.context,
        queue: input.queue,
        sections: input.sections,
        pageConfig: input.pageConfig,
        customTitle: input.custom_title,
        hasCustomTitle: !!body && typeof body === "object" && Object.prototype.hasOwnProperty.call(body, "custom_title"),
        postAsDlogos: input.postAsDlogos,
        actor: admin!,
      },
      (r) => {
        if (r.ok) return {};
        if (r.error.code === "unavailable") return { message: "The save service is unavailable. Please try again." };
        if (r.error.code === "forbidden") return { message: "You can only change this podcast's pages." };
        if (r.error.code === "invalid_input") return { message: "Couldn't save your changes. Please check the data and try again." };
        return {};
      },
    );
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

/** Read-only, so podcast managers too: Seed's Configure step and Manage's "Paste from AI" show the active prompts. */
export async function adminPromptsAction(rawToken: unknown): Promise<Envelope<AdminPromptRow[]>> {
  try {
    const { admin } = await guard({}, { schema: z.object({}), ...hub(rawToken, "/api/v2/admin/ai-prompts", 60) });
    return ok(await callService(listPrompts, { actor: admin! }, (r) => (r.ok ? {} : { message: "Couldn't load prompts. Please try again." })));
  } catch (error) {
    return toEnvelope(error);
  }
}

export async function adminPromptAction(rawToken: unknown, key: unknown): Promise<Envelope<AdminPromptRow>> {
  try {
    const { input } = await guard({ key }, { schema: z.object({ key: z.string().min(1).max(200) }), auth: "admin", token: rawToken, limit: { key: "/api/v2/admin/ai-prompts/[key]", max: 60 }, messages: HUB_MESSAGES });
    return ok(await callService(getPrompt, input, (r) => (r.ok || r.error.code !== "not_found" ? {} : { message: `No active prompt for key: ${input.key}` })));
  } catch (error) {
    return toEnvelope(error);
  }
}

/** Upsert: edits the active row in place, or creates it when the key has none yet. */
export async function saveAdminPromptAction(rawToken: unknown, key: unknown, patch: unknown): Promise<Envelope<AdminPromptRow>> {
  try {
    const { input } = await guard(
      { key, patch: patch ?? {} },
      { schema: z.object({ key: z.string().min(1).max(200), patch: PromptPatchSchema }), auth: "admin", token: rawToken, limit: { key: "/api/v2/admin/ai-prompts/[key]", max: 60 }, messages: { ...HUB_MESSAGES, invalid_input: "Those prompt settings aren't valid." } },
    );
    return ok(await callService(savePrompt, input, (r) => (r.ok ? { message: "Prompt saved." } : { message: "Couldn't complete the prompt request. Please try again." })));
  } catch (error) {
    return toEnvelope(error);
  }
}

/**
 * The formatted "candidate podcasts" block (real dLogos shows) for the similar-podcasts prompt, so a
 * manually run prompt also returns slugs that resolve to real pages.
 */
export async function podcastCandidatesAction(rawToken: unknown, podcastId: unknown): Promise<Envelope<{ block: string; count: number }>> {
  try {
    const { input, admin } = await guard({ podcastId }, { schema: z.object({ podcastId: z.string().uuid() }), ...hub(rawToken, "/api/v2/admin/podcast-candidates", 120) });
    const reply = await callService(
      candidatePodcasts,
      { podcastId: input.podcastId, actor: admin! },
      (r) => (r.ok ? { data: { block: formatCandidatePodcasts(r.data), count: r.data.length } } : { message: "Couldn't load podcast candidates. Please try again." }),
    );
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

/** The podcast's featured episodes with their whole breakdown, for Manage's Featured Episode section. */
export async function featuredEpisodesForEditAction(rawToken: unknown, podcastId: unknown): Promise<Envelope<FeaturedEpisodesForEdit>> {
  try {
    const { input, admin } = await guard(
      { podcastId },
      { schema: z.object({ podcastId: z.string().uuid() }), ...hub(rawToken, "/api/v2/admin/podcasts/[id]/featured-episodes", 60), messages: { ...HUB_MESSAGES, invalid_input: "That podcast couldn't be found." } },
    );
    return ok(await callService(hubFeaturedEpisodes, { podcastId: input.podcastId, actor: admin! }, (r) => (r.ok || r.error.code === "forbidden" ? {} : { message: "Couldn't load the featured episode. Try again." })));
  } catch (error) {
    return toEnvelope(error);
  }
}
