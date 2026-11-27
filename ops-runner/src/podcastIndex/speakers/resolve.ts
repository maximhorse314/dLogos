// ops-runner/src/podcastIndex/speakers/resolve.ts
// Spec §6.2 Step 3: score every label's pool, then assign by score, highest
// first, so a profile can belong to only one voice per episode. Locked rows'
// profiles arrive already taken.
import type { ResolutionMethod } from "@/schemas/podcast-index";
import type { ResolverProfile } from "./profiles";
import { decide, scoreProfile, topCandidates, type CandidateScore, type ScoreContext, type ScoredProfile } from "./score";
import type { TiebreakInput } from "./tiebreak";

export interface LabelToResolve {
  label: string;
  ctx: ScoreContext;
  pool: ResolverProfile[];
  tiebreakInput: TiebreakInput;
  /** Breaks an equal best score: the longer speaker claims the profile first. */
  speakingMs?: number;
}

export interface Resolved {
  label: string;
  profileId: string | null;
  resolution: "resolved" | "ambiguous" | "unmatched";
  method: ResolutionMethod | null;
  confidence: number | null;
  candidates: CandidateScore[];
}

export type Tiebreak = (input: TiebreakInput, a: ResolverProfile, b: ResolverProfile) => Promise<string | null>;

const best = (scored: ScoredProfile[]) => scored.reduce((m, s) => Math.max(m, s.score), 0);

function uniqueById(pool: ResolverProfile[]): ResolverProfile[] {
  const seen = new Map<string, ResolverProfile>();
  for (const p of pool) if (!seen.has(p.id)) seen.set(p.id, p);
  return Array.from(seen.values());
}

export async function resolveLabels(
  items: LabelToResolve[],
  opts: { threshold: number; margin: number; taken: Set<string> },
  tiebreak: Tiebreak,
): Promise<Resolved[]> {
  const scoredItems = items
    .map((it) => ({ it, scored: uniqueById(it.pool).map((p) => scoreProfile(p, it.ctx)) }))
    .sort((a, b) => best(b.scored) - best(a.scored) || (b.it.speakingMs ?? 0) - (a.it.speakingMs ?? 0) || a.it.label.localeCompare(b.it.label));
  const taken = new Set(opts.taken);
  const out = new Map<string, Resolved>();

  for (const { it, scored } of scoredItems) {
    const candidates = topCandidates(scored);
    const unresolved = (resolution: "ambiguous" | "unmatched"): Resolved => ({ label: it.label, profileId: null, resolution, method: null, confidence: null, candidates });
    let open = scored;
    open = open.filter((s) => !taken.has(s.profile.id)); // rule:one-per-episode
    const d = decide(open, opts.threshold, opts.margin);

    if (d.kind === "link") {
      taken.add(d.top.profile.id);
      out.set(it.label, { label: it.label, profileId: d.top.profile.id, resolution: "resolved", method: d.top.method, confidence: d.top.score, candidates });
    } else if (d.kind === "tiebreak") {
      const pick = await tiebreak(it.tiebreakInput, d.top.profile, d.second.profile);
      const chosen = pick === d.top.profile.id ? d.top : pick === d.second.profile.id ? d.second : null;
      if (chosen && !taken.has(chosen.profile.id)) {
        taken.add(chosen.profile.id);
        out.set(it.label, { label: it.label, profileId: chosen.profile.id, resolution: "resolved", method: "llm_tiebreak", confidence: chosen.score, candidates });
      } else {
        out.set(it.label, unresolved("ambiguous"));
      }
    } else {
      out.set(it.label, unresolved("unmatched"));
    }
  }
  return items.map((it) => out.get(it.label) as Resolved);
}
