import type { Row } from "../store";
import { IDS, seqId } from "./ids";

// One row per vote/signature. x_handle @lowercase (prod CHECK constraint).
// Mix of profile-linked signers, email-only rows (signer_id null), public and
// private, with and without comments - the supporters wall exercises all of it.
// signature_number is per-nomination and ordered by created_at.

export interface SigSpec {
  n: number;
  signerId: string | null;
  first: string;
  last: string;
  display?: string | null;
  comment?: string | null;
  isPublic?: boolean;
  /** The rally code on the link the vote came through (a catalyst's ref_code). */
  referrer?: string | null;
  createdAt: string;
}

export function sig(
  podcastId: string,
  nomineeProfileId: string,
  xHandle: string | null,
  family: number,
  s: SigSpec,
): Row {
  return {
    id: seqId(family, s.n),
    podcast_id: podcastId,
    nominee_profile_id: nomineeProfileId,
    x_handle: xHandle,
    signer_id: s.signerId,
    email: `${s.first.toLowerCase()}.${s.last.toLowerCase()}@example.com`,
    first_name: s.first,
    last_name: s.last,
    display_name: s.display ?? null,
    comment: s.comment ?? null,
    is_public: s.isPublic ?? true,
    is_featured: false,
    signature_number: s.n,
    invite_code: null,
    referrer_code: s.referrer ?? null,
    source: "app",
    content_url: null,
    field: null,
    created_at: s.createdAt,
    updated_at: s.createdAt,
  };
}

// Carmack on JRE: 12 votes over three weeks (family 0201)
const carmack: Row[] = (
  [
    { n: 1, signerId: IDS.voterMaya, first: "Maya", last: "Chen", comment: "The Armadillo Aerospace stories alone would carry three hours.", createdAt: "2026-07-08T14:12:00Z" },
    { n: 2, signerId: IDS.voterDev, first: "Dev", last: "Patel", comment: "Carmack going deep on AGI timelines with Joe would be legendary.", createdAt: "2026-07-09T09:30:00Z" },
    { n: 3, signerId: null, first: "Rachel", last: "Kim", createdAt: "2026-07-10T18:45:00Z" },
    { n: 4, signerId: IDS.voterSofia, first: "Sofia", last: "Reyes", display: "Sofia R.", comment: "He explains hard things better than anyone in tech.", createdAt: "2026-07-12T11:20:00Z" },
    { n: 5, signerId: null, first: "James", last: "Wu", isPublic: false, createdAt: "2026-07-14T20:05:00Z" },
    { n: 6, signerId: IDS.voterTom, first: "Tom", last: "Becker", createdAt: "2026-07-16T08:00:00Z" },
    { n: 7, signerId: IDS.voterAisha, first: "Aisha", last: "Khan", comment: "Doom to rockets to AGI. What a career arc.", createdAt: "2026-07-18T15:40:00Z" },
    { n: 8, signerId: null, first: "Pete", last: "Larson", createdAt: "2026-07-20T12:15:00Z" },
    { n: 9, signerId: IDS.voterLiam, first: "Liam", last: "OBrien", comment: "Three hours would not be enough.", createdAt: "2026-07-23T17:55:00Z" },
    { n: 10, signerId: IDS.voterNina, first: "Nina", last: "Petrova", isPublic: false, createdAt: "2026-07-26T10:30:00Z" },
    { n: 11, signerId: IDS.voterMarcus, first: "Marcus", last: "Webb", display: "MW", createdAt: "2026-07-29T19:20:00Z" },
    { n: 12, signerId: null, first: "Elena", last: "Novak", comment: "Please make this happen.", createdAt: "2026-08-01T09:10:00Z" },
  ] as SigSpec[]
).map((s) => sig(IDS.podcastJre, IDS.profCarmack, "@id_aa_carmack", 201, s));

// Altman on JRE: 5 votes (family 0202)
const altman: Row[] = (
  [
    { n: 1, signerId: IDS.voterDev, first: "Dev", last: "Patel", createdAt: "2026-07-11T10:00:00Z" },
    { n: 2, signerId: null, first: "Chris", last: "Doyle", comment: "Would love a real long-form on where AI is actually heading.", createdAt: "2026-07-15T13:25:00Z" },
    { n: 3, signerId: IDS.voterMaya, first: "Maya", last: "Chen", createdAt: "2026-07-19T16:50:00Z" },
    { n: 4, signerId: null, first: "Ivan", last: "Sokolov", isPublic: false, createdAt: "2026-07-24T21:05:00Z" },
    { n: 5, signerId: IDS.voterSofia, first: "Sofia", last: "Reyes", display: "Sofia R.", createdAt: "2026-07-30T08:40:00Z" },
  ] as SigSpec[]
).map((s) => sig(IDS.podcastJre, IDS.profAltman, "@sama", 202, s));

// Jensen on Acquired: a single vote, sparse-page case, X-less nominee (family 0203)
const jensen: Row[] = (
  [
    { n: 1, signerId: IDS.voterTom, first: "Tom", last: "Becker", comment: "The full NVIDIA story from the man himself.", createdAt: "2026-07-22T12:00:00Z" },
  ] as SigSpec[]
).map((s) => sig(IDS.podcastAcquired, IDS.profJensen, null, 203, s));

// Altman on the Lex Fridman Podcast: the pledge showcase (fixtures/pledgeShowcase.ts). Every
// backer there voted here first, the way the pledge flow requires (family 0204).
const altmanOnLex: Row[] = (
  [
    { n: 1, signerId: IDS.voterMaya, first: "Maya", last: "Chen", comment: "The best person to explain where this is all going.", createdAt: "2026-09-20T14:00:00Z" },
    { n: 2, signerId: IDS.voterDev, first: "Dev", last: "Patel", createdAt: "2026-09-22T09:15:00Z" },
    { n: 3, signerId: IDS.voterSofia, first: "Sofia", last: "Reyes", display: "Sofia R.", createdAt: "2026-09-24T18:30:00Z" },
    { n: 4, signerId: IDS.voterTom, first: "Tom", last: "Becker", createdAt: "2026-09-26T12:05:00Z" },
    { n: 5, signerId: IDS.voterAisha, first: "Aisha", last: "Khan", comment: "Three hours on safety and nothing else.", createdAt: "2026-09-28T08:45:00Z" },
    { n: 6, signerId: IDS.voterLiam, first: "Liam", last: "OBrien", createdAt: "2026-09-30T20:10:00Z" },
    { n: 7, signerId: IDS.voterNina, first: "Nina", last: "Petrova", isPublic: false, createdAt: "2026-10-02T10:40:00Z" },
    { n: 8, signerId: null, first: "Rachel", last: "Kim", createdAt: "2026-10-03T16:20:00Z" },
  ] as SigSpec[]
).map((s) => sig(IDS.podcastLexFridman, IDS.profAltman, "@sama", 204, s));

// Vitalik on Bankless: a HIDDEN nomination (its page_config.hidden, nominationContent.ts), so the
// hidden page can be walked: a 404 for a visitor and a fan, the page for an admin (family 0205).
const vitalikOnBankless: Row[] = (
  [
    { n: 1, signerId: IDS.voterMarcus, first: "Marcus", last: "Webb", createdAt: "2026-10-05T11:00:00Z" },
    { n: 2, signerId: null, first: "Rachel", last: "Kim", createdAt: "2026-10-06T09:30:00Z" },
  ] as SigSpec[]
).map((s) => sig(IDS.podcastBankless, IDS.profVitalik, "@vitalikbuterin", 205, s));

// Peterson on Huberman Lab: a third visible speaker with an X handle, so onboarding's speaker step
// (Carmack, Altman, Peterson; Jensen has no handle, Vitalik's pair is hidden) offers its full three
// (family 0206).
const petersonOnHuberman: Row[] = (
  [
    { n: 1, signerId: IDS.voterLiam, first: "Liam", last: "OBrien", comment: "Two hours on discipline and sleep would be gold.", createdAt: "2026-09-18T15:00:00Z" },
    { n: 2, signerId: null, first: "Chris", last: "Doyle", createdAt: "2026-09-25T10:20:00Z" },
    { n: 3, signerId: IDS.voterAisha, first: "Aisha", last: "Khan", createdAt: "2026-10-04T19:45:00Z" },
  ] as SigSpec[]
).map((s) => sig(IDS.podcastHubermanLab, IDS.profPeterson, "@jordanbpeterson", 206, s));

export const nominationSignatures: Row[] = [...carmack, ...altman, ...jensen, ...altmanOnLex, ...vitalikOnBankless, ...petersonOnHuberman];
