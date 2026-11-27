"use server";

import { after } from "next/server";
import { z } from "zod";
import type { Envelope } from "@/types/api";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { captureServerEvent } from "@/lib/analytics/server";
import { guard, ok, toEnvelope } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { saveEpisode, unsaveEpisode } from "@/services/episodes";
import { EPISODE_SAVE_KINDS, EPISODE_SAVE_SURFACES, type EpisodeSaveKind, type EpisodeSaveSurface } from "@/app/_shared/lib/episodeSave";

const SaveInput = z.object({
  episodeId: z.string().uuid(),
  kind: z.enum(EPISODE_SAVE_KINDS),
  /** The state the fan sees now: true removes the save. */
  saved: z.boolean(),
  surface: z.string().max(40).optional(),
});

/**
 * THE episode save (favorite / listen later) for every episode surface: the episode page's nav star
 * and hero buttons, the podcast page's episode cards and Featured Episode, the profile shelf.
 * `episode_v1:save_toggled` is captured on the server.
 */
export async function setEpisodeSave(raw: unknown): Promise<Envelope<{ saved: boolean; kind: EpisodeSaveKind }>> {
  try {
    const { input, viewer } = await guard(raw, {
      schema: SaveInput,
      auth: "viewer",
      limit: { key: "/api/v2/episodes/[id]/saves", max: 30 },
      messages: { sign_in: "Please log in to save episodes.", invalid_input: "Couldn't update your saves." },
    });
    const surface: EpisodeSaveSurface = (EPISODE_SAVE_SURFACES as readonly string[]).includes(input.surface ?? "")
      ? (input.surface as EpisodeSaveSurface)
      : "episode_hero";
    const save = { episodeId: input.episodeId, profileId: viewer!.profile_id, kind: input.kind };
    const reply = await callService(input.saved ? unsaveEpisode : saveEpisode, save, (r) => {
      if (!r.ok) return { message: "Couldn't update your saves. Try again." };
      after(() =>
        captureServerEvent(ANALYTICS_EVENTS.episode.saveToggled, { episode_id: input.episodeId, kind: input.kind, active: r.data.saved, surface }),
      );
      return { data: { saved: r.data.saved, kind: input.kind }, message: r.data.saved ? "Saved." : "Removed." };
    });
    return ok(reply);
  } catch (error) {
    return toEnvelope(error);
  }
}
