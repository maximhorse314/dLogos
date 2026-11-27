import { speakerHubEntity } from "@/lib/adminHub/pageEntity";
import type { ProfilePageModel } from "./pageModel";

/** The Admin Hub's entity for this profile — `KOLProfileView`'s / `FanProfileView`'s, under the page's display name. */
export function profileHubEntity(model: ProfilePageModel) {
  const { profile } = model;
  return speakerHubEntity({
    id: profile.id,
    slug: profile.slug,
    name: model.displayName,
    xHandle: profile.x_handle,
    imageUrl: profile.image_url,
  });
}
