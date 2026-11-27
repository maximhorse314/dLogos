import { Suspense } from "react";
import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import { SITE_URL } from "@/lib/seo";
import { pageMetadata } from "@/app/_shared/lib/metadata";
import { PlayPageEffects } from "@/app/_shared/sections/play/islands/PlayPageEffects";
import { ViewerHoles, ViewerSlot } from "@/app/_shared/lib/viewer/slots";
import { catalystCardRequest, catalystPath } from "@/lib/catalysts/paths";
import { shareImageToken } from "@/lib/share-templates/registry";
import { loadOgImage } from "@/app/_shared/share/ogImage";
import { getAvatarImageUrl, getHighResTwitterAvatar } from "@/utils/utils";
import { firstNameOf } from "@/lib/catalysts/copy";
import { catalystHeadOf, catalystRequestOf, nominationRefOf } from "../_lib/render";
import { CatalystHeroSkeleton, CatalystSkeleton } from "../_components/CatalystSkeleton";
import { Stage } from "../_components/CatalystView";
import { CatalystHeroRegion } from "../_components/regions";
import { catalystViewerHoles } from "../_lib/viewerHoles";

/**
 * The catalyst page, `/c/<handle>` (or `/c/<profile slug>` for someone with no X handle): their
 * catalyst card, with their own post and the nomination they started or champion
 * (docs/routes/catalyst-claim.md). Standalone and dark like /spin, phone first. The card is also
 * the page's share image (the registry's `nomination.catalyst-card`).
 *
 * Read per request (the counts are live, and the words follow the link: `?claim`, `nom=`), in one
 * wave of two statements keyed by the identifier: the static stage, then the hero region on the head
 * read, the "Also from" list nested in it on its own read (`_components/regions.tsx`). The viewer's own
 * version (the catalyst on their page, an admin with the outreach bar, the champion preview or a card to
 * make) is the page's one viewer hole (`_lib/viewerHoles.tsx`), read on the server in the same response;
 * signed out it keeps the visitor's regions. Kept out of search until the person claims it: before that
 * it credits a public post to someone who has not said yes to us.
 */

type Params = Promise<{ identifier: string }>;
type Search = Promise<Record<string, string | string[] | undefined>>;

export const viewport: Viewport = { themeColor: "#0b0816" };

function truncate(text: string, max: number): string {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

/**
 * The head read alone (it carries the 404, the words and the og chain's facts) plus the og chain's
 * storage checks. `searchParams` is read because the link picks the page's lead nomination and which
 * invites show (caching playbook §3's exception for a detail page's metadata; the page is not saved).
 */
export async function generateMetadata({ params, searchParams }: { params: Params; searchParams: Search }): Promise<Metadata> {
  const [{ identifier }, query] = await Promise.all([params, searchParams]);
  const req = catalystRequestOf(identifier, query);
  const head = await catalystHeadOf(req);
  // Nothing at this address: a 404 (an admin's card-making link names a nomination and keeps the page).
  if (!head && !(req.invite && req.focusKey)) notFound();
  if (!head) return { title: "Catalyst | dLogos", robots: { index: false, follow: false } };
  const { lead, person } = head;
  const who = person.handle ?? person.name;
  const pairing = `${lead.nominee.name} on ${lead.podcast.name}`;
  // Only what is true of them: they asked (their post), or they champion it (claimed or ops-marked).
  const title = lead.post ? `${who} asked for ${pairing} | dLogos` : lead.champion ? `${who} is championing ${pairing} | dLogos` : `${pairing} | dLogos`;
  const description = lead.post
    ? `"${truncate(lead.post.text, 150)}" Vote for it with ${firstNameOf(person.name, who)} on dLogos.`
    : lead.champion
      ? `Vote for ${pairing}. ${who} is championing it on dLogos.`
      : `Vote for ${pairing} on dLogos.`;
  const identity = { x_handle: person.handle, slug: person.slug };
  // Their card from the share-image registry (drawn and stored on the server, refreshed with the
  // count), through the nomination's og chain: the card, else the nomination's own, else their photo.
  // The chain's page facts came with the head (`head.og`), so it reads nothing more from the database.
  const card = catalystCardRequest(person.slug, nominationRefOf(lead));
  const photo = getAvatarImageUrl(person.imageUrl);
  const fallbacks = [photo ? getHighResTwitterAvatar(photo) : null, `${SITE_URL}/logo_meta.jpg`];
  const og = card ? await loadOgImage(card.ref, { t: shareImageToken(card), fallbacks }, Promise.resolve(head.og)) : null;
  return pageMetadata({
    title,
    description,
    url: `${SITE_URL}${catalystPath(identity)!}`,
    // Their card: what X and the rest unfurl when the link is shared.
    image: og?.url ?? fallbacks.find(Boolean) ?? `${SITE_URL}/logo_meta.jpg`,
    robots: head.claimed ? "index,follow" : "noindex,follow",
  });
}

export default function CatalystPage({ params, searchParams }: { params: Params; searchParams: Search }) {
  return (
    <>
      <ViewerHoles render={catalystViewerHoles(params, searchParams)}>
        {/* The same stage and hero skeleton for everyone until the hole answers: nothing moves either way. */}
        <ViewerSlot id="page" pending={<CatalystSkeleton />}>
          <Stage>
            <Suspense fallback={<CatalystHeroSkeleton />}>
              <CatalystHeroRegion params={params} searchParams={searchParams} />
            </Suspense>
          </Stage>
        </ViewerSlot>
      </ViewerHoles>
      <PlayPageEffects />
    </>
  );
}
