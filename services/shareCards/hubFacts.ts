import type { Db } from "@/db/client";
import { listCatalysts } from "@/services/catalysts";
import { listPodcastNominations } from "@/services/nominations";
import { listSignatures } from "@/services/votes";
import { listTopicsWithStats } from "@/services/topics";
import { personName } from "@/services/profiles/identity";
import { resolvePersonImage } from "@/lib/share-templates/shared/resolve";
import type { FanMark, NominationCardData, QuoteVoice } from "@/lib/share-templates/shared/types";
import { EMPTY_EXTRAS, type NominationExtras } from "@/lib/share-templates/data/extras";
import { fanFromSignature } from "./boards";

/**
 * A nomination's live facts for the Admin Hub's card gallery (the browser previews every family;
 * the stored cards read theirs in `draw/facts.ts`): its count and recent voters, and the inventory
 * extras (fans' words, the top question, the first catalyst). Every fact is read or absent; an
 * absent one withholds its family with a reason, never a hollow card. Keyed by profile id.
 */

export interface NominationPick {
  podcastId: string;
  nomineeProfileId: string;
  /** What the hub already shows (the card's marks until the read answers). */
  podcastName: string;
  podcastImage: string | null;
  guestName: string;
  guestImage: string | null;
}

/** The pair's real count and its newest public voters (four). */
export async function nominationCardFacts(db: Db, pick: NominationPick): Promise<NominationCardData> {
  const { rows } = await listPodcastNominations(db, { podcastId: pick.podcastId, nomineeProfileId: pick.nomineeProfileId, limit: 1, include: { signatures: 6 } });
  const row = rows[0];
  return {
    guest: { name: row?.nominee.name || pick.guestName, imageUrl: resolvePersonImage(row?.nominee.imageUrl ?? null) ?? pick.guestImage },
    podcast: { name: pick.podcastName, imageUrl: pick.podcastImage },
    votes: row ? row.votes : null,
    recentVoters: (row?.signatures ?? []).map(fanFromSignature).filter((f): f is FanMark => f !== null).slice(0, 4),
  };
}

/** Fans' words (three, from the newest public comments), the most-upvoted question with a vote, the first catalyst. */
export async function nominationExtras(db: Db, pick: Pick<NominationPick, "podcastId" | "nomineeProfileId">): Promise<NominationExtras> {
  const pair = { podcastId: pick.podcastId, nomineeProfileId: pick.nomineeProfileId };
  const [words, topics, catalysts] = await Promise.all([
    listSignatures(db, { pair, filter: { publicOnly: true, withComment: true }, limit: 20 }),
    listTopicsWithStats(db, { podcastId: pick.podcastId, speakerProfileId: pick.nomineeProfileId, type: "question", sort: "most_upvoted", limit: 3 }),
    listCatalysts(db, { ...pair, limit: 1 }).then((page) => page.catalysts),
  ]);

  const quotes: QuoteVoice[] = [];
  for (const sig of words.rows) {
    const text = (sig.comment ?? "").trim();
    const name = sig.displayName.trim() || personName(sig.firstName, sig.lastName);
    if (!text || !name || /^anonymous[_\d]/i.test(name)) continue;
    quotes.push({ text, name, imageUrl: resolvePersonImage(sig.signer?.imageUrl ?? null), role: "fan" });
    if (quotes.length >= 3) break;
  }

  const topic = topics.find((t) => t.title.trim() && t.votes_count >= 1) ?? null;
  const asker = topic ? personName(topic.creator.first_name, topic.creator.last_name) || topic.creator.username || "" : "";
  const question: NominationExtras["question"] = topic
    ? { question: topic.title, asker: asker ? { name: asker, imageUrl: resolvePersonImage(topic.creator.image_url) } : null, wantCount: topic.votes_count }
    : EMPTY_EXTRAS.question;

  const first = catalysts[0] ?? null;
  const catalyst: NominationExtras["catalyst"] = first
    ? { catalyst: { name: first.name || "Catalyst", imageUrl: resolvePersonImage(first.image_url) }, descriptor: first.descriptor?.trim() || null }
    : EMPTY_EXTRAS.catalyst;

  return { quotes, question, catalyst };
}
