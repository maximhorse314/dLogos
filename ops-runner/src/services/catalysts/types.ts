import type { CatalystItem } from "@/schemas/seeding";
import type { CatalystRejectionReason } from "@/constants/catalystResearch";
import type { PersonRow } from "@/services/profiles";
import type { XProfile } from "@/services/xProfiles";

/** Everything resolution touches outside itself, injected so tests need no database or X. */
export interface CatalystResolverDeps {
  /** handle is canonical "@lower". The profile of that X account (X-sourced lookup). */
  findProfileByHandle(handle: string): Promise<PersonRow | null>;
  /** Case-insensitive exact match on both parts, public figures only, at most a handful of rows. */
  findProfilesByName(first: string, last: string): Promise<PersonRow[]>;
  /** null = no such active account; throws = the lookup itself failed. */
  lookupX(handle: string): Promise<XProfile | null>;
  /** handle is canonical "@lower"; the account already passed every check. */
  createProfileFromX(handle: string, account: XProfile): Promise<PersonRow>;
}

export interface ResolveInput {
  candidates: CatalystItem[];
  /** "" when unknown (an admin draft with no nominee profile yet). */
  nomineeProfileId: string;
  existingCatalystProfileIds: string[];
  /** Names of this nomination's existing rows: (podcast, nominee, name) is unique. */
  existingCatalystNames: string[];
  platformProfileId: string;
}

export type ResolveSource = "db_handle" | "db_name" | "x_lookup";

export interface ResolvedCatalyst {
  item: CatalystItem;
  profile: PersonRow;
  source: ResolveSource;
}

export interface CatalystRejection {
  name: string;
  handle: string;
  reason: CatalystRejectionReason;
}

export interface ResolveResult {
  accepted: ResolvedCatalyst[];
  rejected: CatalystRejection[];
}
