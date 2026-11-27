import type { VoteSource } from "@/utils/voteSource";

export type { VoteSource };

/** A nomination: one show, one person. Every vote and every signature list belongs to one. */
export interface Pair {
  podcastId: string;
  nomineeProfileId: string;
}

/** Who signs: their profile when known, the address the signature is keyed on, the names it shows. */
export interface Signer {
  profileId: string | null;
  email: string;
  firstName: string;
  lastName: string;
  displayName: string;
}

/** The core's input: everything a signature row is written from. */
export interface SignatureInput {
  pair: Pair;
  signer: Signer;
  isPublic: boolean;
  comment: string | null;
  ipHash: string | null;
  referrerCode: string | null;
  /** Where the vote was cast or found (`nomination_signatures.source`, shown in the app). */
  source: VoteSource;
  /** The original post's date, for an imported vote; the insert time otherwise. */
  createdAt?: string | null;
  /** The scraped post an imported vote came from. */
  contentUrl?: string | null;
}

/** A fan vote's input: the source and listing are the variant's. */
export type VoteInput = Pick<SignatureInput, "pair" | "signer" | "comment" | "ipHash" | "referrerCode">;

/** What a fan needs about their own signature: the `?ref=` code, "Voter #N", their words. */
export interface OwnSignature {
  id: string;
  inviteCode: string | null;
  signatureNumber: number | null;
  comment: string | null;
}

/** A vote as recorded: `isNew` false when the address had already signed (that signature comes back). */
export interface RecordedVote extends OwnSignature {
  isNew: boolean;
}

/** A viewer by profile or by the address they voted with (at least one). */
export interface ViewerKey {
  profileId: string | null;
  email: string | null;
}

/** The row a comment was written on: what the caller's side effects need. */
export interface CommentedSignature {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  displayName: string | null;
  isPublic: boolean;
  signerId: string | null;
}

/** An admin, as `guard` established them (`auth: "admin"`). */
export interface AdminActor {
  isAdmin: boolean;
}

/** `listSignatures`' filters: data, never a mode. */
export interface SignatureFilter {
  publicOnly: boolean;
  withComment: boolean;
  featuredOnly: boolean;
  /** Only signatures with an approved, ready video. */
  withVideo: boolean;
}

export interface SignatureListQuery {
  pair: Pair;
  filter?: Partial<SignatureFilter>;
  /** Opaque keyset cursor from the previous page's `nextCursor`. */
  cursor?: string | null;
  limit?: number;
  /** Count every row the filter matches (first page). */
  withCount?: boolean;
}

/**
 * A signature as a list shows it. A private one is redacted here: "Anonymous", no names, no
 * signer; its words and its source stay (as the signatures route served them).
 */
export interface ListedSignature {
  id: string;
  displayName: string;
  firstName: string | null;
  lastName: string | null;
  comment: string | null;
  isPublic: boolean;
  isFeatured: boolean;
  signatureNumber: number | null;
  createdAt: string | null;
  source: VoteSource;
  contentUrl: string | null;
  signer: { id: string; slug: string | null; xHandle: string | null; imageUrl: string | null } | null;
}

export interface SignaturePage {
  rows: ListedSignature[];
  nextCursor: string | null;
  total?: number;
}

export interface PublicSupporters {
  /** Newest first, photos first within the sample; `imageUrl` is render-ready or "". */
  supporters: { id: string; name: string; imageUrl: string }[];
  /** Every public supporter, not just the sample. */
  total: number;
}

/** `listViewerVotes`' answer: the pairs the viewer signed, and each pair's count when asked (keys `podcastId:nomineeProfileId`). */
export interface ViewerVotes {
  voted: string[];
  counts?: Record<string, number>;
}

/** What a browser remembers about a vote it cast without a login cookie (any of them). */
export interface SignatureHints {
  signatureId?: string | null;
  inviteCode?: string | null;
  email?: string | null;
}

/** "Maya invited you": a public signer's display name and photo, nothing more. */
export interface PublicInviter {
  name: string;
  avatarUrl: string | null;
}
