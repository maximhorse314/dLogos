/**
 * Accounts a nomination's PLEDGE share message tags, keyed by the speaker's X handle
 * (lowercase, no "@"). The handle, not the profile slug, because slugs differ between
 * environments while the handle is the person's own.
 *
 * Hardcoded for now (Ankit, 2026-10-23): every Lily Tang Williams nomination tags the causes
 * her backers pledge to. The rally step appends these after the fan's own catalyst tags,
 * only when the message names a pledge.
 */
export const PLEDGE_SHARE_TAGS: Readonly<Record<string, readonly string[]>> = {
  lily4liberty: ["VoCommunism", "StopFedEd", "CatoInstitute"],
};

/** The speaker's pledge tags, or none. */
export function pledgeShareTags(speakerHandle: string | null | undefined): readonly string[] {
  const key = (speakerHandle ?? "").trim().replace(/^@/, "").toLowerCase();
  return PLEDGE_SHARE_TAGS[key] ?? [];
}

/** The fan's tags, then the speaker's pledge tags, each handle once (X handles are case-insensitive). */
export function withPledgeShareTags(handles: string[], speakerHandle: string | null | undefined): string[] {
  const seen = new Set(handles.map((h) => h.replace(/^@/, "").toLowerCase()));
  const extra = pledgeShareTags(speakerHandle).filter((h) => !seen.has(h.toLowerCase()));
  return extra.length > 0 ? [...handles, ...extra] : handles;
}
