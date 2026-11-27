/** A live partner token's row (never its hash). */
export interface PartnerToken {
  id: string;
  name: string;
  token_prefix: string;
  scopes: string[];
  daily_request_cap: number;
  created_by: string;
  created_at: string;
  revoked_at: string | null;
  last_used_at: string | null;
}
