import crypto from "crypto";

/**
 * Token mechanics, pure (no I/O). The plaintext token exists only in the
 * mint response and in the caller's Authorization header - everywhere else
 * (DB, logs, admin UI list) it is the sha256 hash or the display prefix.
 */

export const PARTNER_TOKEN_PREFIX = "dlg_pt_";

/** Characters of the token shown in the admin list so tokens can be told apart. */
const DISPLAY_PREFIX_LENGTH = PARTNER_TOKEN_PREFIX.length + 6;

export function hashPartnerToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export function mintPartnerToken(): {
  token: string;
  tokenHash: string;
  tokenPrefix: string;
} {
  const token = PARTNER_TOKEN_PREFIX + crypto.randomBytes(24).toString("hex");
  return {
    token,
    tokenHash: hashPartnerToken(token),
    tokenPrefix: token.slice(0, DISPLAY_PREFIX_LENGTH),
  };
}
