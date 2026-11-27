import type { LiveShow, LiveSpeaker } from "./liveData";

/**
 * The flow's survival kit for an OAuth round trip.
 *
 * X and Google sign-in are FULL-PAGE REDIRECTS, so everything the fan built —
 * the pair, their comment — dies with the page. Email OTP never needed this
 * (it stays on-page and the in-memory replay covers it). This record is
 * written at the moment an OAuth button is pressed, and read back when the
 * flow next mounts with an identity present: the pair is restored, the
 * commit replays with the saved comment, and the fan lands on the rally step
 * instead of starting over on the home page. /nominate mounts the flow as the
 * page itself; for a flow that lives in a modal (the landing hero, a Nav's
 * "Start a nomination", a card's Vote), components/nominate/PendingFlowResume
 * reopens it on the page the record was saved from.
 *
 * Ten-minute expiry, mirroring pendingNominationSign's convention: a stale
 * record re-casting a vote the fan abandoned half an hour ago would be a
 * write they did not ask for.
 *
 * READ IS NON-DESTRUCTIVE (`peekPendingFlow`); the record is only removed by
 * an explicit `clearPendingFlow()` call, which the flow makes once the vote
 * it describes has ACTUALLY COMMITTED — not once it has merely been read.
 * The earlier shape (read-and-clear-on-read) protected against a double
 * vote at the wrong moment: the write itself is already idempotent
 * server-side (an existing signature answers 409/already-signed, which
 * `useVoteCommit` treats as success), so nothing downstream needed the
 * record gone the instant it was seen. What DID need it to survive: any
 * remount between "the record was read" and "the vote committed" — a slow
 * network, a transient error boundary recovery in an unrelated component,
 * anything — used to find nothing on the second mount and strand the fan
 * with no way back to what they had already built. Peek-then-clear-on-
 * success closes that window: a remount before commit re-peeks the same
 * record and replays again (harmless — the write is idempotent); a remount
 * after commit finds nothing, because clearing already happened.
 */
const KEY = "dlogos_pending_nominate_flow";
const EXPIRY_MS = 10 * 60 * 1000;

/**
 * The entries that WRITE a vote, and therefore the only ones a record may
 * re-arm.
 *
 * The record's whole purpose is to replay a vote commit after a redirect, so a
 * voice or rally entry must never consume one: those attach words to a vote that
 * already exists, and replaying a saved comment through them would turn it into
 * a fresh vote nobody asked for. Naming the kind IN the record is what lets the
 * restore refuse a record written by the other door.
 */
export type PendingFlowEntryKind = "nominate" | "quick";

const ENTRY_KINDS: readonly string[] = ["nominate", "quick"];

export interface PendingFlowRecord {
  /**
   * Which door this was saved from. Absent on a record written before this field
   * existed, which is read as "nominate" — the only entry that could write one.
   */
  entry: PendingFlowEntryKind;
  speaker: {
    key: string;
    slug: string | null;
    handle: string | null;
    name: string;
    shortName: string;
    imageUrl: string;
  };
  show: {
    key: string;
    slug: string;
    id: string | null;
    name: string;
    imageUrl: string;
  };
  comment: string;
  savedAt: number;
  /**
   * `window.location.pathname` at the moment this was saved.
   *
   * WHY THIS EXISTS. Restoring this record is safe on the exact page it was
   * written from — that page reloaded, its OWN pair and comment came back.
   * It is NOT safe to let a DIFFERENT mount pick it up: a fan who abandons an
   * unseeded flow on `/nominate`, then within the 10-minute window opens a
   * SEEDED "Nominate a Guest" modal for an unrelated show, must not have that
   * seed silently overwritten by the leftover pair. The restore effect checks
   * this against its own `window.location.pathname` before touching anything.
   */
  path: string;
}

export function savePendingFlow(
  speaker: LiveSpeaker,
  show: LiveShow,
  comment: string,
  entry: PendingFlowEntryKind = "nominate"
): void {
  try {
    const record: PendingFlowRecord = {
      entry,
      speaker: {
        key: speaker.key,
        slug: speaker.slug,
        handle: speaker.handle,
        name: speaker.name,
        shortName: speaker.shortName,
        imageUrl: speaker.imageUrl,
      },
      show: {
        key: show.key,
        slug: show.slug,
        id: show.id,
        name: show.name,
        imageUrl: show.imageUrl,
      },
      comment,
      savedAt: Date.now(),
      path: window.location.pathname,
    };
    localStorage.setItem(KEY, JSON.stringify(record));
    /*
     * The OAuth callbacks honour this generic slot: without it they land the
     * fan on "/" (pages/auth/signin-with-x-callback.tsx reads it or defaults
     * home), which is the review complaint this module exists to fix.
     */
    localStorage.setItem("returnTo", window.location.pathname + window.location.search);
  } catch {
    // Quota or privacy mode: the fan still signs in, they just re-pick the
    // pair. Losing the shortcut must never block the sign-in itself.
  }
}

/**
 * Read WITHOUT clearing. Safe to call on every mount — a record that is
 * still valid keeps answering the same way until `clearPendingFlow()` says
 * otherwise, so a remount before the vote commits can always try again.
 *
 * Reading before spending is also what lets a LOCKED entry refuse a record that
 * is not its own: one saved for a different door, or for a different pairing than
 * the one it opened with, is left in place for the mount it belongs to.
 */
export function peekPendingFlow(): PendingFlowRecord | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const record = JSON.parse(raw) as PendingFlowRecord;
    if (!record?.speaker?.key || !record?.show?.slug || typeof record.path !== "string") {
      // Garbage rather than a stale-but-shaped record: drop it, there is
      // nothing here worth re-reading.
      localStorage.removeItem(KEY);
      return null;
    }
    if (typeof record.savedAt !== "number" || Date.now() - record.savedAt > EXPIRY_MS) {
      localStorage.removeItem(KEY);
      return null;
    }
    /*
     * A record with no `entry` predates the field and can only have come from the
     * full journey, which is the one door that existed then. A record with a kind
     * this build does not know is dropped rather than guessed at: the kind decides
     * whether a vote gets written.
     */
    const entry = record.entry ?? "nominate";
    if (!ENTRY_KINDS.includes(entry)) {
      localStorage.removeItem(KEY);
      return null;
    }
    return { ...record, entry: entry as PendingFlowEntryKind };
  } catch {
    return null;
  }
}

/**
 * Explicit clear. Called once the vote the record describes has actually
 * committed — never on read — so an interrupted round trip keeps its one
 * chance to replay rather than losing it the instant someone looked.
 */
export function clearPendingFlow(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing to do: if storage is unavailable the record was never going
    // to be read again anyway.
  }
}

/**
 * Is this record about the pair the flow is locked to?
 *
 * Only a locked entry asks. Its pair is the SUBJECT — the fan pressed one card's
 * button — so a record saved for a different pairing must not be poured into it:
 * that would show pairing A in a dialog opened for pairing B and then commit a
 * vote for A. Compared on the identifiers both halves are keyed by (a speaker's
 * key is its slug, else its bare handle; a show's is its slug).
 *
 * Note this asks a NARROWER question than the record's own `path` check, and both
 * are needed: `path` says "this record was written from the page I am on", which a
 * seeded modal opened over that same page also satisfies.
 */
export function recordMatchesPair(
  record: PendingFlowRecord,
  speaker: LiveSpeaker | null,
  show: LiveShow | null
): boolean {
  if (!speaker || !show) return false;
  return record.speaker.key === speaker.key && record.show.slug === show.slug;
}

/** The record's halves as the flow's own types. Counts are unknown, not zero. */
export function speakerFromRecord(record: PendingFlowRecord): LiveSpeaker {
  return { ...record.speaker, openCount: null, totalVotes: null };
}

export function showFromRecord(record: PendingFlowRecord): LiveShow {
  return { ...record.show, totals: null, domains: [] };
}
