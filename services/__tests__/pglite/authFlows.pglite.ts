// The sign-in flows against real SQL (PGlite, demo fixtures). `npm run test:pglite`.
// Supabase Auth is the demo's (DEMO_MODE): `auth.getUser` decodes a `demo-jwt.` token, the
// identity a demo browser session carries, so each case states exactly who Supabase verified.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { eq } from "drizzle-orm";
import { getDemoDb } from "@/db/demo";
import { nominationSignatures, podcasts, profiles } from "@/db/schema";
import { isAppError } from "@/lib/errors";
import { claimX, findAuthProfileId, identityToRestore, linkX, signInEmailCode, signInEmailOnly, signInX } from "@/services/auth";

const savedDemo = process.env.DEMO_MODE;
process.env.DEMO_MODE = "1";
after(() => {
  if (savedDemo === undefined) delete process.env.DEMO_MODE;
  else process.env.DEMO_MODE = savedDemo;
});

const uid = () => Math.random().toString(36).slice(2, 10);
const code = (c: string, reason?: string) => (e: unknown) => isAppError(e) && e.code === c && (!reason || e.details?.reason === reason);

/** The access token of a Supabase user the demo's `auth.getUser` verifies. */
function token(user: { id: string; email?: string | null; xHandle?: string }): string {
  const x = user.xHandle ? [{ provider: "twitter", id: `x-${user.xHandle}`, identity_data: { user_name: user.xHandle } }] : [];
  const payload = { sub: user.id, email: user.email ?? null, user_metadata: user.xHandle ? { user_name: user.xHandle } : {}, identities: x };
  return `demo-jwt.${Buffer.from(JSON.stringify(payload)).toString("base64")}`;
}

async function insert(values: Partial<typeof profiles.$inferInsert>) {
  const db = await getDemoDb();
  const [row] = await db
    .insert(profiles)
    .values({ slug: `p-${uid()}`, profileType: "user", ...values } as typeof profiles.$inferInsert)
    .returning({ id: profiles.id });
  return row.id;
}

const ORIGIN = "https://podcastshaper.com";

test("email-only: a new address is a new profile; an address with an account (any case) gets the code instead", async () => {
  const db = await getDemoDb();
  const email = `new-${uid()}@example.com`;
  const made = await signInEmailOnly(db, { email: ` ${email.toUpperCase()} `, origin: ORIGIN, firstName: "Ada" });
  assert.ok("profile" in made);
  assert.equal(made.profile.email, email);
  assert.equal(made.profile.first_name, "Ada");
  assert.equal(made.profile.supabase_user_id, null);

  const again = await signInEmailOnly(db, { email: email.toUpperCase(), origin: ORIGIN, firstName: "Mallory" });
  assert.deepEqual(again, { codeSentTo: email });
  const [row] = await db.select({ first: profiles.firstName }).from(profiles).where(eq(profiles.id, made.profile.id));
  assert.equal(row.first, "Ada");
});

test("email code: needs a token Supabase verifies; makes the profile once, then finds it and refreshes the names", async () => {
  const db = await getDemoDb();
  await assert.rejects(signInEmailCode(db, { accessToken: "" }), code("sign_in", "no_token"));
  await assert.rejects(signInEmailCode(db, { accessToken: "not-a-demo-token" }), code("sign_in", "token_rejected"));

  const user = { id: crypto.randomUUID(), email: `code-${uid()}@example.com` };
  const first = await signInEmailCode(db, { accessToken: token(user), firstName: "Grace" });
  assert.equal(first.newAccount, true);
  assert.equal(first.profile.email, user.email);
  assert.equal(first.profile.supabase_user_id, user.id);
  // The verified user, which the identity cookie carries when it is the profile's linked user (a server read of the fan's pledges).
  assert.equal(first.verifiedUserId, user.id);
  const second = await signInEmailCode(db, { accessToken: token(user), lastName: "Hopper" });
  assert.equal(second.verifiedUserId, user.id);
  assert.deepEqual([second.profile.id, second.newAccount], [first.profile.id, false]);
  assert.deepEqual([second.profile.first_name, second.profile.last_name], ["Grace", "Hopper"]);
  // The welcome email goes out on the first link only.
  assert.deepEqual([first.firstLink, second.firstLink], [true, false]);
});

test("email code after an email change: the Supabase user's own profile, never a second one", async () => {
  const db = await getDemoDb();
  const user = { id: crypto.randomUUID(), email: `changed-${uid()}@example.com` };
  const id = await insert({ email: `before-${uid()}@example.com`, supabaseUserId: user.id });
  const before = await db.select({ id: profiles.id }).from(profiles);
  const signedIn = await signInEmailCode(db, { accessToken: token(user) });
  assert.deepEqual([signedIn.profile.id, signedIn.newAccount, signedIn.firstLink], [id, false, false]);
  assert.equal((await db.select({ id: profiles.id }).from(profiles)).length, before.length);
});

test("first link (the welcome email): an email-only profile's first verified sign-in links it, once", async () => {
  const db = await getDemoDb();
  const email = `welcome-${uid()}@example.com`;
  const shallow = await signInEmailOnly(db, { email, origin: ORIGIN });
  assert.ok("profile" in shallow);
  // The code goes out through the demo's generateLink (no email is sent in demo mode).
  assert.deepEqual(await signInEmailOnly(db, { email, origin: ORIGIN }), { codeSentTo: email });
  const user = { id: crypto.randomUUID(), email };
  const linked = await signInEmailCode(db, { accessToken: token(user) });
  assert.deepEqual([linked.profile.id, linked.newAccount, linked.firstLink], [shallow.profile.id, false, true]);
  assert.equal((await signInEmailCode(db, { accessToken: token(user) })).firstLink, false);

  const owner = await insert({ email: `xwelcome-${uid()}@example.com` });
  const viaX = await signInX(db, { accessToken: token({ id: crypto.randomUUID(), xHandle: `wx_${uid()}` }), email: (await db.select({ e: profiles.email }).from(profiles).where(eq(profiles.id, owner)))[0].e! });
  assert.deepEqual([viaX.profile.id, viaX.firstLink], [owner, true]);
});

test("X sign-in: adopts a reserved holder, takes an address's profile, or makes one; never another address's", async () => {
  const db = await getDemoDb();

  const scraped = `@sc_${uid()}`;
  const reservedId = await insert({ xHandle: scraped, profileType: "reserved" });
  const adopter = { id: crypto.randomUUID(), email: `adopt-${uid()}@example.com`, xHandle: scraped.slice(1).toUpperCase() };
  const adopted = await signInX(db, { accessToken: token(adopter), email: adopter.email });
  assert.equal(adopted.profile.id, reservedId);
  assert.equal(adopted.profile.profile_type, "user");
  assert.equal(adopted.profile.email, adopter.email);
  assert.equal(adopted.unconfirmedHandle, scraped);
  assert.deepEqual([adopted.verifiedUserId, adopted.profile.supabase_user_id], [adopter.id, adopter.id]);
  assert.equal(adopted.hadXHandle, false);
  assert.equal(adopted.newAccount, true);
  const back = await signInX(db, { accessToken: token(adopter), email: adopter.email });
  assert.deepEqual([back.profile.id, back.hadXHandle, back.unconfirmedHandle, back.newAccount], [reservedId, true, undefined, false]);

  await assert.rejects(signInX(db, { accessToken: token({ ...adopter, email: "x@example.com" }), email: "other@example.com" }), code("forbidden", "email_mismatch"));
  await assert.rejects(signInX(db, { accessToken: token({ id: crypto.randomUUID() }), email: "a@example.com" }), code("invalid_input"));

  const emailOwner = `owner-${uid()}@example.com`;
  const ownerId = await insert({ email: emailOwner });
  const handle = `fr_${uid()}`;
  const linked = await signInX(db, { accessToken: token({ id: crypto.randomUUID(), xHandle: handle }), email: emailOwner });
  assert.deepEqual([linked.profile.id, linked.profile.x_handle, linked.hadXHandle, linked.newAccount], [ownerId, `@${handle}`, false, false]);

  const second = `se_${uid()}`;
  const separate = await signInX(db, { accessToken: token({ id: crypto.randomUUID(), xHandle: second }), email: emailOwner });
  assert.notEqual(separate.profile.id, ownerId);
  assert.deepEqual([separate.profile.email, separate.profile.x_handle, separate.hadXHandle], [null, `@${second}`, true]);

  const brandNew = `br_${uid()}`;
  const newEmail = `brand-${uid()}@example.com`;
  const made = await signInX(db, { accessToken: token({ id: crypto.randomUUID(), email: newEmail, xHandle: brandNew }), email: newEmail, firstName: "New" });
  assert.deepEqual([made.profile.email, made.profile.x_handle, made.profile.first_name, made.hadXHandle, made.newAccount], [newEmail, `@${brandNew}`, "New", false, true]);
});

test("X claim: the email account folds in the reserved holder and its votes; refuses another X or another's account", async () => {
  const db = await getDemoDb();
  const [show] = await db.select({ id: podcasts.id }).from(podcasts).limit(1);

  const email = `claim-${uid()}@example.com`;
  const supabaseId = crypto.randomUUID();
  const mine = await insert({ email, supabaseUserId: supabaseId, firstName: "Mine" });
  const scraped = `@cl_${uid()}`;
  const reservedId = await insert({ xHandle: scraped, profileType: "reserved", bio: "Scraped bio.", xFollowerCount: 4200 });
  const [vote] = await db
    .insert(nominationSignatures)
    .values({ podcastId: show.id, nomineeProfileId: reservedId, firstName: "V", lastName: "Oter", email: `v-${uid()}@example.com`, inviteCode: uid().slice(0, 8) })
    .returning({ id: nominationSignatures.id });

  const stranger = token({ id: crypto.randomUUID(), email: "stranger@example.com", xHandle: scraped.slice(1) });
  await assert.rejects(claimX(db, { accessToken: stranger, profileId: mine }), code("forbidden", "not_owner"));

  const claimed = await claimX(db, { accessToken: token({ id: supabaseId, email, xHandle: scraped.slice(1) }), profileId: mine });
  assert.deepEqual([claimed.profile.id, claimed.newAccount], [mine, false]);
  assert.equal(claimed.profile.x_handle, scraped);
  assert.deepEqual([claimed.profile.bio, claimed.profile.x_follower_count], ["Scraped bio.", 4200]);
  assert.equal(claimed.unconfirmedHandle, scraped);
  assert.equal((await db.select({ id: profiles.id }).from(profiles).where(eq(profiles.id, reservedId))).length, 0);
  const [moved] = await db.select({ nominee: nominationSignatures.nomineeProfileId }).from(nominationSignatures).where(eq(nominationSignatures.id, vote.id));
  assert.equal(moved.nominee, mine);

  const same = await claimX(db, { accessToken: token({ id: supabaseId, email, xHandle: scraped.slice(1) }), profileId: mine });
  assert.deepEqual([same.profile.id, same.hadXHandle], [mine, true]);
  await assert.rejects(claimX(db, { accessToken: token({ id: supabaseId, email, xHandle: `ot_${uid()}` }), profileId: mine }), code("other_x_linked"));

  const otherEmail = `held-${uid()}@example.com`;
  const heldHandle = `@hd_${uid()}`;
  await insert({ email: otherEmail, xHandle: heldHandle });
  const fresh = await insert({ email: `fresh-${uid()}@example.com` });
  const freshEmail = (await db.select({ email: profiles.email }).from(profiles).where(eq(profiles.id, fresh)))[0].email;
  await assert.rejects(claimX(db, { accessToken: token({ id: crypto.randomUUID(), email: freshEmail, xHandle: heldHandle.slice(1) }), profileId: fresh }), code("x_already_linked"));
});

test("X link from the settings: the owner's profile takes a free handle; someone else's session is refused", async () => {
  const db = await getDemoDb();
  const supabaseId = crypto.randomUUID();
  const mine = await insert({ email: `link-${uid()}@example.com`, supabaseUserId: supabaseId });
  const handle = `ln_${uid()}`;
  await assert.rejects(linkX(db, { accessToken: token({ id: crypto.randomUUID(), xHandle: handle }), profileId: mine }), code("forbidden", "not_owner"));
  const linked = await linkX(db, { accessToken: token({ id: supabaseId, xHandle: handle }), profileId: mine, imageUrl: "x.png" });
  assert.deepEqual([linked.profile.id, linked.profile.x_handle, linked.profile.image_url], [mine, `@${handle}`, "x.png"]);
  await assert.rejects(linkX(db, { accessToken: token({ id: supabaseId }), profileId: mine }), code("sign_in", "no_x"));
});

test("an X handle counts only from the user's X identity: a user_metadata name alone (rewritable by any user) is refused", async () => {
  const db = await getDemoDb();
  const supabaseId = crypto.randomUUID();
  const mine = await insert({ email: `meta-${uid()}@example.com`, supabaseUserId: supabaseId });
  const victim = `vi_${uid()}`;
  await insert({ xHandle: `@${victim}`, profileType: "reserved" });
  const forged = `demo-jwt.${Buffer.from(JSON.stringify({ sub: supabaseId, email: null, user_metadata: { user_name: victim }, identities: [] })).toString("base64")}`;
  await assert.rejects(linkX(db, { accessToken: forged, profileId: mine }), code("sign_in", "no_x"));
  await assert.rejects(signInX(db, { accessToken: forged, email: `meta-${uid()}@example.com` }), code("invalid_input", "x_handle_and_email_required"));
});

test("X link takeover: a reserved holder folds into the owner's profile; two accounts with an address are refused", async () => {
  const db = await getDemoDb();
  const [show] = await db.select({ id: podcasts.id }).from(podcasts).limit(1);

  // A reserved holder and an account with an address: the holder folds in (votes, bio), never signed in.
  const supabaseId = crypto.randomUUID();
  const mine = await insert({ email: `mine-${uid()}@example.com`, supabaseUserId: supabaseId });
  const scraped = `sc_${uid()}`;
  const reservedId = await insert({ xHandle: `@${scraped}`, profileType: "reserved", bio: "Scraped bio." });
  const [vote] = await db
    .insert(nominationSignatures)
    .values({ podcastId: show.id, nomineeProfileId: reservedId, firstName: "V", lastName: "Oter", email: `v-${uid()}@example.com`, inviteCode: uid().slice(0, 8) })
    .returning({ id: nominationSignatures.id });
  const merged = await linkX(db, { accessToken: token({ id: supabaseId, xHandle: scraped }), profileId: mine });
  assert.deepEqual([merged.profile.id, merged.profile.x_handle, merged.unconfirmedHandle], [mine, `@${scraped}`, `@${scraped}`]);
  assert.equal((await db.select({ bio: profiles.bio }).from(profiles).where(eq(profiles.id, mine)))[0].bio, "Scraped bio.");
  assert.equal((await db.select({ id: profiles.id }).from(profiles).where(eq(profiles.id, reservedId))).length, 0);
  const [moved] = await db.select({ nominee: nominationSignatures.nomineeProfileId }).from(nominationSignatures).where(eq(nominationSignatures.id, vote.id));
  assert.equal(moved.nominee, mine);

  // Both with an address: refused.
  const held = `hd_${uid()}`;
  await insert({ email: `holder-${uid()}@example.com`, xHandle: `@${held}`, supabaseUserId: crypto.randomUUID() });
  await assert.rejects(linkX(db, { accessToken: token({ id: supabaseId, xHandle: held }), profileId: mine }), code("x_already_linked"));
});

test("identityToRestore: the profile of a verified Supabase user whose cookie is missing or names another address", async () => {
  const db = await getDemoDb();
  const supabaseId = crypto.randomUUID();
  const email = `cookie-${uid()}@example.com`;
  const id = await insert({ email, supabaseUserId: supabaseId, xHandle: `@cookie_${uid()}` });
  const user = { id: supabaseId, email };
  assert.deepEqual(await identityToRestore(db, { user, cookie: null }), { id, email, x_handle: (await db.select({ h: profiles.xHandle }).from(profiles).where(eq(profiles.id, id)))[0].h });
  assert.equal(await identityToRestore(db, { user, cookie: { email: email.toUpperCase() } }), null);
  assert.equal((await identityToRestore(db, { user, cookie: { email: "other@example.com" } }))?.id, id);
  assert.equal(await identityToRestore(db, { user: { id: crypto.randomUUID(), email }, cookie: null }), null);
});

test("findAuthProfileId: our token's profile id, else the Supabase user, the Dynamic user, then the address; null unless one matches", async () => {
  const db = await getDemoDb();
  const supabaseId = crypto.randomUUID();
  const dynamicId = crypto.randomUUID();
  const email = `who-${uid()}@example.com`;
  const id = await insert({ email, supabaseUserId: supabaseId, dynamicUserId: dynamicId });
  assert.equal(await findAuthProfileId(db, { profileId: id, email: "someone-else@example.com" }), id);
  assert.equal(await findAuthProfileId(db, { supabaseUserId: supabaseId }), id);
  assert.equal(await findAuthProfileId(db, { dynamicUserId: dynamicId }), id);
  assert.equal(await findAuthProfileId(db, { email }), id);
  assert.equal(await findAuthProfileId(db, { email: `nobody-${uid()}@example.com` }), null);
  assert.equal(await findAuthProfileId(db, {}), null);
});
