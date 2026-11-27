export interface ServiceAccountCredentials {
  client_email: string;
  private_key: string;
  [key: string]: unknown;
}

// Decode the base64 env blob into a service-account credentials object.
// Buffer.from(..,"base64") is lenient (never throws), so validity is enforced by
// JSON.parse + a required-field check, both surfaced as clear config errors.
export function parseServiceAccountKey(base64: string): ServiceAccountCredentials {
  const json = Buffer.from(base64, "base64").toString("utf8");
  let parsed: ServiceAccountCredentials;
  try {
    parsed = JSON.parse(json) as ServiceAccountCredentials;
  } catch {
    throw new Error("GOOGLE_SERVICE_ACCOUNT_KEY is not valid base64-encoded JSON");
  }
  if (!parsed.client_email || !parsed.private_key) {
    throw new Error("GOOGLE_SERVICE_ACCOUNT_KEY missing client_email/private_key");
  }
  return parsed;
}
