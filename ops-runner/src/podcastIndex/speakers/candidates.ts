// ops-runner/src/podcastIndex/speakers/candidates.ts
// The people this episode is likely to contain (spec §6.2 Step 1), as the
// naming prompt sees them. Order is strength: hosts, people the show notes
// identify, nominees, recent speakers, identified guests, show aliases, then
// names in the title and description that match no profile above.
import type { SpeakerRole } from "@/schemas/podcast-index";
import { profileName, type ResolverProfile } from "./profiles";
import { metadataNames, nameNorm } from "./text";

export type CandidateSource =
  | "host" | "notes_handle" | "notes_link" | "nominee" | "prior" | "identified" | "show_alias" | "metadata";

export interface SpeakerCandidate {
  key: string;
  name: string;
  profileId: string | null;
  roleHint: SpeakerRole;
  sources: CandidateSource[];
  /** Names this person goes by on this show (show-scoped aliases). */
  aliases: string[];
}

export interface CandidateInput {
  hosts: ResolverProfile[];
  noteHandles: ResolverProfile[];
  noteLinks: ResolverProfile[];
  nominees: ResolverProfile[];
  prior: ResolverProfile[];
  identified: ResolverProfile[];
  showAliases: Array<{ alias: string; profile: ResolverProfile }>;
  title: string;
  description: string | null;
}

export const MAX_CANDIDATES = 40;

export function buildCandidates(input: CandidateInput): SpeakerCandidate[] {
  const byProfile = new Map<string, SpeakerCandidate>();
  const out: SpeakerCandidate[] = [];

  const add = (p: ResolverProfile, source: CandidateSource, roleHint: SpeakerRole): SpeakerCandidate | null => {
    const existing = byProfile.get(p.id);
    if (existing) {
      if (!existing.sources.includes(source)) existing.sources.push(source);
      if (roleHint === "host") existing.roleHint = "host";
      return existing;
    }
    const name = profileName(p);
    if (!name) return null;
    const c: SpeakerCandidate = { key: "", name, profileId: p.id, roleHint, sources: [source], aliases: [] };
    byProfile.set(p.id, c);
    out.push(c);
    return c;
  };

  input.hosts.forEach((p) => add(p, "host", "host"));
  input.noteHandles.forEach((p) => add(p, "notes_handle", "guest"));
  input.noteLinks.forEach((p) => add(p, "notes_link", "guest"));
  input.nominees.forEach((p) => add(p, "nominee", "guest"));
  input.prior.forEach((p) => add(p, "prior", "unknown"));
  input.identified.forEach((p) => add(p, "identified", "guest"));
  for (const a of input.showAliases) {
    const c = add(a.profile, "show_alias", "unknown");
    if (c && !c.aliases.includes(a.alias)) c.aliases.push(a.alias);
  }

  const known = new Set(out.map((c) => nameNorm(c.name)));
  for (const name of metadataNames(input.title, input.description)) {
    if (known.has(nameNorm(name))) continue;
    known.add(nameNorm(name));
    out.push({ key: "", name, profileId: null, roleHint: "guest", sources: ["metadata"], aliases: [] });
  }

  return out.slice(0, MAX_CANDIDATES).map((c, i) => ({ ...c, key: `c${i + 1}` }));
}

export function renderCandidates(candidates: SpeakerCandidate[]): string {
  if (candidates.length === 0) return "(none)";
  return candidates
    .map((c) => {
      const aliases = c.aliases.length ? ` (on this show also called ${c.aliases.map((a) => `"${a}"`).join(", ")})` : "";
      return `${c.key}: ${c.name}${aliases}; role hint: ${c.roleHint}; why: ${c.sources.join(", ")}`;
    })
    .join("\n");
}
