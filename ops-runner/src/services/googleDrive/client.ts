import { google, type drive_v3 } from "googleapis";
import { config } from "../../config";
import { getGoogleAuth, type GoogleAuthClient } from "../googleWorkspace";
import type { DriveDeps } from "./types";

// Build a Drive v3 client from the shared auth core. Kept separate so Drive
// operations (index.ts) can take an injected client and unit-test without network.
export function getDriveClient(auth: GoogleAuthClient): drive_v3.Drive {
  return google.drive({ version: "v3", auth });
}

/** True only when both the service-account key and a target Shared Drive are set. */
export function isDriveConfigured(): boolean {
  return Boolean(config.googleServiceAccountKey && config.googleSharedDriveId);
}

/**
 * The fail-closed entrypoint (mirrors getResendClient/getSlackClient): compose the
 * shared Google auth + the target Shared Drive id into a ready DriveDeps. Throws if
 * unconfigured so a caller/job never runs against a half-set-up Drive.
 */
export function getDriveDeps(): DriveDeps {
  const sharedDriveId = config.googleSharedDriveId;
  if (!config.googleServiceAccountKey || !sharedDriveId) {
    throw new Error(
      "Google Drive not configured: set GOOGLE_SERVICE_ACCOUNT_KEY and GOOGLE_SHARED_DRIVE_ID"
    );
  }
  return { drive: getDriveClient(getGoogleAuth()), sharedDriveId };
}
