import { storeXPhoto } from "@/services/profilePhotoService";
import { getProfile } from "@/services/xProfiles";
import { isDemoMode } from "@/mocks/demo/flags";
import type { InviteDeps } from "./invite";

const X_POST_FETCH: RequestInit = { cache: "no-store" };

/**
 * What an invite reaches outside our database: X's post data, the X profile lookup
 * (`services/xProfiles`, the one door to it) and the photo store. Demo mode reaches no real host
 * (docs/features/demo-mode): a post cannot be read there, so an invite by post answers that X is
 * unavailable, and an invite by handle makes the profile from the handle alone, with no lookup and
 * no photo.
 */
export function catalystInviteDeps(): InviteDeps {
  if (isDemoMode()) {
    return {
      getTweet: async () => {
        throw new Error("demo mode reads no posts from X");
      },
      storePhoto: async () => null,
    };
  }
  return {
    // Loaded on first use: the X post reader is the only thing here that needs react-tweet, so
    // importing the catalysts service (ops-runner does) does not load it.
    getTweet: async (id: string) => (await import("react-tweet/api")).getTweet(id, X_POST_FETCH),
    getXProfile: getProfile,
    storePhoto: (url: string | null) => storeXPhoto(url),
  };
}
