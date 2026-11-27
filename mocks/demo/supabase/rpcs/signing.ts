// The sign/vote write path. The engage flow's deferred vote commit calls
// create_nomination_signature (v1-era RPC still used by the modern route via
// services/nomineeProfileService.createNominationSignature). Returns
// [{id, invite_code, signature_number, is_new}] and dedups on
// (podcast, nominee, email) with is_new=false, mirroring the prod function's
// idempotency (route treats duplicates as success).
import type { RpcHandler } from "./registry";
import { atLower, eq } from "./helpers";

function makeInviteCode(n: number): string {
  return `DEMO${String(n).padStart(4, "0")}`;
}

export const createNominationSignature: RpcHandler = (store, args) => {
  const sigs = store.table("nomination_signatures");
  const handle = atLower(args.p_x_handle);
  const email = String(args.p_email ?? "").toLowerCase();

  const mine = sigs.filter(
    (s) => eq(s.podcast_id, args.p_podcast_id) && atLower(s.x_handle) === handle,
  );
  const existing = mine.find(
    (s) =>
      String(s.email ?? "").toLowerCase() === email ||
      (args.p_signer_id && eq(s.signer_id, args.p_signer_id)),
  );
  if (existing) {
    return [
      {
        id: existing.id,
        invite_code: existing.invite_code ?? null,
        signature_number: existing.signature_number ?? null,
        is_new: false,
      },
    ];
  }

  // The prod RPC's trigger syncs nominee_profile_id from x_handle; do it here
  // so profile-keyed reads (counts, supporters wall) pick the new row up.
  const nominee = store.table("profiles").find((p) => atLower(p.x_handle) === handle);
  const now = new Date().toISOString();
  const signatureNumber = mine.length + 1;
  const inviteCode = makeInviteCode(sigs.length + 1);
  const row = {
    id: `d3000000-9999-4000-8000-${String(sigs.length + 1).padStart(12, "0")}`,
    podcast_id: args.p_podcast_id,
    nominee_profile_id: nominee?.id ?? null,
    x_handle: handle,
    signer_id: args.p_signer_id ?? null,
    email,
    first_name: args.p_first_name ?? null,
    last_name: args.p_last_name ?? null,
    display_name: args.p_display_name ?? null,
    comment: args.p_comment ?? null,
    is_public: args.p_is_public !== false,
    is_featured: false,
    signature_number: signatureNumber,
    invite_code: inviteCode,
    referrer_code: args.p_referrer_code ?? null,
    source: "app",
    content_url: null,
    field: null,
    created_at: now,
    updated_at: now,
  };
  sigs.push(row);
  return [{ id: row.id, invite_code: inviteCode, signature_number: signatureNumber, is_new: true }];
};

/** Short unique-enough code; the X-less sign path requests one explicitly. */
export const generateNominationInviteCode: RpcHandler = (store) => {
  return makeInviteCode(store.table("nomination_signatures").length + 1);
};
