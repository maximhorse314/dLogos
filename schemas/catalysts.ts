import { z } from "zod";

/** Request bodies for the catalyst claim routes (docs/architecture/catalyst-claim.md). */

export const CatalystInviteBodySchema = z
  .object({
    podcast_id: z.string().uuid(),
    nominee_profile_id: z.string().uuid(),
    post_url: z.string().trim().max(500).optional(),
    handle: z
      .string()
      .trim()
      .regex(/^@?[A-Za-z0-9_]{1,15}$/, "Not an X handle")
      .optional(),
  })
  .refine((b) => !!b.post_url || !!b.handle, { message: "post_url or handle is required" });

export const CatalystListQuerySchema = z.object({
  podcast_id: z.string().uuid(),
  nominee_profile_id: z.string().uuid(),
});

export const CatalystUpdateBodySchema = z.object({ claimed: z.boolean() });

export const CatalystIdSchema = z.string().uuid();
