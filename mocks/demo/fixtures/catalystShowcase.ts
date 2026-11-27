import type { Row } from "../store";
import { IDS, seqId } from "./ids";
import { sig, type SigSpec } from "./nominationSignatures";

/**
 * TWO CATALYSTS on the pledge showcase nomination (Sam Altman on the Lex Fridman Podcast),
 * so the catalyst page and the nomination page's "Championed by" row can be seen with
 * zero backend (docs/architecture/catalyst-claim.md):
 *
 *   - Nora Quinn (@noraquinn): invited, not yet championing. Open /c/noraquinn?claim, then
 *     "Champion this conversation": start the demo with NEXT_PUBLIC_DEMO_X_HANDLE=noraquinn so the
 *     demo X sign-in is hers (mocks/demo/boundaries/browserClient.ts).
 *   - Ellis Ward (@ellisward): championing it since he signed in with X; 12 votes came
 *     through his link (referrer_code "ellisw42"). /c/ellisward, and "Championed by" on
 *     /podcasts/lex-fridman-podcast/guests/sam-altman-d3a002.
 *
 * Their posts are written for the demo, as are the people: the photos are Unsplash
 * portraits (Unsplash License) in public/faces/demo, ids 1500648767791-00dcc994a43e,
 * 1494790108377-be9c29b29330, 1507003211169-0a1dd7228f2d, 1438761681033-6461ffad8d80,
 * 1472099645785-5658abf4ff4e, 1544005313-94ddf0286df2, 1599566150163-29194dcaad36 and
 * 1534528741775-53994a69daeb, in fan-1 to fan-8 order.
 *
 * The recent votes are dated from the moment the demo starts (the last six days), so
 * "+N this week" stays true however long after today the demo runs. Every other date is
 * fixed, and all of them fall after the showcase's own votes (fixtures/nominationSignatures.ts,
 * family 0204), which keeps signature_number in date order.
 */

const DAY = 24 * 60 * 60 * 1000;
const ago = (days: number, hours = 0) => new Date(Date.now() - days * DAY - hours * 60 * 60 * 1000).toISOString();

const NORA_REF = "noraq7k2";
const ELLIS_REF = "ellisw42";

function person(
  id: string,
  slug: string,
  handle: string | null,
  first: string,
  last: string,
  photo: string,
  extra: Partial<Row> = {},
): Row {
  return {
    id,
    slug,
    x_handle: handle,
    first_name: first,
    last_name: last,
    username: null,
    email: null,
    bio: null,
    image_url: `/faces/demo/${photo}`,
    x_follower_count: null,
    profile_type: "user",
    node_type: "fan",
    custom_title: null,
    created_at: "2026-08-20T10:00:00Z",
    updated_at: "2026-08-20T10:00:00Z",
    ...extra,
  };
}

export const catalystShowcaseProfiles: Row[] = [
  // Found through her post on X; nobody has signed in as her yet, so the profile is a reserved one.
  person(IDS.catalystNora, "nora-quinn-d3c001", "@noraquinn", "Nora", "Quinn", "fan-2.jpg", {
    bio: "Writes about AI and work. Listens to every long-form interview twice.",
    x_follower_count: 4180,
    profile_type: "reserved",
  }),
  // He signed in with X to champion it, which turned his reserved profile into his account.
  person(IDS.catalystEllis, "ellis-ward-d3c002", "@ellisward", "Ellis", "Ward", "fan-3.jpg", {
    bio: "Product designer. Writes a newsletter about the people building AI.",
    x_follower_count: 12600,
    email: "ellis.ward@example.com",
  }),
  person(IDS.fanDaniel, "daniel-ross-d3c003", null, "Daniel", "Ross", "fan-1.jpg", { email: "daniel.ross@example.com" }),
  person(IDS.fanClara, "clara-voss-d3c004", null, "Clara", "Voss", "fan-4.jpg", { email: "clara.voss@example.com" }),
  person(IDS.fanMartin, "martin-brandt-d3c005", null, "Martin", "Brandt", "fan-5.jpg", { email: "martin.brandt@example.com" }),
  person(IDS.fanLea, "lea-romano-d3c006", null, "Lea", "Romano", "fan-6.jpg", { email: "lea.romano@example.com" }),
  person(IDS.fanJonas, "jonas-berg-d3c007", null, "Jonas", "Berg", "fan-7.jpg", { email: "jonas.berg@example.com" }),
  person(IDS.fanIris, "iris-tan-d3c008", null, "Iris", "Tan", "fan-8.jpg", { email: "iris.tan@example.com" }),
];

function catalystRow(n: number, fields: Row): Row {
  return {
    id: seqId(1103, n),
    podcast_id: IDS.podcastLexFridman,
    nominee_profile_id: IDS.profAltman,
    // nomination_catalysts.x_handle is the NOMINEE's handle, not the catalyst's.
    x_handle: "@sama",
    descriptor: null,
    comment: null,
    social_url: null,
    claimed_at: null,
    claim_source: null,
    ...fields,
  };
}

export const catalystShowcaseCatalysts: Row[] = [
  catalystRow(1, {
    catalyst_profile_id: IDS.catalystEllis,
    name: "Ellis Ward",
    image_url: "/faces/demo/fan-3.jpg",
    social_links: [{ platform: "x", url: "https://x.com/ellisward" }],
    supported: true,
    invited_at: "2026-10-03T11:00:00Z",
    claimed_at: "2026-10-04T09:30:00Z",
    claim_source: "x",
    ref_code: ELLIS_REF,
    support_proof_url: "https://x.com/ellisward/status/1962214470558203904",
    support_quote: "Lex should ask Sam the questions nobody at OpenAI wants asked. The audience is here for exactly that.",
    support_posted_at: "2026-08-28T19:40:00Z",
    display_order: 5,
    created_at: "2026-10-03T11:00:00Z",
  }),
  catalystRow(2, {
    catalyst_profile_id: IDS.catalystNora,
    name: "Nora Quinn",
    image_url: "/faces/demo/fan-2.jpg",
    social_links: [{ platform: "x", url: "https://x.com/noraquinn" }],
    supported: false,
    invited_at: "2026-10-09T16:20:00Z",
    ref_code: NORA_REF,
    support_proof_url: "https://x.com/noraquinn/status/1962801734450069505",
    support_quote:
      "Sam Altman back on Lex, but this time three hours on what happens to jobs and who decides. I would listen to every minute.",
    support_posted_at: "2026-09-02T14:12:00Z",
    display_order: 6,
    created_at: "2026-10-09T16:20:00Z",
  }),
];

// Altman on Lex, after the showcase's 8 votes: Ellis's own vote, then votes from his
// link (with photos), then a few more from elsewhere (family 0205).
const later: SigSpec[] = [
  { n: 9, signerId: IDS.catalystEllis, first: "Ellis", last: "Ward", comment: "This is the conversation I keep waiting for.", createdAt: "2026-10-04T09:35:00Z" },
  { n: 10, signerId: null, first: "Kai", last: "Morgan", createdAt: "2026-10-04T18:10:00Z" },
  { n: 11, signerId: null, first: "Rosa", last: "Diaz", isPublic: false, createdAt: "2026-10-05T07:45:00Z" },
  { n: 12, signerId: null, first: "Omar", last: "Haddad", referrer: ELLIS_REF, createdAt: "2026-10-05T13:30:00Z" },
  { n: 13, signerId: null, first: "Beth", last: "Lyons", createdAt: "2026-10-05T21:05:00Z" },
  { n: 14, signerId: null, first: "Theo", last: "Park", referrer: ELLIS_REF, isPublic: false, createdAt: "2026-10-06T09:20:00Z" },
  { n: 15, signerId: null, first: "Grace", last: "Adeyemi", createdAt: "2026-10-06T15:40:00Z" },
  { n: 16, signerId: IDS.fanDaniel, first: "Daniel", last: "Ross", referrer: ELLIS_REF, createdAt: ago(6, 5) },
  { n: 17, signerId: null, first: "Hugo", last: "Lindqvist", referrer: ELLIS_REF, createdAt: ago(5, 20) },
  { n: 18, signerId: IDS.fanClara, first: "Clara", last: "Voss", referrer: ELLIS_REF, comment: "Ellis sent me. Ask him about compute.", createdAt: ago(5, 9) },
  { n: 19, signerId: null, first: "Priya", last: "Natarajan", referrer: ELLIS_REF, isPublic: false, createdAt: ago(4, 18) },
  { n: 20, signerId: IDS.fanMartin, first: "Martin", last: "Brandt", referrer: ELLIS_REF, createdAt: ago(4, 2) },
  { n: 21, signerId: null, first: "Ben", last: "Whitaker", createdAt: ago(3, 15) },
  { n: 22, signerId: IDS.fanLea, first: "Lea", last: "Romano", referrer: ELLIS_REF, createdAt: ago(2, 22) },
  { n: 23, signerId: null, first: "Ana", last: "Ferreira", referrer: ELLIS_REF, createdAt: ago(2, 6) },
  { n: 24, signerId: IDS.fanJonas, first: "Jonas", last: "Berg", referrer: ELLIS_REF, comment: "Long overdue.", createdAt: ago(1, 13) },
  { n: 25, signerId: null, first: "Mei", last: "Lin", referrer: ELLIS_REF, createdAt: ago(0, 20) },
  { n: 26, signerId: IDS.fanIris, first: "Iris", last: "Tan", referrer: ELLIS_REF, createdAt: ago(0, 3) },
];

export const catalystShowcaseSignatures: Row[] = later.map((s) => sig(IDS.podcastLexFridman, IDS.profAltman, "@sama", 205, s));

// Fan-written questions on the same nomination, so the card's question count is real.
export const catalystShowcaseTopics: Row[] = [
  { n: 1, title: "What would make you slow down a release you believed was safe?", creatorId: IDS.voterAisha },
  { n: 2, title: "Who should decide what a model is allowed to refuse?", creatorId: IDS.fanClara },
  { n: 3, title: "What job do you expect to disappear first, and what replaces it?", creatorId: IDS.catalystEllis },
  { n: 4, title: "What did you get wrong about the last two years?", creatorId: IDS.fanDaniel },
].map((t) => {
  const createdAt = `2026-10-0${4 + t.n}T12:00:00Z`;
  return {
    id: seqId(302, t.n),
    type: "question",
    title: t.title,
    description: null,
    nomination_id: null,
    podcast_id: IDS.podcastLexFridman,
    speaker_x_handle: "@sama",
    speaker_profile_id: IDS.profAltman,
    source_url: null,
    creator_id: t.creatorId,
    source: "user",
    is_featured: false,
    created_at: createdAt,
    updated_at: createdAt,
  };
});
