// Poll generation's data (services/polls/generation.ts, run by ops-runner's polls-generate job)
// against real SQL (PGlite, demo schema): the candidate pools from the vote counts, the open-subject
// index, the option links, the poll and its options in one transaction, the cap counts.
// `npm run test:pglite`; each file runs in its own process, so the rows below reach no other file.
import { test } from "node:test";
import assert from "node:assert/strict";
import { eq } from "drizzle-orm";
import { getDemoDb } from "@/db/demo";
import { nominationSignatures, podcastNominationMetadata, podcasts, pollOptions, polls, profiles } from "@/db/schema";
import {
  countOpenPolls,
  createPoll,
  emptyOpenSubjects,
  linkPollOptions,
  listNominationCandidates,
  listOpenArchetypes,
  listPodcastCandidates,
  listSpeakerCandidates,
  loadOpenPollSubjects,
  pollOptionPool,
  profileIdentity,
} from "@/services/polls";

const SHOW = { id: "00000000-0000-4000-9300-000000000001", name: "Pollgen Show", slug: "pollgen-show-pg0001", categories: ["ai"] };
const ADA = { id: "00000000-0000-4000-9300-000000000002", slug: "ada-pollgen-pg0002", firstName: "Ada", lastName: "Pollgen", xHandle: "@adapollgen", profileType: "reserved", bio: "Mathematician." };
const NOHANDLE = { id: "00000000-0000-4000-9300-000000000003", slug: "sam-pollgen-pg0003", firstName: "Sam", lastName: "Pollgen", xHandle: null, profileType: "reserved" };

const query = (over: Partial<Parameters<typeof listNominationCandidates>[1]> = {}) => ({
  windowDays: 14, minVotes: 3, maxOpenPerShow: 3, limit: 5, openSubjects: emptyOpenSubjects(), ...over,
});

async function seed() {
  const db = await getDemoDb();
  await db.insert(podcasts).values(SHOW).onConflictDoNothing();
  await db.insert(profiles).values([ADA, NOHANDLE]).onConflictDoNothing();
  const vote = (nomineeProfileId: string, i: number) => ({
    podcastId: SHOW.id, nomineeProfileId, email: `fan${i}-${nomineeProfileId.slice(-4)}@example.com`, firstName: "Fan", lastName: `${i}`, inviteCode: `PG${nomineeProfileId.slice(-2)}${i}`, signatureNumber: i + 1,
  });
  await db.insert(nominationSignatures).values([0, 1, 2, 3].map((i) => vote(ADA.id, i))).onConflictDoNothing();
  await db.insert(nominationSignatures).values([0, 1, 2].map((i) => vote(NOHANDLE.id, i))).onConflictDoNothing();
  return db;
}

test("pools: nominations, speakers and shows ranked by recent votes, under the floor left out", async () => {
  const db = await seed();
  const [adaPerson] = await db.select({ id: profiles.id }).from(profiles).where(eq(profiles.id, ADA.id));
  assert.ok(adaPerson, "fixture person loaded");

  const nominations = await listNominationCandidates(db, query());
  const ada = nominations.find((c) => c.identity === profileIdentity(ADA.id));
  assert.ok(ada, "Ada's nomination is a candidate");
  assert.equal(ada.name, "Ada Pollgen");
  assert.equal(ada.momentum, 4);
  assert.deepEqual(ada.categories, ["ai"]);
  // The subject is the nomination's metadata row, made on demand.
  const [meta] = await db.select({ id: podcastNominationMetadata.id }).from(podcastNominationMetadata).where(eq(podcastNominationMetadata.nomineeProfileId, ADA.id));
  assert.equal(ada.subjectId, meta.id);
  // An X-less nominee has no metadata row to hang a poll on: skipped, not fabricated.
  assert.equal(nominations.some((c) => c.identity === profileIdentity(NOHANDLE.id)), false);

  assert.equal((await listNominationCandidates(db, query({ minVotes: 5 }))).some((c) => c.identity === profileIdentity(ADA.id)), false);
  assert.ok((await listSpeakerCandidates(db, query())).some((c) => c.subjectId === ADA.id));
  assert.ok((await listPodcastCandidates(db, query())).some((c) => c.subjectId === SHOW.id && c.momentum === 7));
});

test("a poll and its options are written together; the open picture and the cap counts see it", async () => {
  const db = await seed();
  const before = await countOpenPolls(db);
  const [candidate] = (await listNominationCandidates(db, query())).filter((c) => c.identity === profileIdentity(ADA.id));
  const written = await createPoll(db, {
    candidate,
    poll: {
      kind: "guest",
      question: "Will Ada Pollgen come on Pollgen Show?",
      stake: "The show asked.",
      evidence: [{ title: "Pollgen Show asked", url: "https://example.com/pollgen", published_at: "2026-10-10" }],
      options: [
        { label: "Pollgen Show", entity: { type: "podcast", name: "pollgen show" } },
        { label: "Ada", entity: { type: "speaker", name: "Ada Pollgen" } },
        { label: "Nobody we know", entity: { type: "speaker", name: "Nobody Atall" } },
      ],
    } as never,
    archetypeKey: "will_they",
    categories: ["ai"],
    generationId: "00000000-0000-4000-9300-0000000000aa",
    autoPublish: true,
    requireLinkedOptions: false,
    modelMeta: { debug: true },
  });
  assert.equal(written.status, "open");
  assert.equal(written.needsLink, true);
  assert.match(written.slug, /^will-ada-pollgen-come-on-pollgen-show-[a-z0-9]{6}$/);

  const options = await db.select().from(pollOptions).where(eq(pollOptions.pollId, written.id));
  assert.equal(options.length, 3);
  assert.equal(options.find((o) => o.position === 0)?.optionPodcastId, SHOW.id);
  assert.equal(options.find((o) => o.position === 1)?.optionProfileId, ADA.id);
  assert.equal(options.find((o) => o.position === 2)?.optionProfileId, null);

  assert.equal(await countOpenPolls(db), before + 1);
  assert.ok((await listOpenArchetypes(db)).includes("will_they"));
  const open = await loadOpenPollSubjects(db);
  assert.ok(open.identities.has(profileIdentity(ADA.id)));
  assert.equal(open.byShow.get(SHOW.id), 1);
  // The person now carries an open poll: no pool offers them again.
  assert.equal((await listSpeakerCandidates(db, query({ openSubjects: open }))).some((c) => c.subjectId === ADA.id), false);

  const [row] = await db.select({ status: polls.status }).from(polls).where(eq(polls.id, written.id));
  assert.equal(row.status, "open");
});

test("held as a draft when linked options are required and one did not link", async () => {
  const db = await seed();
  const { needsLink } = await linkPollOptions(db, { options: [{ label: "Who?", entity: { type: "speaker", name: "Nobody Atall" } }] } as never);
  assert.equal(needsLink, true);
  const written = await createPoll(db, {
    candidate: { subjectType: "speaker", subjectId: NOHANDLE.id },
    poll: { kind: "guest", question: "Draft?", stake: "s", evidence: [{ title: "x", url: "https://example.com/x", published_at: "2026-10-10" }], options: [{ label: "Who?", entity: { type: "speaker", name: "Nobody Atall" } }] } as never,
    archetypeKey: "a", categories: [], generationId: "00000000-0000-4000-9300-0000000000ab", autoPublish: true, requireLinkedOptions: true, modelMeta: {},
  });
  assert.equal(written.status, "draft");
});

test("option pool: a show's nominees by name; for a person, the most-voted shows", async () => {
  const db = await seed();
  const forShow = await pollOptionPool(db, { subjectType: "podcast", podcastId: SHOW.id });
  assert.match(forShow, /Ada Pollgen/);
  assert.match(forShow, /Sam Pollgen/);
  assert.match(await pollOptionPool(db, { subjectType: "speaker" }), /Pollgen Show/);
});
