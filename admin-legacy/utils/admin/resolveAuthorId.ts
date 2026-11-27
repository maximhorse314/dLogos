// utils/admin/resolveAuthorId.ts
//
// Resolves which profile id should be written as the row's author for an
// admin-initiated write. Toggle ON (or omitted) → @dlogosxyz seeder. Toggle
// OFF → the calling admin's own profile. Never falls back across roles —
// missing profiles throw, so the failure is loud and the row isn't written
// under the wrong identity.

import type { SupabaseClient } from "@supabase/supabase-js";
import { getSeederProfileId } from "@/admin-legacy/utils/seedNomination/seeder";

export async function resolveAuthorId(
  supabase: SupabaseClient,
  postAsDlogos: boolean | undefined,
  adminAuthUid: string
): Promise<string> {
  if (postAsDlogos === false) {
    const { data, error } = await supabase
      .from("profiles")
      .select("id")
      .eq("supabase_user_id", adminAuthUid)
      .limit(1)
      .single();
    if (error || !data?.id) {
      throw new Error(
        `[resolveAuthorId] Cannot find admin profile for supabase_user_id=${adminAuthUid}. Error: ${error?.message ?? "no row"}`
      );
    }
    return data.id;
  }
  return getSeederProfileId(supabase);
}
