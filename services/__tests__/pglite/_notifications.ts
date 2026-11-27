// In-app notifications in the pledge PGlite suites (`createPledgeTestDb` creates the table): a
// profile linked to an auth user an in-app row can be addressed to, and the rows sent to one.
import { randomUUID } from "node:crypto";
import type { PledgeTestDb } from "./_pledgeDb";

/** A profile; with `linked` (the default) it has a Supabase auth user an in-app row can be addressed to. */
export async function seedProfile(t: PledgeTestDb, over: Record<string, unknown> = {}, linked = true): Promise<{ profileId: string; authId: string | null }> {
  const authId = linked ? randomUUID() : null;
  if (authId) await t.pg.query("insert into auth.users (id, email) values ($1, $2)", [authId, `${authId}@x.test`]);
  const tag = randomUUID().slice(0, 8);
  const profileId = await t.insert("profiles", {
    email: `${tag}@x.test`,
    slug: `fan-${tag}`,
    first_name: "Fan",
    profile_type: "user",
    supabase_user_id: authId,
    ...over,
  });
  return { profileId, authId };
}

/** The in-app rows addressed to one auth user, oldest first. */
export async function notificationsTo(t: PledgeTestDb, authId: string): Promise<Array<Record<string, unknown>>> {
  return t.rows("select type, severity, message, metadata, \"from\", \"to\" from notifications where \"to\" = $1 order by id", [authId]);
}
