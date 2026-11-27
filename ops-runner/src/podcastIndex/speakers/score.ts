// ops-runner/src/podcastIndex/speakers/score.ts
// Deterministic speaker-to-profile scoring (spec §6.2 Step 3). Pure. The
// WEIGHTS are initial values, tuned on the gold set. The HARD RULES are not
// weights: each line tagged "rule:" is removed by the mutation check in the
// plan and a named test fails when it is gone.
import type { ResolutionMethod } from "@/schemas/podcast-index";
import { isPublicFigure, profileName, type ResolverProfile } from "./profiles";
import { fold, nameNorm } from "./text";

export const WEIGHTS = {
  handle: 0.95,
  link: 0.95,
  showAlias: 0.7,
  exactName: 0.45,
  globalAlias: 0.4,
  identified: 0.35,
  host: 0.3,
  nominee: 0.2,
  credited: 0.2,
  prior: 0.15,
  uniqueName: 0.15,
  publicFigure: 0.05,
  categoryOverlap: 0.05,
  bioOverlap: 0.05,
} as const;
export type Feature = keyof typeof WEIGHTS;

/** Identity features: something that says this profile IS this name. The strongest one is the base. */
const IDENTITY: Feature[] = ["handle", "link", "showAlias", "exactName", "globalAlias"];
const BONUS: Feature[] = ["identified", "host", "nominee", "credited", "prior", "uniqueName", "publicFigure", "categoryOverlap", "bioOverlap"];

export interface ScoreContext {
  /** nameNorm of the verified name. */
  nameNorm: string;
  /** What the episode actually said: the full name, or the one token it used. */
  spokenNorm: string;
  fullName: boolean;
  descriptor: string;
  /** The full name appears in the title or description. */
  credited: boolean;
  showCategories: string[];
  hostIds: Set<string>;
  nomineeIds: Set<string>;
  priorIds: Set<string>;
  identifiedIds: Set<string>;
  noteHandleIds: Set<string>;
  noteLinkIds: Set<string>;
  showAliasIds: Set<string>;
  globalAliasIds: Set<string>;
  /** Public figures whose name equals nameNorm. */
  publicExactCount: number;
}

export interface ScoredProfile {
  profile: ResolverProfile;
  score: number;
  method: ResolutionMethod | null;
  features: Feature[];
}

export interface CandidateScore {
  profile_id: string;
  score: number;
  features: Feature[];
}

const words4 = (s: string) => fold(s).split(/[^a-z0-9]+/).filter((w) => w.length >= 4);
const lastToken = (s: string) => s.split(" ").filter(Boolean).pop() ?? "";
const round3 = (n: number) => Math.round(n * 1000) / 1000;

export function scoreProfile(p: ResolverProfile, ctx: ScoreContext): ScoredProfile {
  const pNorm = nameNorm(profileName(p));
  // A handle or link in the notes says this person is in the episode, not
  // that they are THIS voice: it counts only when the surname matches too.
  const sameSurname = pNorm !== "" && lastToken(pNorm) === lastToken(ctx.nameNorm);
  const exactName = ctx.fullName && pNorm === ctx.nameNorm;
  const f: Record<Feature, boolean> = {
    handle: ctx.noteHandleIds.has(p.id) && sameSurname,
    link: ctx.noteLinkIds.has(p.id) && sameSurname,
    showAlias: ctx.showAliasIds.has(p.id),
    exactName,
    globalAlias: ctx.globalAliasIds.has(p.id),
    identified: ctx.identifiedIds.has(p.id),
    host: ctx.hostIds.has(p.id),
    nominee: ctx.nomineeIds.has(p.id),
    credited: ctx.credited && exactName,
    prior: ctx.priorIds.has(p.id),
    uniqueName: exactName && ctx.publicExactCount === 1 && isPublicFigure(p),
    publicFigure: isPublicFigure(p),
    categoryOverlap: (p.categories ?? []).some((c) => ctx.showCategories.includes(c)),
    bioOverlap: words4(ctx.descriptor).some((w) => words4(p.bio ?? "").includes(w)),
  };
  const none: ScoredProfile = { profile: p, score: 0, method: null, features: [] };
  const tokens = ctx.spokenNorm.split(" ").filter(Boolean).length;

  if (!(f.handle || f.link || f.showAlias || f.exactName || (f.globalAlias && tokens >= 2))) return none;
  if (tokens < 2 && !f.showAlias) return none; // rule:single-token
  if (!f.handle && !f.link && !f.showAlias && !(f.host || f.nominee || f.publicFigure)) return none; // rule:fan

  const base = Math.max(...IDENTITY.map((k) => (f[k] ? WEIGHTS[k] : 0)));
  const bonus = BONUS.reduce((sum, k) => sum + (f[k] ? WEIGHTS[k] : 0), 0);
  const method: ResolutionMethod = f.handle
    ? "x_handle"
    : f.link
      ? "notes_link"
      : f.showAlias
        ? "show_alias"
        : f.identified
          ? "web_search"
          : f.host && f.exactName
            ? "host_registry"
            : f.exactName
              ? "exact_name"
              : "alias";
  return {
    profile: p,
    score: Math.min(1, round3(base + bonus)),
    method,
    features: (Object.keys(f) as Feature[]).filter((k) => f[k]),
  };
}

export type Decision =
  | { kind: "link"; top: ScoredProfile; lead: number }
  | { kind: "tiebreak"; top: ScoredProfile; second: ScoredProfile }
  | { kind: "none" };

export function decide(scored: ScoredProfile[], threshold: number, margin: number): Decision {
  const ranked = scored
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score || a.profile.id.localeCompare(b.profile.id));
  const [top, second] = ranked;
  if (!top) return { kind: "none" };
  if (top.score < threshold) return { kind: "none" }; // rule:threshold
  const lead = round3(top.score - (second?.score ?? 0));
  if (second && lead < margin) return { kind: "tiebreak", top, second }; // rule:margin
  return { kind: "link", top, lead };
}

export function topCandidates(scored: ScoredProfile[], n = 3): CandidateScore[] {
  return scored
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score || a.profile.id.localeCompare(b.profile.id))
    .slice(0, n)
    .map((s) => ({ profile_id: s.profile.id, score: s.score, features: s.features }));
}
