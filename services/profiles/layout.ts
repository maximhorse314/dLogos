import { eq, sql, type SQL } from "drizzle-orm";
import { profiles } from "@/db/schema";
import { NODE_TYPE_KOL, NODE_TYPE_THRESHOLD } from "@/constants";
import { hasPublicAppearance } from "@/services/podcastIndex/appearances";
import { SPEAKER_SECTION_MANIFEST, SPEAKER_SECTION_REGISTRY, type SpeakerSectionCanonicalId } from "@/lib/profile/sections";

/**
 * THE PROFILE'S VIEW AND LAYOUT, READ INSIDE A STATEMENT keyed by the slug: which view the saved page
 * renders and whether a speaker section shows, by the same rules as the page model
 * (`resolveProfileViewKind` with the gate's node type, `resolveSpeakerSections`). A page bundle reads
 * a part only where these say it renders, so the other view's lists and a hidden section are not read
 * (docs/playbooks/services.md §4, rule 3) though the view and layout are not known before the
 * statement. The rules are written twice, here and in TypeScript: `profileLayout.pglite.ts` checks
 * they agree for every stored shape.
 */

/** A view the request names (a `?v=`), or null: the default the profile's own row decides. */
export type ProfileViewScope = "speaker" | "fan" | null;

const row = (slug: string, columns: SQL) => sql`(select ${columns} from ${profiles} where ${eq(profiles.slug, slug)})`;

/** The default view is the speaker's: the admin's `page_config.view_override`, else the node type
 *  (stored, else by followers, as the gate decides it) or a public appearance on a show. False for a
 *  slug nobody has. */
export function speakerViewByDefault(slug: string): SQL<boolean> {
  return sql<boolean>`coalesce(${row(
    slug,
    sql`case ${profiles.pageConfig} ->> 'view_override' when 'speaker' then true when 'fan' then false
      else coalesce(${profiles.nodeType}, case when coalesce(${profiles.xFollowerCount}, 0) >= ${NODE_TYPE_THRESHOLD} then ${NODE_TYPE_KOL} else 'fan' end) = ${NODE_TYPE_KOL}
        or ${hasPublicAppearance(sql`${profiles.id}`)} end`,
  )}, false)`;
}

/** The request renders `view`: the one it names, else the default. */
export function rendersView(slug: string, scope: ProfileViewScope, view: "speaker" | "fan"): SQL<boolean> {
  if (scope) return sql<boolean>`${scope === view}`;
  return view === "speaker" ? speakerViewByDefault(slug) : sql<boolean>`not ${speakerViewByDefault(slug)}`;
}

/** The speaker section shows in the profile's layout (the page model's `visible(id)`): the last stored
 *  entry for its `configKey` decides (`visible` anything but JSON `false` shows it), else the manifest's
 *  default; an unrendered section never shows. */
export function speakerSectionShown(slug: string, id: SpeakerSectionCanonicalId): SQL<boolean> {
  const entry = Object.values(SPEAKER_SECTION_REGISTRY).find((e) => e.id === id);
  const manifest = entry && SPEAKER_SECTION_MANIFEST.find((m) => m.id === entry.configKey);
  if (!entry || !manifest || !entry.rendered) return sql<boolean>`false`;
  const config = row(slug, sql`${profiles.pageConfig}`);
  return sql<boolean>`coalesce((
    select (s.v -> 'visible') is distinct from 'false'::jsonb
    from jsonb_array_elements(case when jsonb_typeof(${config} -> 'sections') = 'array' then ${config} -> 'sections' else '[]'::jsonb end) with ordinality as s(v, i)
    where s.v ->> 'id' = ${entry.configKey} and jsonb_typeof(s.v -> 'id') = 'string'
    order by s.i desc limit 1), ${manifest.defaultVisible})`;
}

/** The profile's id where `when` holds, else NULL: every part keyed by it finds nothing. */
export function profileRefWhen(slug: string, when: SQL<boolean>): SQL {
  return sql`(select ${profiles.id} from ${profiles} where ${eq(profiles.slug, slug)} and ${when})`;
}
