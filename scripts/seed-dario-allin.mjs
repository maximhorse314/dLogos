/**
 * Seed ONE rich demo nomination — Dario Amodei on All-In with Chamath, Jason,
 * Sacks & Friedberg — so the whole pledging experience can be walked end to end
 * on a single page: votes with comments, paid boosts, a public pledge board with
 * one private backer, and an assigned beneficiary.
 *
 * This is the single-pairing sibling of scripts/seed-testnet-activity.sql, which
 * seeds the top-N pairings in bulk. Same conventions, so the two are jointly
 * idempotent and equally identifiable:
 *   · ids under the fabricated 'ceed0000-…' prefix (same md5 derivation as
 *     pg_temp.seed_uuid() in the SQL — the transports are interchangeable);
 *   · {"seed": true} in every metadata/payload column that exists;
 *   · consent_text_version 'seed-v1' on pledges.
 *
 * WHERE IT MAY RUN. Preview branches freely. Staging (testnet) deliberately —
 * this writes money-table rows, so running it there is an operator's explicit
 * act, never CI's. NEVER against production.
 *
 *   node scripts/seed-dario-allin.mjs <env-file>
 *
 * where <env-file> carries NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY
 * (e.g. a `vercel env pull` file). No secret is committed here.
 *
 * ORDER IS LOAD-BEARING. The beneficiary is assigned BEFORE any pledge exists:
 * the freeze trigger refuses beneficiary writes once a committed pledge is on
 * the pairing, so a re-run against an already-seeded pairing leaves the existing
 * assignment alone rather than trying to rewrite it.
 *
 * Idempotent: fixed ids + ignore-duplicates. Re-running adds nothing and never
 * duplicates, whatever has changed in the backer pool since.
 */
import { createClient } from "@supabase/supabase-js";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const envFile = process.argv[2];
if (!envFile) {
  console.error("usage: node scripts/seed-dario-allin.mjs <env-file>");
  process.exit(1);
}
const env = Object.fromEntries(
  readFileSync(envFile, "utf8")
    .split("\n")
    .filter((l) => l.includes("=") && !l.trim().startsWith("#"))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i), l.slice(i + 1).replace(/^"|"$/g, "")];
    })
);
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);

// Deterministic v4-shaped UUID under the seed prefix — byte-for-byte the same
// derivation as pg_temp.seed_uuid() in scripts/seed-testnet-activity.sql.
const seedUuid = (key) => {
  const h = createHash("md5").update(key).digest("hex");
  return `ceed0000-${h.slice(0, 4)}-4${h.slice(4, 7)}-8${h.slice(7, 10)}-${h.slice(10, 22)}`;
};
const md5 = (s) => createHash("md5").update(s).digest("hex");

const now = Date.now();
const daysAgo = (d) => new Date(now - d * 86_400_000).toISOString();
const daysAhead = (d) => new Date(now + d * 86_400_000).toISOString();
const fail = (where, error) => {
  throw new Error(`${where}: ${error.message} (${error.code ?? "?"})`);
};
// 23505 = the row is already seeded. Every insert below is "write it if absent".
const tolerate = (where, error) => {
  if (error && error.code !== "23505") fail(where, error);
  return !error;
};

const PODCAST_NAME = "All-In with Chamath, Jason, Sacks & Friedberg";
const NOMINEE_FIRST = "Dario";
const NOMINEE_LAST = "Amodei";
const NOMINEE_HANDLE = "@darioamodei"; // x_handle CHECK: lowercase, '@'-prefixed.

// ── 1. Resolve the pair, creating only what staging is missing ───────────────
// Resolution is by EXACT slug, and that is not fussiness about style — it is the
// only shape this table answers. `podcasts.name` has no index, `slug LIKE 'x%'`
// gets no prefix index either, and a selective `name ILIKE '%All-In with
// Chamath%'` scans the whole catalogue before LIMIT can be satisfied: all three
// hit the statement timeout. Exact slug returns in ~50ms. The broad-pattern
// fallback below is deliberately capped at 10 — the same query at LIMIT 30 also
// times out, because the planner keeps scanning for rows it will then discard.
const PODCAST_SLUG = process.env.ALLIN_PODCAST_SLUG || "all-in-with-chamath-jason-sacks-friedberg-d5ca0794";
let { data: podcast, error: podErr } = await db
  .from("podcasts")
  .select("id,name,slug,page_config")
  .eq("slug", PODCAST_SLUG)
  .maybeSingle();
if (podErr) fail("podcast read", podErr);
if (!podcast) {
  const { data: loose, error: looseErr } = await db
    .from("podcasts")
    .select("id,name,slug,page_config")
    .ilike("name", "%all-in%")
    .limit(10);
  if (looseErr) fail("podcast read (fallback)", looseErr);
  podcast = (loose ?? []).find((p) => p.name === PODCAST_NAME) ?? null;
}
if (!podcast) {
  const row = {
    id: seedUuid("podcast-allin"),
    name: PODCAST_NAME,
    slug: "all-in-with-chamath-jason-sacks-friedberg",
    // Artwork left null on purpose: the image proxy handles an absent cover.
  };
  const { error } = await db.from("podcasts").insert(row);
  if (error) fail("podcast insert", error);
  podcast = { ...row, page_config: null };
  console.log("created podcast", podcast.id);
} else {
  console.log("found podcast", podcast.id, podcast.slug);
}

let { data: nominee, error: nomErr } = await db
  .from("profiles")
  .select("id,first_name,last_name,slug,x_handle")
  .or(`slug.like.dario-amodei*,x_handle.eq.${NOMINEE_HANDLE}`)
  .limit(1)
  .maybeSingle();
if (nomErr) fail("nominee read", nomErr);
if (!nominee) {
  const row = {
    id: seedUuid("profile-dario"),
    first_name: NOMINEE_FIRST,
    last_name: NOMINEE_LAST,
    slug: "dario-amodei",
    username: "dario-amodei",
    x_handle: NOMINEE_HANDLE,
    profile_type: "reserved",
    node_type: "fan",
    is_public: true,
  };
  const { error } = await db.from("profiles").insert(row);
  if (error) fail("nominee insert", error);
  nominee = row;
  console.log("created nominee", nominee.id);
} else {
  console.log("found nominee", nominee.id, nominee.slug);
}

const PODCAST_ID = podcast.id;
const NOMINEE_ID = nominee.id;
const nomineeName = [nominee.first_name, nominee.last_name].filter(Boolean).join(" ").trim() || "Dario Amodei";
const nomineeHandle = nominee.x_handle ?? NOMINEE_HANDLE;

// ── 2. Beneficiary FIRST — before any pledge row exists ──────────────────────
// Mirrors pages/api/v2/admin/pledges/beneficiaries: this script IS the admin act.
const { data: org, error: orgErr } = await db
  .from("verified_organizations")
  .select("id,name,ein")
  .eq("name", "Against Malaria Foundation")
  .eq("is_active", true)
  .maybeSingle();
if (orgErr) fail("org read", orgErr);
if (!org) throw new Error("no active 'Against Malaria Foundation' in verified_organizations — pick another verified org");

const { data: existingBenef, error: benefReadErr } = await db
  .from("nomination_beneficiaries")
  .select("id,organization_name_snapshot")
  .eq("podcast_id", PODCAST_ID)
  .eq("nominee_profile_id", NOMINEE_ID)
  .maybeSingle();
if (benefReadErr) fail("beneficiary read", benefReadErr);

if (existingBenef) {
  console.log("beneficiary already set:", existingBenef.organization_name_snapshot);
} else {
  const { error } = await db.from("nomination_beneficiaries").insert({
    id: seedUuid("benef-dario-allin"),
    podcast_id: PODCAST_ID,
    nominee_profile_id: NOMINEE_ID,
    organization_id: org.id,
    // Snapshotted at SET time: this is the name the consent text states, so a
    // later rename upstream must not rewrite what a fan agreed to.
    organization_name_snapshot: org.name,
    organization_ein_snapshot: org.ein ?? null,
    set_by: null,
    set_by_role: "admin",
  });
  tolerate("beneficiary insert", error);
  console.log("beneficiary set:", org.name);
}

// ── 3. Enable pledging on the show — merge, never clobber ────────────────────
const pageConfig = podcast.page_config ?? {};
if (pageConfig.pledge_enabled !== true || pageConfig.boost_enabled !== true) {
  const { error } = await db
    .from("podcasts")
    .update({ page_config: { ...pageConfig, pledge_enabled: true, boost_enabled: true } })
    .eq("id", PODCAST_ID);
  if (error) fail("page_config update", error);
  console.log("page_config: pledge_enabled + boost_enabled on");
}

// ── Backer pool, deterministically ordered ───────────────────────────────────
// Only the 7 pledges take a real backer_id, because the leaderboard's
// backer_count is COUNT(DISTINCT backer_id) and null backers would read as zero.
// Votes and boosts stand on their own seed personas.
const { data: pool, error: poolErr } = await db
  .from("profiles")
  .select("id,first_name,last_name,email")
  .not("x_handle", "is", null)
  .neq("id", NOMINEE_ID)
  .limit(300);
if (poolErr) fail("profiles read", poolErr);
const backers = [...(pool ?? [])].sort((a, b) => md5(a.id + "-dario").localeCompare(md5(b.id + "-dario")));

const PERSONAS = [
  "Maya Ellison", "Tomas Reyes", "Priya Nandakumar", "Ben Ostrowski", "Hana Sato",
  "Marcus Delaney", "Zoe Karras", "Ravi Shankaran", "Elena Fischer", "Caleb Whitmore",
  "Nadia Haddad", "Julian Voss", "Ingrid Solberg", "Omar Farouk", "Grace Lindqvist",
  "Peter Nakamura", "Sofia Brandt", "Dev Ramachandran", "Clara Bouchard", "Nils Andersen",
  "Amara Okonkwo", "Felix Hartmann", "Lucia Moreau", "Sam Bergstrom", "Tess Okada",
];
const COMMENTS = {
  2: "Chamath will push him on the capex numbers and I want to watch that.",
  5: "Been waiting for someone to ask him the scaling question without flinching.",
  9: "The one guest who'd actually survive all four of them at once.",
  13: "Would genuinely love this conversation.",
  17: "Sacks vs Dario on regulation. Please make this happen.",
  21: "This is the pairing I keep hoping for.",
};

// ── 4. Votes ─────────────────────────────────────────────────────────────────
let votes = 0;
for (let i = 1; i <= 25; i += 1) {
  const key = `dario-allin-s${i}`;
  const persona = PERSONAS[i - 1];
  const [first, ...restName] = persona.split(" ");
  const { error } = await db.from("nomination_signatures").insert({
    id: seedUuid("sig-" + key),
    podcast_id: PODCAST_ID,
    nominee_profile_id: NOMINEE_ID,
    x_handle: nomineeHandle,
    signer_id: null,
    first_name: first,
    last_name: restName.join(" "),
    // Fixed seed emails: the unique is (podcast_id, nominee_profile_id, email),
    // so these are what make a re-run a no-op rather than a 25-row duplicate.
    email: `seed-${key}@testnet.test`,
    display_name: persona,
    is_public: true,
    comment: COMMENTS[i] ?? null,
    source: "app",
    invite_code: `SEEDDA${i}`,
    created_at: daysAgo(10 - (i % 10) + i / 100),
  });
  if (tolerate("signature insert", error)) votes += 1;
}

// ── 5. Boosts ────────────────────────────────────────────────────────────────
const BOOST_CENTS = [1100, 2200, 3300, 5000, 8000]; // $11 – $80
let boosts = 0;
for (let i = 1; i <= BOOST_CENTS.length; i += 1) {
  const key = `dario-allin-b${i}`;
  const persona = PERSONAS[i * 3];
  const at = daysAgo(9 - i * 1.5);
  const { error } = await db.from("nomination_boosts").insert({
    id: seedUuid("boost-" + key),
    podcast_id: PODCAST_ID,
    nominee_profile_id: NOMINEE_ID,
    x_handle: nomineeHandle,
    profile_id: null,
    email: `seed-${key}@testnet.test`,
    amount_cents: BOOST_CENTS[i - 1],
    currency: "usd",
    status: "paid",
    stripe_checkout_session_id: "cs_seed_" + key,
    metadata: { seed: true, booster_name: persona, guest_name: nomineeName, podcast_name: podcast.name, podcast_slug: podcast.slug },
    created_at: at,
    paid_at: at,
  });
  if (tolerate("boost insert", error)) boosts += 1;
}

// ── 6. Pledges — conditional-only, (confirmed, active) ────────────────────────
// $10 + $25 + $50 + $75 + $100 + $150 + $130 = $540 on the board.
const PLEDGE_CENTS = [1000, 2500, 5000, 7500, 10000, 15000, 13000];
let pledges = 0;
let pledgedCents = 0;
for (let i = 1; i <= PLEDGE_CENTS.length; i += 1) {
  const key = `dario-allin-p${i}`;
  const pledgeId = seedUuid("pledge-" + key);
  const amount = PLEDGE_CENTS[i - 1];
  const fee = Math.max(50, Math.floor(amount / 20));
  const backer = backers[i - 1] ?? null;
  const persona = PERSONAS[(i * 4) % PERSONAS.length];
  const backerName = [backer?.first_name, backer?.last_name].filter(Boolean).join(" ").trim() || persona;
  const at = daysAgo(9 - i);
  const isPublic = i !== 4; // one private backer, so the "+1 private" line renders.

  const { error } = await db.from("podcast_pledges").insert({
    id: pledgeId,
    podcast_id: PODCAST_ID,
    nominee_profile_id: NOMINEE_ID,
    x_handle: nomineeHandle,
    backer_id: backer?.id ?? null,
    // Conditional-only: nothing is taken now, the whole amount rides on release.
    total_amount_cents: amount,
    send_now_amount_cents: 0,
    send_later_amount_cents: amount,
    split_now_percent: 0,
    split_later_percent: 100,
    // CHECK: earmark_cents + fee_cents = total_amount_cents.
    fee_cents: fee,
    earmark_cents: amount - fee,
    currency: "usd",
    status: "confirmed",
    conditional_status: "active",
    recipient_organization_id: org.id,
    recipient_organization_name_snapshot: org.name,
    podcast_name_snapshot: podcast.name,
    podcast_slug_snapshot: podcast.slug,
    guest_name_snapshot: nomineeName,
    customer_email: backer?.email ?? `seed-${key}@testnet.test`,
    customer_name: backerName,
    is_public: isPublic,
    expires_at: daysAhead(45 + i * 3),
    consent_text_version: "seed-v1",
    consent_text_hash: "seedhash-" + key,
    consent_text_snapshot:
      `By confirming, you authorize dLogos to charge $${amount / 100} to ${org.name} ` +
      `only if this episode is verified as released before the date shown.`,
    consent_render_snapshot: { seed: true, total_cents: amount, fee_cents: fee, recipient: org.name },
    consent_confirmed_at: at,
    created_at: at,
    updated_at: at,
  });
  if (!tolerate("pledge insert", error)) continue;
  pledges += 1;
  pledgedCents += amount;

  // Append-only ledger: INSERT is allowed, UPDATE/DELETE are not.
  const { error: evErr } = await db.from("podcast_pledge_events").insert([
    { id: seedUuid("ev1-" + key), pledge_id: pledgeId, event_type: "pledge_created", description: "Seeded pledge.", payload: { seed: true } },
    { id: seedUuid("ev2-" + key), pledge_id: pledgeId, event_type: "later_portion_activated", description: "Card saved; window open.", payload: { seed: true } },
  ]);
  tolerate("events insert", evErr);
}

console.log(
  `done: +${votes} votes, +${boosts} boosts, +${pledges} pledges ($${pledgedCents / 100}), beneficiary ${org.name}\n` +
  `page: /podcasts/${podcast.slug}/guests/${nomineeHandle.replace(/^@/, "")}`
);
