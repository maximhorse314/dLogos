// DEPRECATED (architecture v2, 2026-10-15): replaced by the registry's `nomination.catalyst-card` (drawn by the share-image draw route). Do not use from app/. See docs/features/api/route-ledger.md.
// Retired from app/(standalone)/c/[identifier]/card; its model moved to lib/catalysts/cardData.ts.
import { ImageResponse } from "next/og";
import { type NextRequest } from "next/server";
import { SITE_URL } from "@/lib/seo";
import {
  CATALYST_INVITE_PARAM,
  CATALYST_NOMINATION_PARAM,
  catalystPath,
  parseCatalystNominationParam,
} from "@/lib/catalysts/paths";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { loadCatalystPage } from "@/services/catalysts";
import { catalystCardModel } from "../../_lib/cardModel";
import { CARD_H, CARD_W, CatalystCardImage, cardImageSrc, loadCardFonts, loadCardLogo } from "../../_lib/cardImage";

/**
 * GET /c/<id>/card: the catalyst's card as a PNG. It is the page's share image (what X
 * unfurls) and the file "Save your card" downloads. Drawn live from the same reads the
 * page makes, so the count on it is the count on the page; the CDN keeps it ten minutes.
 *
 * `?claim` draws what the invite link shows (an invite with no post on it), exactly as
 * the page does; without it, a person with nothing public answers 404 here too. `nom`
 * leads with the nomination the link names, as the page does, so the card a link
 * unfurls is the card that link opens.
 */

type Params = Promise<{ identifier: string }>;

const CACHE = "public, max-age=0, s-maxage=600, stale-while-revalidate=86400";

export async function GET(req: NextRequest, { params }: { params: Params }) {
  const { identifier } = await params;
  const invite = req.nextUrl.searchParams.has(CATALYST_INVITE_PARAM);
  const focus = parseCatalystNominationParam(req.nextUrl.searchParams.get(CATALYST_NOMINATION_PARAM));
  const data = await loadCatalystPage(createBackendServiceRoleClient(), identifier, { invite, focus });
  if (!data) return new Response("Not found", { status: 404, headers: { "Cache-Control": "public, s-maxage=60" } });

  const lead = data.nominations[0];
  const path = catalystPath({ x_handle: data.person.handle, slug: data.person.slug })!;
  // The address printed on the card is the one it was asked for on (dlogos.xyz in production).
  const model = catalystCardModel(data, `${req.nextUrl.host || new URL(SITE_URL).host}${path}`);
  const [fonts, person, nominee, show, logo] = await Promise.all([
    loadCardFonts(),
    cardImageSrc(data.person.imageUrl),
    cardImageSrc(lead.nominee.imageUrl),
    cardImageSrc(lead.podcast.imageUrl),
    loadCardLogo(),
  ]);

  return new ImageResponse(<CatalystCardImage model={model} images={{ person, nominee, show, logo }} />, {
    width: CARD_W,
    height: CARD_H,
    fonts,
    headers: { "Cache-Control": CACHE },
  });
}
