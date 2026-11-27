export type SendEmailCodeInput = {
  email: string;
  /** Where the email's link lands (`<origin>/auth/callback`). */
  redirectTo: string;
  /** Stored on a new Supabase user only (`brand_origin`, names typed by the owner); `brand_origin` also brands the email. */
  metadata?: Record<string, unknown>;
};

/** The email code is on its way. */
export type CodeSent = { code_sent: true; email: string };

/** Who a server-signed token speaks for: the verified identity cookie's profile. */
export type TokenIdentity = { profile_id: string; email: string };

/** The Supabase user a sign-in verified (`verifySupabaseAccessToken`): what the flows read of it. */
export type AuthUser = {
  id: string;
  email?: string | null;
  user_metadata?: Record<string, unknown>;
  /** The linked provider accounts; an X handle is read only from here (`xIdentityOf`). */
  identities?: { provider?: string | null; id?: string | null; identity_data?: Record<string, unknown> | null }[] | null;
};
