import { isPledgingUiHost } from "@/lib/pledging/hostname";
import { DEPLOYMENT_HOSTNAME } from "@/lib/pledging/deployment";
import { nominateFlowHref } from "@/app/(standalone)/nominate/_lib/state";

/**
 * EVERY PAGE-LEVEL DECISION FOR A BROWSE INDEX, MADE ONCE (/podcasts, /speakers, /explore), from
 * nothing but the page's path: these pages are built at deploy, so the model reads no request
 * (no viewer, no host, no query string). The grid's URL state is applied in the browser
 * (`SwapRegion`, `GridControls`); the pledging gate comes from the deployment's own host.
 */
export interface BrowsePageModel {
  /** This route's own path: the flow's `back=`. */
  pagePath: string;
  pledgingUi: boolean;
  /** The nominate flow, seeded with a show (a podcast card's "Nominate a guest"). */
  nominateShowHref: (podcastSlug: string) => string;
  /** The nominate flow, seeded with a speaker by profile slug (a speaker card's "Nominate them"). */
  nominateSpeakerHref: (speakerSlug: string | null) => string;
  /** The nominate flow, unseeded (the closer's "Start a nomination"). */
  startHref: string;
}

export function buildBrowsePageModel(path: string): BrowsePageModel {
  return {
    pagePath: path,
    pledgingUi: isPledgingUiHost(DEPLOYMENT_HOSTNAME),
    nominateShowHref: (podcastSlug) => nominateFlowHref({ podcast: podcastSlug, returnTo: path }),
    nominateSpeakerHref: (speakerSlug) => nominateFlowHref({ guest: speakerSlug, returnTo: path }),
    startHref: nominateFlowHref({ returnTo: path }),
  };
}
