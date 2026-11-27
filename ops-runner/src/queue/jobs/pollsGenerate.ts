import { randomUUID } from "crypto";
import { defineBackgroundJob } from "../defineBackgroundJob";
import { log } from "../../log";
import { callService } from "@/lib/services/callService";
import { getPollsSettings } from "@/services/appConfig";
import { resolveEnabledArchetypes } from "@/constants/pollArchetypes";
import {
  countOpenPolls,
  createPoll,
  listNominationCandidates,
  listOpenArchetypes,
  listPodcastCandidates,
  listSpeakerCandidates,
  loadOpenPollSubjects,
  mixCandidates,
  type CandidateQuery,
  type PollCandidate,
  type PollSubjectType,
} from "@/services/polls";
import { generatePoll, probeSubject, validateGenerated } from "../../services/polls/generate";
import { errorMessage } from "../../errorMessage";

export const POLLS_GENERATE_TYPE = "polls-generate";

export interface PollsGenerateBody {
  count?: number;
  subjectType?: PollSubjectType;
  archetype?: string;
  debug?: boolean;
  requestedBy?: string;
}

interface PollsGeneratePayload extends PollsGenerateBody {
  jobId: string;
}

export interface PollsGenerateReport {
  generationId: string;
  considered: number;
  /** Skipped because nothing had actually happened to them. */
  skippedNoNews: number;
  /** Rejected by the server-side shape check. */
  rejected: Array<{ subject: string; reason: string }>;
  written: Array<{ slug: string; status: string; subject: string; needsLink: boolean }>;
  failed: Array<{ subject: string; error: string }>;
  stoppedAtCap: boolean;
}

/**
 * One generation run.
 *
 * The order is the design: real subjects first (the FK is in hand before a
 * token is spent), then a grounded probe per subject, then a poll written only
 * from what the probe actually found. A subject with no news is skipped, which
 * is what keeps "trending" honest — and it is counted in the report, so a run
 * that skips everything reads as "nothing happened this week" rather than as a
 * silent failure.
 */
export async function runPollsGenerate(payload: PollsGeneratePayload): Promise<PollsGenerateReport> {
  const { data: settings } = await callService(getPollsSettings, undefined);
  const generationId = randomUUID();
  const report: PollsGenerateReport = {
    generationId,
    considered: 0,
    skippedNoNews: 0,
    rejected: [],
    written: [],
    failed: [],
    stoppedAtCap: false,
  };

  if (!settings.enabled) {
    log.info("[polls-generate] disabled by settings; nothing to do");
    return report;
  }

  const { data: alreadyOpen } = await callService(countOpenPolls, undefined);
  const room = Math.max(settings.maxOpen - alreadyOpen, 0);
  if (room === 0) {
    report.stoppedAtCap = true;
    log.info(`[polls-generate] at cap (${alreadyOpen}/${settings.maxOpen}); nothing to do`);
    return report;
  }

  const target = Math.min(payload.count ?? settings.pollsPerRun, room);
  const candidateOpts: CandidateQuery = {
    windowDays: settings.candidateWindowDays,
    minVotes: settings.minSubjectVotes,
    maxOpenPerShow: settings.maxOpenPerShow,
    // Over-fetch: most candidates will have no news, and a run that asked for
    // exactly `target` subjects would almost always come back short.
    limit: target * 3,
    // One picture of what is already open, shared by all three pools — a person
    // reachable as both a nomination and a speaker is one subject, and the
    // per-column FKs cannot see that on their own.
    openSubjects: (await callService(loadOpenPollSubjects, undefined)).data,
  };

  const pools: Record<PollSubjectType, PollCandidate[]> = {
    nomination: [],
    speaker: [],
    podcast: [],
  };
  const wanted: PollSubjectType[] = payload.subjectType
    ? [payload.subjectType]
    : ["nomination", "speaker", "podcast"];

  for (const type of wanted) {
    try {
      if (type === "nomination") pools.nomination = (await callService(listNominationCandidates, candidateOpts)).data;
      if (type === "speaker") pools.speaker = (await callService(listSpeakerCandidates, candidateOpts)).data;
      if (type === "podcast") pools.podcast = (await callService(listPodcastCandidates, candidateOpts)).data;
    } catch (e) {
      log.warn(`[polls-generate] ${type} candidates failed: ${errorMessage(e)}`);
    }
  }

  const mix = payload.subjectType
    ? ({ nomination: 0, speaker: 0, podcast: 0, [payload.subjectType]: 1 } as Record<PollSubjectType, number>)
    : settings.subjectMix;
  const candidates = mixCandidates(pools, mix, target * 3);
  report.considered = candidates.length;

  const { data: openKeys } = await callService(listOpenArchetypes, undefined);
  // Every shape in the registry minus what the admin turned off, so a shape
  // added after the config was saved is usable instead of frozen out.
  const enabled = payload.archetype ? [payload.archetype] : resolveEnabledArchetypes(settings);
  const providerOverride = settings.provider || undefined;
  // The caller may force debug on; the setting is the default. Never the other
  // way round — a caller must not be able to turn debug OFF for a run.
  const debug = payload.debug === true || settings.debugMode;

  let seed = 0;
  for (const candidate of candidates) {
    if (report.written.length >= target) break;
    seed += 1;

    try {
      const { probe, stats: probeStats } = await probeSubject(
        candidate,
        settings.freshnessDays,
        providerOverride,
        debug,
      );

      // The load-bearing skip. No news means no poll — never a poll written
      // from the model's general knowledge and labelled trending.
      if (!probe.has_news || probe.items.length === 0) {
        report.skippedNoNews += 1;
        continue;
      }

      const generated = await generatePoll(
        candidate,
        probe,
        openKeys,
        enabled,
        seed,
        providerOverride,
        debug,
      );
      if (!generated) {
        report.rejected.push({ subject: candidate.name, reason: "no_archetype_for_subject" });
        continue;
      }

      const verdict = validateGenerated(generated.poll, {
        requireEvidence: settings.requireEvidence,
        optionCountMin: settings.optionCountMin,
        optionCountMax: settings.optionCountMax,
      });
      if (!verdict.ok) {
        report.rejected.push({ subject: candidate.name, reason: verdict.reason ?? "invalid" });
        continue;
      }

      const { data: written } = await callService(createPoll, {
        candidate,
        poll: generated.poll,
        archetypeKey: generated.archetype.key,
        // A poll about a show is about what that show is about. When generation
        // returns nothing the registry recognises, inherit the subject's own
        // taxonomy rather than publishing an uncategorised poll.
        categories: verdict.categories.length ? verdict.categories : candidate.categories,
        generationId,
        autoPublish: settings.autoPublish,
        requireLinkedOptions: settings.requireLinkedOptions,
        modelMeta: {
          probe: probeStats,
          generate: generated.stats,
          archetype: generated.archetype.key,
          requested_by: payload.requestedBy ?? "schedule",
          debug,
        },
      });

      openKeys.push(generated.archetype.key);
      report.written.push({
        slug: written.slug,
        status: written.status,
        subject: candidate.name,
        needsLink: written.needsLink,
      });
    } catch (e) {
      report.failed.push({ subject: candidate.name, error: errorMessage(e) });
      log.warn(`[polls-generate] ${candidate.name} failed: ${errorMessage(e)}`);
    }
  }

  log.info(
    `[polls-generate] considered=${report.considered} written=${report.written.length} ` +
      `skippedNoNews=${report.skippedNoNews} rejected=${report.rejected.length} failed=${report.failed.length}`,
  );
  return report;
}

export const pollsGenerateJob = defineBackgroundJob<PollsGenerateBody, PollsGeneratePayload>({
  type: POLLS_GENERATE_TYPE,
  concurrency: 1,
  work: async (payload) => {
    const report = await runPollsGenerate(payload);
    return { result: report, stats: { written: report.written.length } };
  },
});
