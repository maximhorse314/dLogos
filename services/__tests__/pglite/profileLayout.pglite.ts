// The profile's view and layout read inside a statement (`services/profiles/layout.ts`: the default
// view, whether a speaker section shows) answer exactly as the page model decides in TypeScript
// (`defaultViewOf` over the gate, `resolveSpeakerSections`), for every stored shape the page renders:
// no config, an override either way or malformed, a stored node type either way, none (decided by
// followers), sections shown, hidden, missing, an id stored twice (the last wins), malformed entries.
// The content and play statements read a part only where this says it renders. `npm run test:pglite`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { eq, sql } from "drizzle-orm";
import { getDemoDb } from "@/db/demo";
import { profiles } from "@/db/schema";
import { NODE_TYPE_KOL, NODE_TYPE_THRESHOLD } from "@/constants";
import { getProfileGate } from "@/services/profiles";
import { speakerSectionShown, speakerViewByDefault } from "@/services/profiles/layout";
import { resolveProfileViewKind } from "@/lib/profile/viewOverride";
import { resolveSpeakerSections, SPEAKER_SECTION_REGISTRY, type SpeakerSectionCanonicalId } from "@/lib/profile/sections";

const IDS = Array.from(new Set(Object.values(SPEAKER_SECTION_REGISTRY).map((e) => e.id))) as SpeakerSectionCanonicalId[];
const every = (visible: boolean) => Object.values(SPEAKER_SECTION_REGISTRY).map((e) => ({ id: e.configKey, visible }));

const CONFIGS: Array<[string, unknown]> = [
  ["no config", null],
  ["empty", {}],
  ["all hidden", { sections: every(false) }],
  ["all shown", { sections: every(true) }],
  ["visible missing (shown), a string false (shown)", { sections: [{ id: "media" }, { id: "fans", visible: "false" }, { id: "topics", visible: false }] }],
  ["an id twice: the last wins", { sections: [{ id: "fans", visible: false }, { id: "fans", visible: true }, { id: "spin", visible: true }, { id: "spin", visible: false }] }],
  ["malformed entries", { sections: [{ id: 7, visible: false }, { visible: false }, { id: "swipe", visible: false }, { id: "nope", visible: false }] }],
  ["sections not a list", { sections: { media: false } }],
  ["override: speaker", { view_override: "speaker", sections: [{ id: "media", visible: false }] }],
  ["override: fan", { view_override: "fan" }],
  ["override: malformed", { view_override: true }],
];

const NODES: Array<[string, { nodeType: string | null; xFollowerCount: number | null }]> = [
  ["a stored kol", { nodeType: "kol", xFollowerCount: 0 }],
  ["a stored fan with many followers", { nodeType: "fan", xFollowerCount: NODE_TYPE_THRESHOLD * 10 }],
  ["no node type, many followers", { nodeType: null, xFollowerCount: NODE_TYPE_THRESHOLD }],
  ["no node type, few followers", { nodeType: null, xFollowerCount: 3 }],
  ["no node type, no followers", { nodeType: null, xFollowerCount: null }],
];

test("the default view and a speaker section showing: the statement's answer is the page model's, for every stored shape", async () => {
  const db = await getDemoDb();
  const [person] = await db.select({ id: profiles.id, slug: profiles.slug }).from(profiles).where(sql`${profiles.slug} is not null`).limit(1);
  const slug = person.slug!;
  for (const [nodeLabel, node] of NODES) {
    for (const [label, config] of CONFIGS) {
      await db.update(profiles).set({ pageConfig: config as never, nodeType: node.nodeType, xFollowerCount: node.xFollowerCount }).where(eq(profiles.id, person.id));
      const gate = (await getProfileGate(db, { slug }))!;
      const layout = new Set(resolveSpeakerSections(gate.page_config?.sections).map((s) => s.entry.id));
      const [row] = ((await db.execute(
        sql`select ${speakerViewByDefault(slug)} as "speaker", ${sql.join(
          IDS.map((id) => sql`${speakerSectionShown(slug, id)} as ${sql.raw(`"${id}"`)}`),
          sql`, `,
        )}`,
      )) as unknown as { rows: Record<string, unknown>[] }).rows;
      const name = `${nodeLabel}, ${label}`;
      assert.equal(row.speaker, resolveProfileViewKind(gate, null) === NODE_TYPE_KOL, `${name}: the default view`);
      for (const id of IDS) assert.equal(row[id], layout.has(id), `${name}: ${id}`);
    }
  }
  const [nobody] = ((await db.execute(sql`select ${speakerViewByDefault("nobody-has-this-slug")} as "speaker"`)) as unknown as { rows: Record<string, unknown>[] }).rows;
  assert.equal(nobody.speaker, false, "a slug nobody has");
});
