import { formatTwitterHandle } from "@/utils/utils";

/**
 * THE X ACCOUNT A SIGNED-IN USER PROVED THEY OWN.
 *
 * Read from the Supabase user's `identities`: GoTrue writes `identity_data` from what X
 * returned at sign-in, and the user cannot change it. Never from `user_metadata` (any
 * user can rewrite it with `auth.updateUser`) and never from `profiles.x_handle` (it is
 * only as good as the flow that set it). A claim trusts nothing
 * else.
 */
export interface XIdentity {
  /** Canonical `@lowercase`. */
  handle: string;
  /** X's numeric user id, when the identity carries it. */
  xUserId: string | null;
}

interface IdentityLike {
  provider?: string | null;
  id?: string | null;
  identity_data?: Record<string, unknown> | null;
}

const X_PROVIDERS = new Set(["twitter", "x"]);
const HANDLE = /^@[a-z0-9_]{1,15}$/;

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

export function xIdentityOf(user: { identities?: IdentityLike[] | null } | null | undefined): XIdentity | null {
  const identity = user?.identities?.find((i) => !!i?.provider && X_PROVIDERS.has(i.provider));
  if (!identity) return null;
  const data = identity.identity_data ?? {};
  const handle = formatTwitterHandle(str(data.user_name) ?? str(data.preferred_username) ?? str(data.screen_name));
  if (!handle || !HANDLE.test(handle)) return null;
  const xUserId = str(data.provider_id) ?? str(data.sub) ?? str(identity.id);
  return { handle, xUserId };
}
