import { google } from "googleapis";
import { config } from "../../config";
import { GOOGLE_SCOPES } from "./scopes";
import { parseServiceAccountKey } from "./auth";

export { parseServiceAccountKey } from "./auth";
export type { ServiceAccountCredentials } from "./auth";
export { GOOGLE_SCOPES } from "./scopes";

// The concrete auth-client type google.drive({ auth }) accepts.
export type GoogleAuthClient = InstanceType<typeof google.auth.GoogleAuth>;

let auth: GoogleAuthClient | null = null;

// True only when both the credentials and a target Shared Drive are configured.
export function isGoogleConfigured(): boolean {
  return Boolean(config.googleServiceAccountKey && config.googleSharedDriveId);
}

// Memoized singleton (mirrors services/supabase.ts). Builds one GoogleAuth from the
// base64 SA key + the scope registry; google-auth-library handles token refresh.
export function getGoogleAuth(): GoogleAuthClient {
  if (auth) return auth;
  if (!config.googleServiceAccountKey) {
    throw new Error("Google not configured: set GOOGLE_SERVICE_ACCOUNT_KEY");
  }
  const credentials = parseServiceAccountKey(config.googleServiceAccountKey);
  auth = new google.auth.GoogleAuth({ credentials, scopes: [...GOOGLE_SCOPES] });
  return auth;
}
