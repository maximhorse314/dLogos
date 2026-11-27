import type { NextApiRequest, NextApiResponse } from "next";
import type { ApiResponse } from "@/types/api";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { successResponse, errorResponse } from "@/utils/apiHelpers";
import { withPublicReadApi } from "@/utils/apiSecurity";
import type { RecentPledgesResponse } from "@/interfaces/pledge";

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<ApiResponse<RecentPledgesResponse | null>>
) {
  const securityCheck = await withPublicReadApi(req, res, {
    allowedMethods: ["GET", "OPTIONS"],
  });
  if (!securityCheck || !("success" in securityCheck) || !securityCheck.success) return;

  const supabase = createBackendServiceRoleClient();
  const limit = Math.min(parseInt(req.query.limit as string, 10) || 10, 50);

  try {
    // Membership is `pledge_on_leaderboard`, reached through get_recent_public_pledges.
    // This route used to filter with an inline `.eq("status", "confirmed")` -- precisely
    // what the predicate's own comment forbids -- and it had two consequences on a PUBLIC
    // route:
    //
    //   1. It named people under (confirmed, failed) charges. A total is a statement about
    //      committed money; naming a PERSON under a charge that did not go through is a
    //      claim about them we cannot stand behind.
    //   2. It LISTED pledges whose backer chose not to be named, masking the name to
    //      "Anonymous" while still publishing the amount and the timestamp. Masking a name
    //      is not the same as honouring is_public, and the predicate's answer is to leave
    //      the row out.
    //
    // PostgREST cannot use a scalar-argument function as a filter on a table select, which
    // is why this route had no way to call the predicate and why the RPC exists. The
    // response shape is unchanged, so no consumer moves.
    const { data: rows, error } = await supabase.rpc("get_recent_public_pledges", {
      p_limit: limit,
    });

    if (error) {
      throw error;
    }

    const pledges = ((rows ?? []) as {
      display_name: string | null;
      amount_cents: number | string | null;
      created_at: string;
      recipient_organization_name: string | null;
    }[]).map((row) => {
      // The RPC has already applied the name rules: profiles/snapshot fallback, and never
      // an email address. Initials are the only presentation left to do here.
      const displayName = row.display_name ?? "A backer";
      const parts = displayName.trim().split(" ");
      const initials = `${parts[0]?.[0] ?? ""}${parts[1]?.[0] ?? ""}` || "?";

      return {
        display_name: displayName,
        initials,
        amount_cents: Number(row.amount_cents ?? 0),
        created_at: row.created_at,
        recipient_organization_name: row.recipient_organization_name ?? null,
      };
    });

    const { data: totalsRows, error: totalsError } = await supabase.rpc("get_recent_pledge_totals");

    if (totalsError) {
      throw totalsError;
    }

    const totals = totalsRows?.[0] ?? {
      total_fans: 0,
      total_amount_cents: 0,
      total_pledges: 0,
    };

    return res.status(200).json(
      successResponse({
        pledges,
        totals: {
          total_fans: Number(totals.total_fans ?? 0),
          total_amount_cents: Number(totals.total_amount_cents ?? 0),
          total_pledges: Number(totals.total_pledges ?? 0),
        },
      })
    );
  } catch (error) {
    console.error("Error fetching recent pledges:", error);
    // The envelope's two fields have two jobs: `error` is the stable code a client branches on,
    // `message` is what a fan may read verbatim. One prose argument put developer text in the
    // code slot and left the fan with nothing to read.
    return res
      .status(500)
      .json(
        errorResponse("recent_pledges_failed", "We could not load recent pledges right now.")
      );
  }
}
