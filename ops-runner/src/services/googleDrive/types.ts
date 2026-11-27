import type { drive_v3 } from "googleapis";
import type { Readable } from "node:stream";

export interface DriveDeps {
  drive: drive_v3.Drive;
  sharedDriveId: string;
}

export interface UploadFileInput {
  name: string;
  parentId: string;
  mimeType: string;
  /** File content. A Buffer is wrapped in a stream; strings/streams pass through. */
  body: string | Buffer | Readable;
}

export interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  parents?: string[];
}
