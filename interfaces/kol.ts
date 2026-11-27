import { UserIdentity } from "./petition";

export interface KOLMoment {
	id: string;
	x_handle: string;
	fan_id: string;
	asset_url?: string;
	status: "pending" | "approved" | "rejected";
	why_submitted?: string;
	created_at: string;
	updated_at: string;
}

export interface UserMetrics {
  pledge_amount?: number;
  // petitions_count?: number;
  votes_count?: number;
  podcasts_count?: number;
}

// KOL rows come from the get_user_list RPC, which returns per-speaker metrics
// (votes_count = total votes, podcasts_count = distinct podcasts nominated on =
// active nominations) alongside the identity fields.
export interface KOL extends UserIdentity, UserMetrics {
  created_at?: string;
}
