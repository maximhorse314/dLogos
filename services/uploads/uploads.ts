import { randomUUID } from "node:crypto";
import { AppError, isAppError } from "@/lib/errors/AppError";
import { logEvent } from "@/lib/errors/report";
import { STAGING_TTL_DAYS, UPLOAD_POLICIES } from "./policies";
import { extensionFor, isSniffable, sniffMime, SNIFF_BYTES } from "./sniff";
import { downloadStaged, listStaged, promoteStaged, publicUrlOf, readStagedHead, removeStaged, signStagedUpload, statStaged } from "./storage";
import type { ClaimedFile, KeptUploadPolicy, SniffedMime, StoredUpload, UploadPolicy, UploadSlot } from "./types";

/**
 * Direct-to-storage uploads, in two steps around the browser's own PUT:
 *   1. `mintUploads`: check what the browser claims, sign one staging path per file.
 *   2. `confirmUploads`: check what actually arrived (size, magic bytes, Content-Type), then move
 *      it out of the private staging bucket into the policy's bucket.
 * The bytes never pass through our functions. `sweepStagedUploads` deletes what was never confirmed.
 *
 * Staged path: `<folder>/<YYYY-MM-DD>/<owner>.<uuid>.<ext>`; `owner` is the uploader's profile id
 * or "anon", so one uploader can never confirm another's file. Confirmed path:
 * `<folder>/<YYYY-MM-DD>/<uuid>.<ext>` (no owner in a public URL).
 */

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const OWNER = /^(anon|[0-9a-f-]{36})$/;
const day = (at: Date) => at.toISOString().slice(0, 10);

function assertOwner(owner: string) {
  if (!OWNER.test(owner)) throw new AppError("invalid_input", { details: { owner: "not an uploader key" } });
}

/** Early refusal on the browser's claim, so an honest client hears "too large" before uploading. */
function checkClaim(policy: UploadPolicy, file: ClaimedFile): SniffedMime {
  if (!isSniffable(file.type) || !policy.types.includes(file.type)) {
    throw new AppError("unsupported_type", { details: { types: policy.types } });
  }
  if (!(file.size > 0)) throw new AppError("invalid_input", { details: { size: "empty file" } });
  if (file.size > policy.maxBytes) throw new AppError("payload_too_large", { details: { maxBytes: policy.maxBytes } });
  return file.type;
}

function checkCount(policy: UploadPolicy, count: number) {
  if (count < 1 || count > policy.maxFiles) {
    throw new AppError("invalid_input", { details: { files: `between 1 and ${policy.maxFiles}` } });
  }
}

export async function mintUploads(
  policy: UploadPolicy,
  input: { owner: string; files: ClaimedFile[]; now?: Date },
): Promise<UploadSlot[]> {
  assertOwner(input.owner);
  checkCount(policy, input.files.length);
  const types = input.files.map((file) => checkClaim(policy, file));
  const folder = `${policy.folder}/${day(input.now ?? new Date())}`;
  return Promise.all(types.map((type) => signStagedUpload(`${folder}/${input.owner}.${randomUUID()}.${extensionFor(type)}`)));
}

/** A staged path this owner minted under this policy, parsed; anything else is refused. */
function parseStaged(policy: UploadPolicy, owner: string, path: string): { day: string; id: string } {
  const [folder, date, name, ...rest] = path.split("/");
  const [who, id, ext, ...more] = (name ?? "").split(".");
  const ok =
    folder === policy.folder &&
    DAY.test(date ?? "") &&
    rest.length === 0 &&
    more.length === 0 &&
    who === owner &&
    /^[0-9a-f-]{36}$/.test(id ?? "") &&
    policy.types.some((t) => extensionFor(t) === ext);
  if (!ok) throw new AppError("invalid_input", { details: { path: "not an upload you started" } });
  return { day: date, id };
}

/** What really arrived at one staged path, against the policy. */
async function inspect(policy: UploadPolicy, path: string): Promise<{ mime: SniffedMime; bytes: number }> {
  const stat = await statStaged(path);
  if (!stat) throw new AppError("upload_missing");
  if (stat.bytes > policy.maxBytes) throw new AppError("payload_too_large", { details: { maxBytes: policy.maxBytes } });
  if (stat.bytes === 0) throw new AppError("invalid_input", { details: { size: "empty file" } });
  const mime = sniffMime(await readStagedHead(path, SNIFF_BYTES));
  // The stored Content-Type is what the bucket will serve: it must name what the bytes are.
  if (!mime || !policy.types.includes(mime) || stat.contentType !== mime) {
    throw new AppError("unsupported_type", { details: { types: policy.types } });
  }
  return { mime, bytes: stat.bytes };
}

export async function confirmUploads(
  policy: KeptUploadPolicy,
  input: { owner: string; paths: string[] },
): Promise<StoredUpload[]> {
  assertOwner(input.owner);
  const paths = Array.from(new Set(input.paths));
  checkCount(policy, paths.length);
  const parsed = paths.map((path) => parseStaged(policy, input.owner, path));

  let checked: Array<{ mime: SniffedMime; bytes: number }>;
  try {
    checked = await Promise.all(paths.map((path) => inspect(policy, path)));
  } catch (error) {
    // A refused file is deleted with its batch now; an outage leaves them for the sweep.
    if (isAppError(error)) await removeStaged(paths);
    throw error;
  }

  return Promise.all(
    paths.map(async (path, i) => {
      const to = `${policy.folder}/${parsed[i].day}/${parsed[i].id}.${extensionFor(checked[i].mime)}`;
      await promoteStaged(path, policy.bucket, to);
      return { path: to, url: publicUrlOf(policy.bucket, to), mime: checked[i].mime, bytes: checked[i].bytes };
    }),
  );
}

/**
 * An upload used once and never kept (a recording sent to the transcriber): checked like a confirm
 * (this owner's path, size, magic bytes, Content-Type), its bytes read, then deleted, used or not.
 * A refused file is deleted at once; an outage leaves it for the sweep.
 */
export async function takeUpload<T>(
  policy: UploadPolicy,
  input: { owner: string; path: string },
  consume: (file: { bytes: Uint8Array; mime: SniffedMime }) => Promise<T>,
): Promise<T> {
  assertOwner(input.owner);
  parseStaged(policy, input.owner, input.path);
  try {
    const { mime } = await inspect(policy, input.path);
    return await consume({ bytes: await downloadStaged(input.path), mime });
  } finally {
    // A failed delete is left to the daily sweep.
    await removeStaged([input.path]).catch((error: unknown) => logEvent("warn", "[uploads] deleting a used upload failed", { path: input.path, error }));
  }
}

/**
 * Deletes every staged upload older than `STAGING_TTL_DAYS` whole days, for every policy. Run
 * daily (ops-runner job or cron). Day folders make it two listings per day, never a scan.
 */
export async function sweepStagedUploads(input: { now?: Date } = {}): Promise<{ removed: number }> {
  const cutoff = day(new Date((input.now ?? new Date()).getTime() - STAGING_TTL_DAYS * 86_400_000));
  let removed = 0;
  for (const policy of Object.values(UPLOAD_POLICIES)) {
    const days = (await listStaged(policy.folder)).filter((d) => DAY.test(d) && d < cutoff);
    for (const d of days) {
      const names = await listStaged(`${policy.folder}/${d}`);
      for (let i = 0; i < names.length; i += 1000) {
        const batch = names.slice(i, i + 1000).map((name) => `${policy.folder}/${d}/${name}`);
        await removeStaged(batch);
        removed += batch.length;
      }
    }
  }
  return { removed };
}
