import { and, eq, sql, type SQL } from "drizzle-orm";
import { profiles } from "@/db/schema";

/**
 * A profile whose first name (and last name, when given) is exactly this, any case: the one name
 * match on `profiles`, served by `idx_profiles_name_lower` (`lower(first_name), lower(last_name)`).
 * Never `ILIKE`: no btree serves it, so each match read the whole table (docs/playbooks/services.md
 * §9). A last name alone has no index; match on the first name.
 */
export function nameIs(firstName: string, lastName?: string | null): SQL {
  const first = eq(sql`lower(${profiles.firstName})`, sql`lower(${firstName})`);
  return lastName ? and(first, eq(sql`lower(${profiles.lastName})`, sql`lower(${lastName})`))! : first;
}
