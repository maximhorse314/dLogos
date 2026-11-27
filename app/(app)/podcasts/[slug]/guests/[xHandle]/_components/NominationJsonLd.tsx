import { JsonLd } from "@/app/_shared/primitives/JsonLd";
import { nominationJsonLd } from "../_lib/metadata";
import type { NominationEntityModel } from "../_lib/pageModel";

/**
 * The Pages route's structured data (`components/GuestSEOHead.tsx`: WebPage + breadcrumb,
 * Person, VoteAction, PodcastSeries, topics `ItemList`), from `core` and the page's own cached
 * `sections` read, so it is in the saved page. The default image (no `?t=`: that stays in the
 * head, which is per request), so without a `?t=` it is the head's own og read (`loadOgImage`,
 * `cache()`d per request).
 *
 * It awaits nothing but those two reads, side by side: the og chain starts from `core`, beside
 * `sections`. A failed `sections` read drops the topic list and the supporter total (as the head).
 */
export async function NominationJsonLd({ model }: { model: Pick<NominationEntityModel, "core" | "data"> }) {
  return <JsonLd graph={await nominationJsonLd({ core: model.core, sections: model.data.sections().catch(() => null), t: undefined, ogPage: model.data.ogPage() })} />;
}
