// utils/seedNomination/seeder.ts
//
// Resolves the profile_id for @dlogosxyz. All AI-seeded rows are attributed to
// this system profile. Throws a clear error if the row is missing — never
// falls back to the calling admin, because fallback would astroturf the origin
// of the content.

import type { SupabaseClient } from "@supabase/supabase-js";

const DLOGOS_HANDLE = "@dlogosxyz";

let memoized: string | null = null;

export async function getSeederProfileId(
  supabase: SupabaseClient
): Promise<string> {
  if (memoized) return memoized;
  const { data, error } = await supabase
    .from("profiles")
    .select("id")
    .eq("x_handle", DLOGOS_HANDLE)
    .limit(1)
    .single();
  if (error || !data?.id) {
    throw new Error(
      `[seeder] Cannot find @dlogosxyz profile. Seeding requires this system profile. Error: ${error?.message ?? "no row"}`
    );
  }
  memoized = data.id;
  return data.id;
}

// Test seam for environments that rotate the dev DB
export function __resetSeederCache() {
  memoized = null;
}
