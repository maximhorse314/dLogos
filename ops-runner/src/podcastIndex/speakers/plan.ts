// ops-runner/src/podcastIndex/speakers/plan.ts
// Spec §6.2 Steps 1–3 and the Step 5 eligibility check for one episode, with
// no writes. The speakers job writes the plan (write.ts); the gold evaluation
// script only reads it.
import type { NameSource, ResolutionMethod, SpeakerResolution, SpeakerRole, SpeakerSettings } from "@/schemas/podcast-index";
import { JobFailure } from "../jobs/failure";
import { buildCandidates } from "./candidates";
import { identifyEligible } from "./eligibility";
import { labelStats, type LabelStat } from "./labels";
import type { Generate, LlmUsage } from "./llm";
import { nameLabels } from "./naming";
import { isPublicFigure, profileName, type ResolverProfile } from "./profiles";
import type { IdentifyState, SpeakerRepo } from "./repo";
import { resolveLabels, type LabelToResolve, type Resolved, type Tiebreak } from "./resolve";
import type { CandidateScore, ScoreContext } from "./score";
import { breakTie } from "./tiebreak";
import { creditedIn, extractDlogosSlugs, extractXHandles, nameNorm } from "./text";

/** One row for writeEpisodeSpeakers (services/podcastIndex `SpeakerRowWrite`). */
export interface PlannedRow {
  label: string;
  name: string;
  name_norm: string;
  role: SpeakerRole;
  speaking_ms: number;
  turns: number;
  first_spoken_ms: number;
  name_source: NameSource;
  profile_id: string | null;
  resolution: SpeakerResolution;
  resolution_method: ResolutionMethod | null;
  confidence: number | null;
  candidates: CandidateScore[] | null;
  evidence: string | null;
  descriptor: string | null;
  identity: unknown;
}

export interface IdentifyRequest {
  podcast_id: string;
  name_norm: string;
  name: string;
  descriptor: string | null;
  episode_id: string;
}

export interface EpisodeSpeakerPlan {
  episodeId: string;
  podcastId: string;
  rows: PlannedRow[];
  speakerMap: Record<string, string>;
  identify: IdentifyRequest[];
  usage: LlmUsage[];
  skipped: "no_segments" | "all_locked" | null;
}

export interface PlanDeps {
  repo: SpeakerRepo;
  generate: Generate;
  settings: SpeakerSettings;
  warn?: (message: string, data: Record<string, unknown>) => void;
}

const idSet = (profiles: ResolverProfile[]) => new Set(profiles.map((p) => p.id));

export async function planEpisodeSpeakers(deps: PlanDeps, episodeId: string): Promise<EpisodeSpeakerPlan> {
  const { repo, settings } = deps;
  const ep = await repo.loadEpisode(episodeId);
  if (!ep) throw new JobFailure("episode_missing", "episode not found", true);
  const plan: EpisodeSpeakerPlan = { episodeId, podcastId: ep.podcast_id, rows: [], speakerMap: {}, identify: [], usage: [], skipped: null };

  const segments = await repo.loadSegments(episodeId);
  const stats = labelStats(segments);
  if (stats.length === 0) return { ...plan, skipped: "no_segments" };

  // Admin decisions stand: a locked row keeps its name, and its profile is taken.
  const locked = (await repo.loadExistingRows(episodeId)).filter((r) => r.locked && r.label);
  for (const r of locked) plan.speakerMap[r.label as string] = r.name;
  const lockedLabels = new Set(locked.map((r) => r.label as string));
  const open = stats.filter((s) => !lockedLabels.has(s.label));
  if (open.length === 0) return { ...plan, skipped: "all_locked" };

  const [hosts, prior, nominees, showAliases, states, noteHandles, noteLinks] = await Promise.all([
    repo.loadHosts(ep.podcast_id),
    repo.loadPriorProfiles(ep.podcast_id, ep.id),
    repo.loadNominees(ep.podcast_id),
    repo.loadShowAliases(ep.podcast_id),
    repo.loadIdentifyStates(ep.podcast_id),
    repo.findProfilesByHandles(extractXHandles(ep.description)),
    repo.findProfilesBySlugs(extractDlogosSlugs(ep.description)),
  ]);
  const identifiedIds = states
    .filter((s) => s.status === "done" && s.outcome === "linked" && s.profile_id)
    .map((s) => s.profile_id as string);
  const identified = await repo.loadProfiles(identifiedIds);

  const candidates = buildCandidates({ hosts, noteHandles, noteLinks, nominees, prior, identified, showAliases, title: ep.title, description: ep.description });
  const naming = await nameLabels(deps.generate, {
    podcastName: ep.podcast_name ?? "",
    title: ep.title,
    description: ep.description,
    candidates,
    stats: open,
    segments,
  });
  plan.usage.push(naming.usage);

  const named = naming.named.filter((n) => n.name);
  const [byName, globalAliases] = await Promise.all([
    repo.findProfilesByName(Array.from(new Set(named.filter((n) => n.fullName).map((n) => n.name as string)))),
    repo.loadGlobalAliases(Array.from(new Set(named.flatMap((n) => [nameNorm(n.name as string), n.spokenNorm as string])))),
  ]);
  const profiles = new Map<string, ResolverProfile>();
  for (const p of [...hosts, ...noteHandles, ...noteLinks, ...nominees, ...prior, ...identified, ...showAliases.map((a) => a.profile), ...byName, ...globalAliases.map((a) => a.profile)]) {
    if (!profiles.has(p.id)) profiles.set(p.id, p);
  }
  const pool = Array.from(profiles.values());
  const sets = {
    hostIds: idSet(hosts),
    nomineeIds: idSet(nominees),
    priorIds: idSet(prior),
    identifiedIds: new Set(identifiedIds),
    noteHandleIds: idSet(noteHandles),
    noteLinkIds: idSet(noteLinks),
  };

  const items: LabelToResolve[] = named.map((n) => {
    const name = n.name as string;
    const norm = nameNorm(name);
    const spoken = n.spokenNorm as string;
    const hit = (a: { alias_norm: string }) => a.alias_norm === norm || a.alias_norm === spoken;
    const ctx: ScoreContext = {
      nameNorm: norm,
      spokenNorm: spoken,
      fullName: n.fullName,
      descriptor: n.descriptor,
      credited: creditedIn(name, ep.title, ep.description),
      showCategories: ep.podcast_categories,
      ...sets,
      showAliasIds: idSet(showAliases.filter(hit).map((a) => a.profile)),
      globalAliasIds: idSet(globalAliases.filter(hit).map((a) => a.profile)),
      publicExactCount: byName.filter((p) => nameNorm(profileName(p)) === norm && isPublicFigure(p)).length,
    };
    return {
      label: n.label,
      ctx,
      pool,
      tiebreakInput: { name, descriptor: n.descriptor, evidence: n.evidence ?? "", showName: ep.podcast_name ?? "", episodeTitle: ep.title },
      speakingMs: open.find((s) => s.label === n.label)?.speakingMs ?? 0,
    };
  });

  const tiebreak: Tiebreak = async (input, a, b) => {
    try {
      const r = await breakTie(deps.generate, input, a, b);
      plan.usage.push(r.usage);
      return r.profileId;
    } catch (err) {
      deps.warn?.("podcast-index: tiebreak failed, leaving the row ambiguous", { episode: episodeId, error: err instanceof Error ? err.message : String(err) });
      return null;
    }
  };
  const taken = new Set(locked.map((r) => r.profile_id).filter((id): id is string => Boolean(id)));
  const resolved = new Map(
    (await resolveLabels(items, { threshold: settings.linkThreshold, margin: settings.linkMargin, taken }, tiebreak)).map((r) => [r.label, r]),
  );

  const stateByNorm = new Map<string, IdentifyState | "queued_now">(states.map((s) => [s.name_norm, s]));
  const statByLabel = new Map<string, LabelStat>(open.map((s) => [s.label, s]));
  // Profiles this episode already uses: a voice whose best match is one of
  // them is a duplicate (a split diarization label), not a new person.
  const usedHere = new Set(taken);
  for (const r of resolved.values()) if (r.resolution === "resolved" && r.profileId) usedHere.add(r.profileId);

  for (const n of naming.named) {
    const st = statByLabel.get(n.label) as LabelStat;
    const base = {
      label: n.label,
      role: n.role,
      speaking_ms: st.speakingMs,
      turns: st.turns,
      first_spoken_ms: st.firstSpokenMs,
      evidence: n.evidence,
      descriptor: n.descriptor || null,
    };
    if (!n.name) {
      plan.rows.push({ ...base, name: st.display, name_norm: nameNorm(st.display) || st.label.toLowerCase(), name_source: "transcript", profile_id: null, resolution: "unnamed", resolution_method: null, confidence: null, candidates: null, identity: null });
      plan.speakerMap[n.label] = st.display;
      continue;
    }
    const r = resolved.get(n.label) as Resolved;
    const norm = nameNorm(n.name);
    const row = { ...base, name: n.name, name_norm: norm, name_source: n.nameSource, candidates: r.candidates.length > 0 ? r.candidates : null };

    if (r.resolution === "resolved" && r.profileId) {
      const p = profiles.get(r.profileId);
      plan.rows.push({ ...row, profile_id: r.profileId, resolution: "resolved", resolution_method: r.method, confidence: r.confidence, identity: null });
      plan.speakerMap[n.label] = (p && profileName(p)) || n.name;
      continue;
    }

    plan.speakerMap[n.label] = n.name;
    let resolution: SpeakerResolution = r.resolution;
    let identity: unknown = null;
    const eligible =
      r.resolution === "unmatched" &&
      !r.candidates.some((c) => usedHere.has(c.profile_id)) &&
      identifyEligible(
        { role: n.role, name: n.name, spokenNorm: n.spokenNorm, fullName: n.fullName, speakingMs: st.speakingMs, credited: creditedIn(n.name, ep.title, ep.description) },
        settings.creation.minSpeakingMs,
      );
    if (eligible) {
      const state = stateByNorm.get(norm);
      // A failed identification (a search outage, a vendor error) is tried again the next time an
      // episode brings the name up; otherwise one bad hour would drop the guest for good.
      const retryFailed = state !== undefined && state !== "queued_now" && state.status === "failed";
      if (state === undefined || retryFailed) {
        resolution = "identifying";
        plan.identify.push({ podcast_id: ep.podcast_id, name_norm: norm, name: n.name, descriptor: n.descriptor || null, episode_id: ep.id });
        stateByNorm.set(norm, "queued_now");
      } else if (state === "queued_now" || state.status === "queued" || state.status === "running") {
        resolution = "identifying";
      } else if (state.status === "done" && state.outcome === "not_found") {
        resolution = "not_found";
      } else if (state.status === "done" && state.outcome === "needs_review") {
        resolution = "needs_review";
        identity = state.identity;
      }
      // identified as a profile that did not clear the bar here: stays unmatched for review.
    }
    plan.rows.push({ ...row, profile_id: null, resolution, resolution_method: null, confidence: null, identity });
  }
  return plan;
}
