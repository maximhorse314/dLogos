import type { PollKind, PollSubjectType } from "@/constants/pollArchetypes";

export type PollStatus = "open" | "draft" | "hidden" | "decided" | "archived";
export type PollSource = "ai" | "admin" | "host";

export interface PollEvidence {
  title: string;
  url: string;
  publisher?: string;
  published_at?: string;
}

export interface PollOption {
  id: string;
  position: number;
  label: string;
  votesCount: number;
  isWinner: boolean;
  /** Set when the option IS an entity, so the card can render its mark and link it. */
  entity: PollEntityRef | null;
}

export interface PollEntityRef {
  type: "speaker" | "podcast";
  id: string;
  name: string;
  image: string | null;
  href: string;
}

/**
 * The one shape every reader gets. The four-way subject join is resolved once,
 * in `resolvePollSubject`, so the index, the permalink, the podcast page and the
 * rails cannot disagree about what a poll is about.
 */
export interface PollSubject {
  type: PollSubjectType;
  id: string;
  name: string;
  image: string | null;
  href: string;
  /** A person wears a gold ring, a show a violet plate — the app-wide convention. */
  shape: "person" | "show";
  /** Present for nomination subjects: the room the nomination sits in. */
  podcastId?: string;
  podcastName?: string;
}

export interface Poll {
  id: string;
  slug: string;
  kind: PollKind;
  archetype: string;
  question: string;
  stake: string;
  categories: string[];
  status: PollStatus;
  source: PollSource;
  subject: PollSubject | null;
  options: PollOption[];
  votesCount: number;
  openedAt: string | null;
  decidedAt: string | null;
  outcome: string | null;
  /** Admin-only in the API response. */
  evidence?: PollEvidence[];
  needsLink?: boolean;
  /** Up to four real voters, newest first. Empty when only anons have voted. */
  voters?: PollVoter[];
  createdAt: string;
}

/** A face on the voter stack. Real profiles only; anonymous votes have none. */
export interface PollVoter {
  id: string;
  name: string;
  image: string | null;
}

/** What a caller has done with this poll, resolved per request. */
export interface PollViewerState {
  votedOptionId: string | null;
}

export interface PollWithViewer extends Poll {
  viewer: PollViewerState;
}
