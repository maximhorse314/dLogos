// schemas/podcastIndexReview.ts
// The /admin "Podcast index" review: the panes' decisions (the UI's unions) and the input each
// Server Action parses (app/_shared/admin/podcastIndexActions.ts). App-only.
import { z } from "zod";

/** A decision about a speaker row's group, as the Speakers pane makes it. `profile` is a profile's slug, link or id. */
export const SpeakerActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("link"), profile: z.string().trim().min(1).max(300) }),
  z.object({ action: z.literal("identify") }),
  z.object({ action: z.literal("not_a_person") }),
  z.object({ action: z.literal("ignore") }),
]);
export type SpeakerAction = z.infer<typeof SpeakerActionSchema>;

/** A decision in the Identities pane: one of the profiles that share the name, or a separate new one. */
export const IdentityActionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("link"), profile_id: z.string().uuid() }),
  z.object({ action: z.literal("create") }),
]);
export type IdentityAction = z.infer<typeof IdentityActionSchema>;

const RowId = z.string().uuid();

/** Link a row's group to a profile, from either pane. */
export const LinkSpeakerGroupInput = z.object({
  rowId: RowId,
  profile: z.string().trim().min(1).max(300),
  surface: z.enum(["speakers", "identities"]),
});
export type LinkSpeakerGroupInput = z.infer<typeof LinkSpeakerGroupInput>;

/** A decision that names only the row (send to identification, create from its identity). */
export const SpeakerRowInput = z.object({ rowId: RowId });

/** Settle a row's group without a profile. */
export const MarkSpeakerGroupInput = z.object({ rowId: RowId, mark: z.enum(["not_a_person", "ignore"]) });

export const AcceptHostSchema = z.object({ podcast_id: z.string().uuid(), profile_id: z.string().uuid() });
export type AcceptHost = z.infer<typeof AcceptHostSchema>;
