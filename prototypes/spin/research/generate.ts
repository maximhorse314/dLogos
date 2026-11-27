// A frozen copy (2026-10-16) of the HTTP-to-production research module the offline pool builder runs; the app's Spin research is services/spin/research (no HTTP, service map X8).
import { normalizeCategorySlugs } from "../../../constants/categories";
import type { SpinCard, SpinShow, SpinSpeaker } from "../../../lib/spin/types";
import { callResearch, extractJson, type ResearchUsage } from "./anthropic";
import { cleanCopy, displayName } from "../../../lib/spin/research/copy";
import { creationEnabled, ensureSpeaker } from "./create";
import { liveFace } from "./faces";
import { cleanLanes, isSpinLane, lanesForCategories, type SpinLane } from "../../../lib/spin/research/lanes";
import { normalizeName, resolvePerson, type FetchJson, type ProdPerson } from "./prod";
import {
  RESEARCH_PROMPT_VERSION,
  ResearchedPersonSchema,
  WrittenCardSchema,
  buildResearchPrompt,
  buildWritePrompt,
  type ResearchedPerson,
} from "./prompt";

export interface PoolSnapshot {
  speakers: SpinSpeaker[];
  shows: SpinShow[];
  cards: SpinCard[];
}

/**
 * Output ceilings per reply. A research reply runs about 1,400 tokens a person (sources included), so a
 * 12-person batch needs ~17k: at 12k the JSON was cut off mid-array and the whole batch was lost.
 */
const RESEARCH_MAX_TOKENS = 28000;
const WRITE_MAX_TOKENS = 16000;

export interface Dropped {
  name: string;
  showKey: string;
  reason: string;
}

export interface BatchResult {
  speakers: SpinSpeaker[];
  cards: SpinCard[];
  dropped: Dropped[];
  usage: ResearchUsage;
}

export interface BatchDeps {
  apiKey: string;
  fetchJson: FetchJson;
  fetchImpl?: typeof fetch;
  today: string;
}

/** A researched person who resolved to a real dLogos profile. */
export interface Found {
  ref: string;
  research: ResearchedPerson;
  person: ProdPerson;
}

/** A real nomination to write up: the person, the nomination's guest slug, the show and its live count. */
export interface RealNomination {
  person: ProdPerson;
  nomineeSlug: string;
  showKey: string;
  votes: number;
}


function normalizeUrl(url: string): string {
  return url.trim().replace(/[?#].*$/, "").replace(/\/+$/, "").toLowerCase();
}

function zero(): ResearchUsage {
  return { inputTokens: 0, outputTokens: 0, searches: 0 };
}

function add(a: ResearchUsage, b: ResearchUsage): ResearchUsage {
  return { inputTokens: a.inputTokens + b.inputTokens, outputTokens: a.outputTokens + b.outputTokens, searches: a.searches + b.searches };
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    })
  );
  return out;
}

/** Validated researched people from a stage-1 reply. */
export function parseResearch(json: unknown): { people: ResearchedPerson[]; invalid: number } {
  const raw = (json as { people?: unknown[] } | null)?.people;
  const people: ResearchedPerson[] = [];
  let invalid = 0;
  for (const r of Array.isArray(raw) ? raw : []) {
    const p = ResearchedPersonSchema.safeParse(r);
    if (p.success) people.push(p.data);
    else invalid++;
  }
  return { people, invalid };
}

/**
 * Turn the writer's cards into pool entries. Pure, so every rule is tested
 * without a model:
 *   - a card must name a researched person (by ref) and a show on the verified list;
 *   - a fixed pairing (a real nomination) keeps its show, and only it may be a jackpot;
 *   - every source must be one the research found for THAT person, else it is removed,
 *     and a card left with no source is dropped: nothing on a card is unsourced;
 *   - a pairing already in the pool, or twice in the batch, is dropped;
 *   - copy is cleaned to the house register.
 */
export function assembleCards(
  pool: PoolSnapshot,
  found: Found[],
  rawCards: unknown[],
  createdAt: string,
  fixed?: Map<string, RealNomination>
): { speakers: SpinSpeaker[]; cards: SpinCard[]; dropped: Dropped[] } {
  const showBy = new Map(pool.shows.map((s) => [s.key, s]));
  const byRef = new Map(found.map((f) => [f.ref, f]));
  const speakerBySlug = new Map(pool.speakers.filter((s) => s.dlogosSlug).map((s) => [s.dlogosSlug as string, s]));
  const taken = new Set(pool.cards.map((c) => `${c.speakerKey}|${c.showKey}`));
  const newSpeakers = new Map<string, SpinSpeaker>();
  const cards: SpinCard[] = [];
  const dropped: Dropped[] = [];

  for (const raw of rawCards) {
    const parsed = WrittenCardSchema.safeParse(raw);
    const refName = byRef.get((raw as { ref?: string })?.ref ?? "")?.person.name ?? "?";
    const rawShow = (raw as { showKey?: string })?.showKey ?? "?";
    if (!parsed.success) {
      dropped.push({ name: refName, showKey: rawShow, reason: `invalid card: ${parsed.error.issues[0]?.path.join(".")} ${parsed.error.issues[0]?.message}` });
      continue;
    }
    const w = parsed.data;
    const f = byRef.get(w.ref);
    if (!f) {
      dropped.push({ name: w.ref, showKey: w.showKey, reason: "names nobody the research found" });
      continue;
    }
    const nomination = fixed?.get(w.ref);
    const showKey = nomination ? nomination.showKey : w.showKey;
    const show = showBy.get(showKey);
    if (!show) {
      dropped.push({ name: f.person.name, showKey, reason: "show not in the verified list" });
      continue;
    }
    const known = new Map(f.research.sources.map((s) => [normalizeUrl(s.url), s]));
    const sources = w.sources.map((s) => known.get(normalizeUrl(s.url))).filter((s): s is NonNullable<typeof s> => Boolean(s));
    if (sources.length === 0) {
      dropped.push({ name: f.person.name, showKey, reason: "cites no page the research found" });
      continue;
    }

    const categories = normalizeCategorySlugs(f.research.categories);
    const lanes = cleanLanes([...f.research.lanes, ...lanesForCategories(categories)]).slice(0, 2);
    const existing = speakerBySlug.get(f.person.slug) ?? newSpeakers.get(f.person.slug);
    const speaker: SpinSpeaker = existing ?? {
      key: f.person.slug,
      name: displayName(f.person.name),
      tagline: cleanCopy(f.research.tagline, { exclaim: false }),
      imageUrl: f.person.imageUrl,
      dlogosSlug: f.person.slug,
      xHandle: f.person.xHandle,
      lanes,
      categories,
      followers: f.person.followers,
    };
    if (!existing) newSpeakers.set(f.person.slug, speaker);

    const id = `${speaker.key}|${showKey}`;
    if (taken.has(id)) {
      dropped.push({ name: f.person.name, showKey, reason: "pairing already in the pool" });
      continue;
    }
    taken.add(id);

    const lane: SpinLane = lanes.find((l) => show.lanes?.includes(l)) ?? lanes[0] ?? show.lanes?.[0] ?? "culture";
    cards.push({
      speakerKey: speaker.key,
      showKey,
      // A jackpot means fans already asked. Only a real nomination can say that.
      verdict: nomination ? "jackpot" : w.verdict === "jackpot" ? "great_pick" : w.verdict,
      headline: cleanCopy(w.headline, { exclaim: false }),
      line: cleanCopy(w.line, { exclaim: false }),
      sources: sources.map((s) => ({ publisher: s.publisher, title: s.title, url: s.url, ...(s.date ? { date: s.date } : {}) })),
      existing: nomination && show.dlogosSlug ? { votes: nomination.votes, href: `/podcasts/${show.dlogosSlug}/guests/${nomination.nomineeSlug}` } : null,
      lane: isSpinLane(lane) ? lane : "culture",
      whyNow: cleanCopy(w.whyNow, { exclaim: false }),
      share: { hype: cleanCopy(w.share.hype, { exclaim: false }), ask: cleanCopy(w.share.ask, { exclaim: false }), direct: cleanCopy(w.share.direct, { exclaim: false }) },
      origin: nomination ? "real" : "researched",
      promptVersion: RESEARCH_PROMPT_VERSION,
      createdAt,
    });
  }
  return { speakers: Array.from(newSpeakers.values()), cards, dropped };
}

/**
 * Each researched person's dLogos page. Someone who has none is minted through the product API when
 * creation is switched on (create.ts), and dropped with the reason otherwise: the pool only ever
 * holds people with a real page.
 */
async function withPages(deps: BatchDeps, people: ResearchedPerson[], dropped: Dropped[]): Promise<Array<ProdPerson | null>> {
  const found = await mapLimit(people, 4, (p) => resolvePerson(deps.fetchJson, p.name, p.xHandle ?? null));
  const canCreate = creationEnabled();
  const withPage = async ({ p, i }: { p: ResearchedPerson; i: number }): Promise<ProdPerson | null> => {
    if (found[i]) return found[i];
    if (!canCreate) {
      dropped.push({ name: p.name, showKey: "-", reason: "no matching dLogos profile" });
      return null;
    }
    const made = await ensureSpeaker(deps, p.name);
    // Only an outcome carrying a profile is a page; the rest say why, so a run can be read afterwards.
    if ("person" in made) return made.person;
    const why = made.status === "needs_review" ? `needs review: same name as ${made.matches.join(", ")}` : `no dLogos page: ${made.reason}`;
    dropped.push({ name: p.name, showKey: "-", reason: why });
    return null;
  };
  return mapLimit(
    people.map((p, i) => ({ p, i })),
    2,
    withPage
  );
}

/** Swap a dead profile photo for one that loads before the person joins the pool (see faces.ts). */
async function withLiveFaces(found: Found[], deps: BatchDeps): Promise<void> {
  await mapLimit(found, 3, async (f) => {
    f.person = { ...f.person, imageUrl: await liveFace(f.person.imageUrl, f.person.name, deps.fetchImpl) };
  });
}

function showsForPrompt(pool: PoolSnapshot) {
  return pool.shows.map((s) => ({ key: s.key, name: s.name, host: s.host, lanes: s.lanes ?? [] }));
}

function avoidPairs(pool: PoolSnapshot): string[] {
  const nameByKey = new Map(pool.speakers.map((s) => [s.key, s.name]));
  return pool.cards.map((c) => `${nameByKey.get(c.speakerKey) ?? c.speakerKey}|${c.showKey}`);
}

async function write(deps: BatchDeps, pool: PoolSnapshot, found: Found[], fixed?: Map<string, RealNomination>) {
  const { system, user } = buildWritePrompt({
    people: found.map((f) => ({ ref: f.ref, name: f.person.name, tagline: f.research.tagline, happened: f.research.happened, recent: f.research.recent, sources: f.research.sources })),
    shows: showsForPrompt(pool),
    avoidPairs: avoidPairs(pool),
    fixed: fixed ? Array.from(fixed.entries()).map(([ref, n]) => ({ ref, showKey: n.showKey, votes: n.votes })) : undefined,
  });
  const res = await callResearch({ apiKey: deps.apiKey, system, user, maxSearches: 0, maxTokens: WRITE_MAX_TOKENS, fetchImpl: deps.fetchImpl });
  const json = extractJson(res.text) as { pairings?: unknown[] } | null;
  return { rawCards: Array.isArray(json?.pairings) ? json!.pairings : [], usage: res.usage, stopReason: res.stopReason };
}

/**
 * One lane, start to finish: research who in the lane is in the news, keep
 * only those with a real dLogos profile who are not already in the pool,
 * then write a card for each. One call of this is one admin batch.
 */
export async function runLaneBatch(deps: BatchDeps, pool: PoolSnapshot, lane: SpinLane, count: number): Promise<BatchResult> {
  const dropped: Dropped[] = [];
  const inPool = new Set(pool.speakers.map((s) => s.dlogosSlug).filter(Boolean) as string[]);
  const usedNames = pool.speakers.filter((s) => pool.cards.some((c) => c.speakerKey === s.key)).map((s) => s.name);

  const r = buildResearchPrompt({ today: deps.today, lane, count, avoidPeople: usedNames });
  const research = await callResearch({ apiKey: deps.apiKey, system: r.system, user: r.user, maxSearches: 6, maxTokens: RESEARCH_MAX_TOKENS, fetchImpl: deps.fetchImpl });
  const { people, invalid } = parseResearch(extractJson(research.text));
  if (invalid > 0) dropped.push({ name: `(${invalid} people)`, showKey: "-", reason: "research entry failed validation" });
  if (people.length === 0) dropped.push({ name: "(research)", showKey: "-", reason: `no parsable people (stop: ${research.stopReason})` });

  const resolved = await withPages(deps, people, dropped);
  const found: Found[] = [];
  const seen = new Set<string>();
  people.forEach((p, i) => {
    const person = resolved[i];
    if (!person) return;
    if (inPool.has(person.slug) || seen.has(person.slug)) return void dropped.push({ name: p.name, showKey: "-", reason: "already in the pool" });
    seen.add(person.slug);
    found.push({ ref: `p${found.length + 1}`, research: p, person });
  });
  if (found.length === 0) return { speakers: [], cards: [], dropped, usage: research.usage };
  await withLiveFaces(found, deps);

  const w = await write(deps, pool, found);
  if (w.rawCards.length === 0) dropped.push({ name: "(write)", showKey: "-", reason: `no parsable cards (stop: ${w.stopReason})` });
  const assembled = assembleCards(pool, found, w.rawCards, new Date().toISOString());
  return { ...assembled, dropped: [...dropped, ...assembled.dropped], usage: add(research.usage, w.usage) };
}

/** Real nominations: research each nominee, then write their card on the show fans already asked for. */
export async function runRealBatch(deps: BatchDeps, pool: PoolSnapshot, nominations: RealNomination[]): Promise<BatchResult> {
  const dropped: Dropped[] = [];
  const r = buildResearchPrompt({ today: deps.today, names: nominations.map((n) => n.person.name), count: nominations.length, avoidPeople: [] });
  const research = await callResearch({ apiKey: deps.apiKey, system: r.system, user: r.user, maxSearches: 8, maxTokens: RESEARCH_MAX_TOKENS, fetchImpl: deps.fetchImpl });
  const { people } = parseResearch(extractJson(research.text));
  if (people.length === 0) dropped.push({ name: "(research)", showKey: "-", reason: `no parsable people (stop: ${research.stopReason})` });
  const byName = new Map(people.map((p) => [normalizeName(p.name), p]));

  const found: Found[] = [];
  const fixed = new Map<string, RealNomination>();
  nominations.forEach((n) => {
    const p = byName.get(normalizeName(n.person.name));
    if (!p) return void dropped.push({ name: n.person.name, showKey: n.showKey, reason: "research returned nothing for them" });
    const ref = `p${found.length + 1}`;
    found.push({ ref, research: p, person: n.person });
    fixed.set(ref, n);
  });
  if (found.length === 0) return { speakers: [], cards: [], dropped, usage: research.usage ?? zero() };
  await withLiveFaces(found, deps);

  const w = await write(deps, pool, found, fixed);
  if (w.rawCards.length === 0) dropped.push({ name: "(write)", showKey: "-", reason: `no parsable cards (stop: ${w.stopReason})` });
  const assembled = assembleCards(pool, found, w.rawCards, new Date().toISOString(), fixed);
  return { ...assembled, dropped: [...dropped, ...assembled.dropped], usage: add(research.usage, w.usage) };
}
