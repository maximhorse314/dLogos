// Turns model candidates into verified catalysts: our database first (free), one X
// lookup only for people we do not have. Spec §4.3.

import { CATALYST_MAX_SAVED, CATALYST_MIN_FOLLOWERS, type CatalystRejectionReason } from "@/constants/catalystResearch";
import { type CatalystItem } from "@/schemas/seeding";
import type { PersonRow } from "@/services/profiles";
import type { CatalystResolverDeps, CatalystRejection, ResolveInput, ResolveResult, ResolveSource } from "./types";

const NON_PROFILE_PATHS = new Set(["i", "intent", "search", "home", "hashtag", "explore"]);

/** "@Foo" | "Foo" | "https://x.com/Foo/" | "twitter.com/foo?s=20" -> "foo"; anything else -> null. */
export function normalizeCandidateHandle(raw: string): string | null {
  let s = (raw ?? "").trim();
  if (!s) return null;
  const url = s.match(/^(?:https?:\/\/)?(?:www\.)?(?:x|twitter)\.com\/([^/?#]+)/i);
  if (url) s = url[1];
  else if (/[/.:]/.test(s)) return null; // some other URL or host
  s = s.replace(/^@/, "");
  if (!/^[A-Za-z0-9_]{1,15}$/.test(s)) return null;
  if (NON_PROFILE_PATHS.has(s.toLowerCase())) return null;
  return s.toLowerCase();
}

const fold = (s: string) =>
  s.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().trim().replace(/\s+/g, " ");
const words = (s: string) => fold(s).split(/[^a-z0-9]+/).filter(Boolean);

/**
 * People: the X display name must contain the candidate's last name. Orgs: share one
 * word of 3+ letters. Stricter than web search's displayNameMatches, whose
 * any-token pass let a same-first-name stranger through (g29).
 */
export function xNameMatches(candidateName: string, type: "person" | "org", displayName: string | null): boolean {
  if (!displayName) return false;
  const hay = fold(displayName).replace(/[^a-z0-9]+/g, "");
  const toks = words(candidateName);
  if (!hay || toks.length === 0) return false;
  if (type === "person") {
    // Whole word, or a substring only for surnames long enough not to hide inside
    // other names ("Li" is inside "Elizabeth"; "brunell" inside "NatBrunell" is fine).
    const last = toks[toks.length - 1];
    return words(displayName).includes(last) || (last.length >= 5 && hay.includes(last));
  }
  return toks.filter((t) => t.length >= 3 && !ORG_STOPWORDS.has(t)).some((t) => hay.includes(t));
}

/** Words too common in organization names to count as a match ("The ..." matches "Southern"). */
const ORG_STOPWORDS = new Set(["the", "and", "for", "inc", "llc", "org", "ltd"]);

const displayName = (p: PersonRow, fallback: string) =>
  [p.first_name, p.last_name].filter(Boolean).join(" ").trim() || fallback;

async function matchByName(deps: CatalystResolverDeps, c: CatalystItem): Promise<PersonRow | null> {
  const parts = c.name.trim().split(/\s+/);
  if (parts.length < 2) return null;
  // Only public figures with a known reach may be matched by name: a signed-up fan who
  // shares the name has no follower count and must never be tagged in their place.
  const rows = (await deps.findProfilesByName(parts[0], parts.slice(1).join(" "))).filter(
    (p) =>
      p.x_handle &&
      (p.profile_type === "reserved" || p.node_type === "kol") &&
      p.x_follower_count != null &&
      p.x_follower_count >= CATALYST_MIN_FOLLOWERS &&
      fold(`${p.first_name ?? ""} ${p.last_name ?? ""}`) === fold(c.name),
  );
  if (rows.length === 1) return rows[0];
  if (rows.length > 1) {
    const roleWords = words(c.descriptor).filter((w) => w.length >= 4);
    const hits = rows.filter((p) => roleWords.some((w) => words(p.bio ?? "").includes(w)));
    if (hits.length === 1) return hits[0];
  }
  return null;
}

export async function resolveCatalystCandidates(deps: CatalystResolverDeps, input: ResolveInput): Promise<ResolveResult> {
  const accepted: ResolveResult["accepted"] = [];
  const rejected: CatalystRejection[] = [];
  const seenProfiles = new Set(input.existingCatalystProfileIds);
  const existingProfiles = new Set(input.existingCatalystProfileIds);
  const seenNames = new Set(input.existingCatalystNames.map(fold));

  for (const c of input.candidates) {
    const handle = normalizeCandidateHandle(c.x_handle);
    const reject = (reason: CatalystRejectionReason) => rejected.push({ name: c.name, handle: handle ?? c.x_handle, reason });

    if (accepted.length >= CATALYST_MAX_SAVED) { reject("over_cap"); continue; }
    if (seenNames.has(fold(c.name))) { reject("already_catalyst"); continue; }
    if (!handle) { reject("no_handle"); continue; }

    let profile: PersonRow | null = await deps.findProfileByHandle(`@${handle}`);
    let source: ResolveSource = "db_handle";
    if (!profile) {
      profile = await matchByName(deps, c);
      source = "db_name";
    }
    if (!profile) {
      let account;
      try {
        account = await deps.lookupX(handle);
      } catch {
        reject("lookup_unavailable");
        continue;
      }
      if (!account) { reject("not_found"); continue; }
      if (!xNameMatches(c.name, c.type, account.name)) { reject("name_mismatch"); continue; }
      if (account.followers < CATALYST_MIN_FOLLOWERS) { reject("below_follower_floor"); continue; }
      profile = await deps.createProfileFromX(`@${handle}`, account);
      source = "x_lookup";
    }

    if (input.nomineeProfileId && profile.id === input.nomineeProfileId) { reject("is_nominee"); continue; }
    if (profile.id === input.platformProfileId) { reject("is_platform"); continue; }
    if (!profile.x_handle) { reject("no_handle"); continue; }
    if (profile.x_follower_count != null && profile.x_follower_count < CATALYST_MIN_FOLLOWERS) { reject("below_follower_floor"); continue; }
    if (seenProfiles.has(profile.id)) { reject(existingProfiles.has(profile.id) ? "already_catalyst" : "duplicate"); continue; }
    const name = displayName(profile, c.name);
    if (seenNames.has(fold(name))) { reject("already_catalyst"); continue; }

    seenProfiles.add(profile.id);
    seenNames.add(fold(name));
    const bare = profile.x_handle.replace(/^@/, "");
    accepted.push({
      source,
      profile,
      item: {
        ...c,
        name,
        x_handle: bare,
        social_url: `https://x.com/${bare}`,
        image_url: profile.image_url ?? "",
        // Always the profile we matched, never the model's value.
        catalyst_profile_id: profile.id,
      },
    });
  }
  return { accepted, rejected };
}

/**
 * Link an existing catalyst row (an admin's or an earlier seed's choice) to a profile:
 * our database by handle, else one X lookup with the lenient name rule and no
 * follower floor, since a person already chose this catalyst.
 */
export async function resolveExistingCatalyst(
  deps: CatalystResolverDeps,
  input: { name: string; handle: string },
): Promise<PersonRow | { reason: CatalystRejectionReason }> {
  const existing = await deps.findProfileByHandle(`@${input.handle}`);
  if (existing) return existing;
  let account;
  try {
    account = await deps.lookupX(input.handle);
  } catch {
    return { reason: "lookup_unavailable" };
  }
  if (!account) return { reason: "not_found" };
  if (!xNameMatches(input.name, "org", account.name)) return { reason: "name_mismatch" };
  return deps.createProfileFromX(`@${input.handle}`, account);
}
