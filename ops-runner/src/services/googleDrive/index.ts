import { Readable } from "node:stream";
import type { DriveDeps, DriveFile, UploadFileInput } from "./types";

export type { DriveDeps, DriveFile, UploadFileInput } from "./types";
export { getDriveClient, getDriveDeps, isDriveConfigured } from "./client";

const FOLDER_MIME = "application/vnd.google-apps.folder";
const FILE_FIELDS = "id,name,mimeType,parents";

// Escape backslashes and single quotes for use inside a Drive query string literal.
function escapeQueryValue(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}

// Shared-Drive params required on every list/search so results include the drive.
function sharedDriveListParams(driveId: string) {
  return {
    supportsAllDrives: true,
    includeItemsFromAllDrives: true,
    corpora: "drive" as const,
    driveId,
  };
}

export async function findFolder(deps: DriveDeps, name: string, parentId?: string): Promise<DriveFile | null> {
  const parent = parentId ?? deps.sharedDriveId;
  const q = [
    `name = '${escapeQueryValue(name)}'`,
    `mimeType = '${FOLDER_MIME}'`,
    `'${parent}' in parents`,
    "trashed = false",
  ].join(" and ");
  const res = await deps.drive.files.list({
    q,
    fields: `files(${FILE_FIELDS})`,
    pageSize: 1,
    ...sharedDriveListParams(deps.sharedDriveId),
  });
  const file = res.data.files?.[0];
  return file ? (file as DriveFile) : null;
}

export async function createFolder(deps: DriveDeps, name: string, parentId?: string): Promise<DriveFile> {
  const parent = parentId ?? deps.sharedDriveId;
  const res = await deps.drive.files.create({
    requestBody: { name, mimeType: FOLDER_MIME, parents: [parent] },
    fields: FILE_FIELDS,
    supportsAllDrives: true,
  });
  return res.data as DriveFile;
}

// Idempotent: find-or-create each segment in order, descending. Re-running returns
// the same final folder id and creates nothing new.
export async function ensureFolderPath(deps: DriveDeps, path: string): Promise<string> {
  const segments = path.split("/").map((s) => s.trim()).filter(Boolean);
  let parentId = deps.sharedDriveId;
  for (const segment of segments) {
    const existing = await findFolder(deps, segment, parentId);
    parentId = existing ? existing.id : (await createFolder(deps, segment, parentId)).id;
  }
  return parentId;
}

export async function listChildren(deps: DriveDeps, folderId: string): Promise<DriveFile[]> {
  const files: DriveFile[] = [];
  let pageToken: string | undefined;
  do {
    const res = await deps.drive.files.list({
      q: `'${folderId}' in parents and trashed = false`,
      fields: `nextPageToken, files(${FILE_FIELDS})`,
      pageSize: 100,
      pageToken,
      ...sharedDriveListParams(deps.sharedDriveId),
    });
    for (const f of res.data.files ?? []) files.push(f as DriveFile);
    pageToken = res.data.nextPageToken ?? undefined;
  } while (pageToken);
  return files;
}

export async function getFile(deps: DriveDeps, fileId: string): Promise<DriveFile> {
  const res = await deps.drive.files.get({
    fileId,
    fields: FILE_FIELDS,
    supportsAllDrives: true,
  });
  return res.data as DriveFile;
}

export async function renameFile(deps: DriveDeps, fileId: string, name: string): Promise<DriveFile> {
  const res = await deps.drive.files.update({
    fileId,
    requestBody: { name },
    fields: FILE_FIELDS,
    supportsAllDrives: true,
  });
  return res.data as DriveFile;
}

// Move by swapping parents. Drive needs the current parents to remove them.
export async function moveFile(deps: DriveDeps, fileId: string, newParentId: string): Promise<DriveFile> {
  const current = await getFile(deps, fileId);
  const removeParents = (current.parents ?? []).join(",");
  const res = await deps.drive.files.update({
    fileId,
    addParents: newParentId,
    removeParents: removeParents || undefined,
    requestBody: {},
    fields: FILE_FIELDS,
    supportsAllDrives: true,
  });
  return res.data as DriveFile;
}

// Simple (non-resumable) upload of a file's content under a parent folder. Used to save
// generated templates + fan quotes/videos into the campaign folder tree. A Buffer body is
// wrapped in a stream; strings (text templates) and streams pass through unchanged.
export async function uploadFile(deps: DriveDeps, input: UploadFileInput): Promise<DriveFile> {
  const body = Buffer.isBuffer(input.body) ? Readable.from(input.body) : input.body;
  const res = await deps.drive.files.create({
    requestBody: { name: input.name, parents: [input.parentId], mimeType: input.mimeType },
    media: { mimeType: input.mimeType, body },
    fields: FILE_FIELDS,
    supportsAllDrives: true,
  });
  return res.data as DriveFile;
}
