// The share cards' live facts against real SQL (PGlite, demo fixtures): a show's board, a person's
// shows, standing and momentum (over services/nominations' lists, no HTTP), and the hub gallery's
// nomination facts and extras, keyed by profile id. Every count is read, never a guessed zero.
// `npm run test:pglite`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { and, eq, sql } from "drizzle-orm";
import { getDemoDb } from "@/db/demo";
import { nominationSignatures as ns } from "@/db/schema";
import { podcastCardFacts, speakerCardFacts, speakerMomentumFacts } from "@/services/shareCards/boards";
import { nominationCardFacts, nominationExtras } from "@/services/shareCards/hubFacts";
import { IDS } from "@/mocks/demo/fixtures/ids";

const count = async (where: ReturnType<typeof and>) => {
  const db = await getDemoDb();
  const [row] = await db.select({ n: sql<number>`count(*)::int` }).from(ns).where(where);
  return Number(row.n);
};

test("a show's board: its nominees, its votes, its top guests and recent public voters", async () => {
  const db = await getDemoDb();
  const card = await podcastCardFacts(db, { id: IDS.podcastJre, name: "JRE", image: null });
  const nominees = await db.selectDistinct({ id: ns.nomineeProfileId }).from(ns).where(eq(ns.podcastId, IDS.podcastJre));
  assert.ok(card.nominationsCount !== null && card.nominationsCount > 0 && card.nominationsCount <= nominees.length);
  assert.ok(card.votesTotal !== null && card.votesTotal > 0);
  assert.ok(card.topGuests.length > 0 && card.topGuests.length <= 8);
  // Ranked most first.
  assert.deepEqual([...card.topGuests].sort((a, b) => b.votes - a.votes), card.topGuests);
  assert.ok((card.recentVoters ?? []).every((v) => v.name && !/^anonymous/i.test(v.name)));
  assert.ok((card.recentVoters ?? []).length <= 5);
});

test("a person's shows: count, votes, top three with the lead show's standing", async () => {
  const db = await getDemoDb();
  const card = await speakerCardFacts(db, { id: IDS.profCarmack, name: "John Carmack", image: null });
  const votes = await count(eq(ns.nomineeProfileId, IDS.profCarmack));
  assert.ok(card.showsCount !== null && card.showsCount > 0);
  assert.equal(card.votesTotal, votes);
  assert.ok(card.topShows.length > 0 && card.topShows.length <= 3);
  assert.ok(card.topShows[0].board);
  assert.equal(typeof card.topShows[0].board!.isTopGuest, "boolean");
  assert.ok(card.topShows.slice(1).every((s) => s.board === null));
});

test("momentum: windowed votes summed across every show; a person with none states none", async () => {
  const db = await getDemoDb();
  const m = await speakerMomentumFacts(db, { id: IDS.profCarmack, name: "John Carmack", image: null, windowDays: 3650 });
  assert.equal(m.windowDays, 3650);
  assert.equal(m.votesInWindow, await count(eq(ns.nomineeProfileId, IDS.profCarmack)));
  const none = await speakerMomentumFacts(db, { id: "00000000-0000-4000-8000-00000000beef", name: "Nobody", image: null, windowDays: 90 });
  assert.deepEqual([none.votesTotal, none.showsCount, none.topShowsInWindow], [null, 0, []]);
});

test("the hub's nomination facts: the pair's real count, voters and extras by profile id", async () => {
  const db = await getDemoDb();
  const pick = { podcastId: IDS.podcastJre, nomineeProfileId: IDS.profCarmack, podcastName: "JRE", podcastImage: null, guestName: "John", guestImage: null };
  const card = await nominationCardFacts(db, pick);
  assert.equal(card.votes, await count(and(eq(ns.podcastId, IDS.podcastJre), eq(ns.nomineeProfileId, IDS.profCarmack))));
  assert.ok((card.recentVoters ?? []).length <= 4);
  const extras = await nominationExtras(db, pick);
  assert.ok(extras.quotes.length <= 3);
  assert.ok(extras.quotes.every((q) => q.text && q.name && q.role === "fan"));
  const empty = await nominationCardFacts(db, { ...pick, nomineeProfileId: "00000000-0000-4000-8000-00000000beef" });
  assert.equal(empty.votes, null);
  assert.equal(empty.guest.name, "John");
});
