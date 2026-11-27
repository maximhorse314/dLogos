import { eq, inArray } from "drizzle-orm";
import { AppError, isAppError, logEvent } from "@/lib/errors";
import { podcasts, profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import { getProfile } from "@/services/xProfiles";
import { findOrCreateCatalystProfile, type CatalystProfileDeps } from "@/services/catalysts/profiles";
import { parseXPostId } from "@/services/catalysts/xPost";
import { storeXPhoto } from "@/services/profilePhotoService";
import { bareHandle, toHandle } from "@/services/profiles/identity";
import { createConcurrencyLimiter } from "@/utils/asyncQueue";
import { deriveSourceFromUrl } from "@/utils/voteSource";
import { dateFromTweetId, pickXPostDate } from "@/utils/xPostDate";
import { importVote } from "./write";
import type { Pair } from "./types";

/**
 * THE VOTE IMPORT (`POST /api/v2/external/upload-votes`, the scraper's CSV): every row names a
 * commenter and the guest they asked for, on one show. Each person is found by X handle or made
 * from X, then each row is one `importVote`, dated as the post and sourced from its URL's platform.
 * A row that fails is reported in `results`; the batch never stops for one.
 */

export interface VoteImportInput {
  /** A dLogos podcast URL, path or slug. */
  podcastUrl: string;
  csv: string;
  /** How a person missing from dLogos is made from X (tests pass their own). */
  people?: CatalystProfileDeps;
}

export interface VoteImportResult {
  success: boolean;
  error?: string;
  nomineeHandle: string;
  voterHandle: string;
  /** Present only when this import wrote the signature. */
  isNew?: boolean;
  nomineeProfileId?: string;
}

export interface VoteImport {
  message: string;
  summary: { total: number; succeeded: number; failed: number; skippedRows: number };
  results: VoteImportResult[];
  nominationUrls: string[];
  rowErrors?: Array<{ row: number; error: string }>;
  /** The signatures this import wrote (the caller sends their `vote.recorded` side effect). */
  newSignatureIds: string[];
  /** The nominations whose first vote this import wrote (the caller seeds their tags). */
  firstVotes: Array<Pair & { xHandle: string }>;
}

const REQUIRED_COLUMNS = ["commenter_handle", "nominee_handle"];
const CHUNK_SIZE = 100;
const IMPORTED_EMAIL_DOMAIN = "imported.dlogos.xyz";

/** `https://dlogos.xyz/podcasts/<slug>`, `/podcasts/<slug>` or a bare slug. */
export function podcastSlugOf(podcastUrl: string): string | null {
  const trimmed = podcastUrl.trim();
  const match = trimmed.match(/\/podcasts\/([^/?#]+)/);
  if (match) return match[1];
  return trimmed && !trimmed.includes("/") ? trimmed : null;
}

function parseCsvLine(line: string): string[] {
  const values: string[] = [];
  let current = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === "\"") {
      if (quoted && line[i + 1] === "\"") {
        current += "\"";
        i++;
      } else quoted = !quoted;
    } else if (char === "," && !quoted) {
      values.push(current);
      current = "";
    } else current += char;
  }
  values.push(current);
  return values;
}

/** The CSV as lowercased headers and rows keyed by them (quoted fields may hold commas). */
export function parseVoteCsv(csv: string): { headers: string[]; rows: Record<string, string>[] } {
  const lines = csv.split("\n").filter((line) => line.trim() !== "");
  if (lines.length < 2) return { headers: [], rows: [] };
  const headers = lines[0].split(",").map((h) => h.trim().toLowerCase());
  const rows = lines.slice(1).map((line) => {
    const values = parseCsvLine(line);
    const row: Record<string, string> = {};
    headers.forEach((h, j) => {
      if (j < values.length) row[h] = values[j].trim();
    });
    return row;
  });
  return { headers, rows };
}

interface PlannedVote {
  nominee: string;
  voter: string;
  contentUrl: string | null;
  /** The original post's date (the CSV's own column), when it has one. */
  timestamp: string | null;
}

/** "First L." when the last name starts with a letter, else the first name alone. */
function importedDisplayName(first: string, last: string): string {
  return /^[A-Za-z]/.test(last) ? `${first} ${last.charAt(0).toUpperCase()}.` : first;
}

const defaultPeople = (): CatalystProfileDeps => ({ getXProfile: getProfile, storePhoto: (url) => storeXPhoto(url) });

/** Each handle's profile id: found by handle or made from X; a handle that cannot be is left out. */
async function resolvePeople(db: Db, handles: string[], people: CatalystProfileDeps): Promise<Map<string, string>> {
  const ids = new Map<string, string>();
  if (!handles.length) return ids;
  const known = await db.select({ id: profiles.id, xHandle: profiles.xHandle }).from(profiles).where(inArray(profiles.xHandle, handles));
  for (const p of known) if (p.xHandle) ids.set(p.xHandle, p.id);
  const limit = createConcurrencyLimiter(3);
  await Promise.all(
    handles
      .filter((h) => !ids.has(h))
      .map((handle) =>
        limit(async () => {
          try {
            ids.set(handle, (await findOrCreateCatalystProfile(db, { handle }, people)).person.profileId);
          } catch (error) {
            // A handle X cannot vouch for (or a failed lookup) leaves its rows out of the import.
            logEvent("warn", "[votes] import: person not resolved", { handle, reason: isAppError(error) ? error.code : "error", error });
          }
        }),
      ),
  );
  return ids;
}

async function importOne(db: Db, podcastId: string, vote: PlannedVote, ids: Map<string, string>): Promise<{ result: VoteImportResult; first: boolean; signatureId?: string }> {
  const base = { nomineeHandle: vote.nominee, voterHandle: vote.voter };
  const nomineeProfileId = ids.get(vote.nominee);
  if (!nomineeProfileId) return { result: { ...base, success: false, error: `Failed to process nominee: ${vote.nominee}` }, first: false };
  const voterId = ids.get(vote.voter);
  if (!voterId) return { result: { ...base, success: false, error: `Failed to process voter: ${vote.voter}` }, first: false };
  try {
    const [voter] = await db
      .select({ firstName: profiles.firstName, lastName: profiles.lastName, email: profiles.email })
      .from(profiles)
      .where(eq(profiles.id, voterId))
      .limit(1);
    if (!voter) return { result: { ...base, success: false, error: `Voter profile not found: ${vote.voter}` }, first: false };
    const bare = bareHandle(vote.voter);
    const firstName = voter.firstName || bare;
    const lastName = voter.lastName || ".";
    const platform = deriveSourceFromUrl(vote.contentUrl);
    const recorded = await importVote(db, {
      pair: { podcastId, nomineeProfileId },
      signer: {
        profileId: voterId,
        email: voter.email || `${bare}@${IMPORTED_EMAIL_DOMAIN}`,
        firstName,
        lastName,
        displayName: importedDisplayName(firstName, lastName),
      },
      // Every row here is an import, never an in-app vote: an unknown platform is the admin's.
      source: platform === "app" ? "admin" : platform,
      contentUrl: vote.contentUrl,
      createdAt: dateFromTweetId(parseXPostId(vote.contentUrl)) ?? vote.timestamp,
      comment: null,
    });
    return {
      result: { ...base, success: true, ...(recorded.isNew ? { isNew: true, nomineeProfileId } : {}) },
      first: recorded.isNew && recorded.signatureNumber === 1,
      ...(recorded.isNew ? { signatureId: recorded.id } : {}),
    };
  } catch (error) {
    logEvent("error", "[votes] import: vote failed", { podcastId, nominee: vote.nominee, voter: vote.voter, error: String(error) });
    return { result: { ...base, success: false, error: "Vote could not be processed" }, first: false };
  }
}

/** The import: the show, the rows, the people, the votes, and the nomination pages that got them. */
export async function importVotes(db: Db, input: VoteImportInput): Promise<VoteImport> {
  const slug = podcastSlugOf(input.podcastUrl);
  if (!slug) throw new AppError("invalid_input", { details: { reason: "podcast_url" } });
  const [show] = await db.select({ id: podcasts.id, slug: podcasts.slug }).from(podcasts).where(eq(podcasts.slug, slug)).limit(1);
  if (!show) throw new AppError("not_found", { details: { reason: "podcast", slug } });

  const { headers, rows } = parseVoteCsv(input.csv);
  if (!rows.length) throw new AppError("invalid_input", { details: { reason: "empty" } });
  const missing = REQUIRED_COLUMNS.filter((c) => !headers.includes(c));
  if (missing.length) throw new AppError("invalid_input", { details: { reason: "columns", missing, found: headers } });

  const planned: PlannedVote[] = [];
  const rowErrors: Array<{ row: number; error: string }> = [];
  rows.forEach((row, i) => {
    const rowNum = i + 2; // 1-indexed, after the header
    if (!row.commenter_handle?.trim()) return rowErrors.push({ row: rowNum, error: "Missing commenter_handle" });
    if (!row.nominee_handle?.trim()) return rowErrors.push({ row: rowNum, error: "Missing nominee_handle" });
    planned.push({
      voter: toHandle(row.commenter_handle) ?? row.commenter_handle.trim(),
      nominee: toHandle(row.nominee_handle) ?? row.nominee_handle.trim(),
      contentUrl: row.reply_url?.trim() || null,
      // The post date from whatever column the scraper used; never `scraped_at`.
      timestamp: pickXPostDate(row) ?? null,
    });
  });
  if (!planned.length) throw new AppError("invalid_input", { details: { reason: "no_rows", rowErrors: rowErrors.length } });

  const people = input.people ?? defaultPeople();
  const results: VoteImportResult[] = [];
  const firstVotes: VoteImport["firstVotes"] = [];
  const newSignatureIds: string[] = [];
  for (let start = 0; start < planned.length; start += CHUNK_SIZE) {
    const chunk = planned.slice(start, start + CHUNK_SIZE);
    const handles = Array.from(new Set(chunk.flatMap((v) => [v.nominee, v.voter])));
    const ids = await resolvePeople(db, handles, people);
    // As before: the chunk's votes first, then the rows whose person could not be resolved.
    const done: VoteImportResult[] = [];
    const failedToResolve: VoteImportResult[] = [];
    for (const vote of chunk) {
      const { result, first, signatureId } = await importOne(db, show.id, vote, ids);
      if (signatureId) newSignatureIds.push(signatureId);
      (ids.has(vote.nominee) && ids.has(vote.voter) ? done : failedToResolve).push(result);
      if (first) firstVotes.push({ podcastId: show.id, nomineeProfileId: ids.get(vote.nominee)!, xHandle: vote.nominee });
    }
    results.push(...done, ...failedToResolve);
  }

  const nomineeHandles = Array.from(new Set(results.filter((r) => r.success).map((r) => r.nomineeHandle)));
  const slugs = nomineeHandles.length
    ? await db.select({ slug: profiles.slug }).from(profiles).where(inArray(profiles.xHandle, nomineeHandles))
    : [];
  const succeeded = results.filter((r) => r.success).length;
  return {
    message: `Processed ${planned.length} votes: ${succeeded} succeeded, ${results.length - succeeded} failed`,
    summary: { total: planned.length, succeeded, failed: results.length - succeeded, skippedRows: rowErrors.length },
    results,
    nominationUrls: Array.from(new Set(slugs.filter((p) => p.slug).map((p) => `/podcasts/${show.slug}/guests/${p.slug}`))),
    ...(rowErrors.length ? { rowErrors } : {}),
    newSignatureIds,
    firstVotes,
  };
}
