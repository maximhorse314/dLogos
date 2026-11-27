// FROZEN ORACLE (2026-10-20): see nominationBundles.pglite.ts.
// The pre-builder types the frozen oracle was written against.
import type { PledgeStats } from "@/interfaces/pledge";
import type { NominationSubject, SignerMoneyFlags } from "@/services/nominations/types";

export type JsonRow = Record<string, unknown>;
export interface FrozenPledgeReads {
  pledgeStats(subject: NominationSubject): Promise<PledgeStats>;
  signerFlags(subject: NominationSubject, signerIds: string[], read: { boosted: boolean; pledged: boolean }): Promise<SignerMoneyFlags>;
}
export interface NominationPageSectionLimits {
  topics?: number;
  signatures?: number;
  featured_signatures?: number;
  videos?: number;
  media?: number;
  links?: number;
  catalysts?: number;
  updates?: number;
}
export type NominationPageSectionsBundle = Record<string, unknown>;
export type NominationPageCoreBundle = Record<string, unknown>;
