"use server";

import { after } from "next/server";
import { z } from "zod";
import type { Envelope } from "@/types/api";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { captureServerEvent } from "@/lib/analytics/server";
import { guard, ok, toEnvelope } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { getOwnProfile, updateProfile, type OwnProfile } from "@/services/profiles";

/**
 * One's own profile for the settings form, the onboarding and the vote form: read and saved on the
 * server for the verified identity cookie's profile (`services/profiles`), never a profile id from
 * the browser. Saves are captured on the server.
 */

const SIGN_IN = "Please sign in to edit your profile.";

/** The viewer's own profile. */
export async function loadOwnProfile(): Promise<Envelope<OwnProfile>> {
  try {
    const { viewer } = await guard(undefined, {
      schema: z.undefined(),
      auth: "viewer",
      limit: { key: "own-profile", max: 60, by: "viewer" },
      messages: { sign_in: SIGN_IN },
    });
    const reply = await callService(getOwnProfile, { profileId: viewer!.profile_id }, (r) =>
      r.ok ? {} : { message: "We couldn't load your profile. Please try again." },
    );
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}

const name = z.string().trim().max(100);
const ProfileInput = z.object({
  surface: z.enum(["settings", "onboarding", "vote_form"]),
  patch: z
    .object({
      first_name: name,
      last_name: name,
      bio: z.string().trim().max(1000),
      is_public: z.boolean(),
      /** A file the browser just put in the avatars bucket (its name), or a full https URL. */
      image_url: z.string().trim().max(500).regex(/^(https:\/\/\S+|[\w.-]+)$/),
      interests: z.array(z.string().trim().min(1).max(60)).max(20),
      /** Unlink X. */
      x_handle: z.null(),
    })
    .partial()
    .strict(),
}).strict();

/** Save the viewer's own profile; answers the profile as saved. */
export async function updateOwnProfile(raw: unknown): Promise<Envelope<OwnProfile>> {
  try {
    const { input, viewer } = await guard(raw, {
      schema: ProfileInput,
      auth: "viewer",
      limit: { key: "own-profile-save", max: 30, by: "viewer" },
      messages: { sign_in: SIGN_IN, invalid_input: "Some of that didn't look right. Check it and try again." },
    });
    const profileId = viewer!.profile_id;
    const reply = await callService(updateProfile, { profileId, patch: input.patch, actor: { profileId } }, (r) => {
      if (!r.ok) {
        const reason = r.error.details?.reason;
        if (reason === "x_handle_required") return { message: "You must link your X account to make your profile public." };
        if (reason === "reserved_handle") return { message: "A simulated profile with this X handle already exists. You can claim it instead of creating a new one." };
        return { message: "Failed to update profile. Please try again." };
      }
      after(() => captureServerEvent(ANALYTICS_EVENTS.profile.updated, { surface: input.surface, fields: Object.keys(input.patch) }));
      return { message: "Profile updated successfully." };
    });
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}
