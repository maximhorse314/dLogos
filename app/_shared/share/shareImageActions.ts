"use server";

import { after } from "next/server";
import { z } from "zod";
import type { Envelope } from "@/types/api";
import { AppError } from "@/lib/errors";
import { guard, ok, toEnvelope } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { HubEntityRefSchema, type HubEntityRef } from "@/schemas/adminHub";
import {
  SHARE_PAGES_LIST,
  cleanShareSubject,
  isShareImageKey,
  shareImageEntry,
  type ShareImageKey,
  type ShareImageRef,
  type ShareImageRequest,
  type ShareTheme,
} from "@/lib/share-templates/registry";
import { composerCard, requestShareImages, shareImageRefByIds, type ResolvedShareImage } from "@/services/shareCards";
import type { ServerIdentity } from "@/utils/serverIdentity";
import { loadHubViewer } from "@/app/_shared/lib/hubViewer";
import { drawDue, fireDraws } from "./draws";

/**
 * The browser's and the Admin Hub's ways to reach the share-image generator. Identities only
 * (`ShareImageRequest`, slugs): every fact an image states is read from the database on the server,
 * so nothing a browser sends is ever drawn.
 *
 * Every address is deterministic (`share/<page>/<slugs>/<token>.jpg`), so the browser shows an image
 * straight from its URL and calls an action only when it is missing. EVERY GENERATION CALL IS FIRE
 * AND FORGET: the action returns the URL at once and the draw is asked for after the response; the
 * client polls the URL on the shared backoff (`waitForShareImage`; after a redraw of an existing
 * image, with `since: firedAt`, since it lands on the same address).
 */

/** Where a requested image is, returned the moment the draw is asked for. */
export interface ShareImageTicket {
  /** The image's public URL. */
  url: string;
  /** The `?t=` a link may carry ONCE the image exists (null = a bare link). */
  token: string | null;
  /** ISO time the draw was asked for. */
  requestedAt: string;
}

/** A slug (podcast, profile, episode, poll): never an `@handle`. */
const slug = z.string().trim().min(1).max(160).regex(/^[\w.-]+$/);
/** A fan's profile slug or a param: what a token's subject may be (`SHARE_SUBJECT`). */
const subject = z.string().trim().max(100).refine((v) => cleanShareSubject(v) !== null);
const RequestSchema = z
  .object({
    ref: z.object({ page: z.enum(SHARE_PAGES_LIST as [string, ...string[]]), ids: z.record(slug) }),
    image: z.string().refine(isShareImageKey),
    theme: z.enum(["light", "dark"]).optional(),
    fan: subject.optional(),
    param: subject.optional(),
  })
  .strict()
  // An entry belongs to one page, and a browser may ask only for what a fan surface shows.
  .refine((r) => isShareImageKey(r.image) && shareImageEntry(r.image).page === r.ref.page)
  .refine((r) => isShareImageKey(r.image) && shareImageEntry(r.image).triggers.some((t) => t === "share" || t === "rally" || t === "spin"));

const ticketOf = (image: ResolvedShareImage, requestedAt: string): ShareImageTicket => ({ url: image.url, token: image.token, requestedAt });

/** An AppError with this surface's sentence. */
const refusal = (code: "forbidden" | "not_found" | "invalid_input" | "unavailable", message: string) => Object.assign(new AppError(code), { userMessage: message });

/**
 * THE ONE FAN-SIDE ACTION: a slide whose image is missing asks for it here. The server draws it if
 * it is missing (or a live card past its refresh), after the response, and returns its URL and `?t=`
 * at once; the slide polls the URL and keeps its skeleton until the image loads. A fan's own card is
 * drawn only for that fan (the signed-in viewer's profile).
 */
export async function shareImageAction(raw: ShareImageRequest): Promise<Envelope<ShareImageTicket>> {
  try {
    const { input, viewer } = await guard(raw, {
      schema: RequestSchema,
      limit: { key: "action:share-images", max: 60 },
      messages: { invalid_input: "That isn't an image this page has." },
    });
    const requestedAt = new Date().toISOString();
    const reply = await callService(requestShareImages, { requests: [input as ShareImageRequest], viewerProfileId: viewer?.profile_id ?? null }, (r) => {
      if (!r.ok) return { message: "Couldn't make that image. Try again." };
      const [image] = r.data;
      if (image) after(() => drawDue([image]));
      return { data: image ? ticketOf(image, requestedAt) : null };
    });
    if (!reply.data) throw refusal("not_found", "There's no image to make for that.");
    return ok({ data: reply.data, message: reply.message });
  } catch (error) {
    return toEnvelope(error);
  }
}

const HUB_PAGE: Record<HubEntityRef["kind"], ShareImageRef["page"]> = { podcast: "podcast", speaker: "speaker", nomination: "nomination" };

const HubCardInput = z
  .object({ ref: HubEntityRefSchema, image: z.string().refine(isShareImageKey), theme: z.enum(["light", "dark"]).default("light") })
  .refine((v) => shareImageEntry(v.image as ShareImageKey).page === HUB_PAGE[v.ref.kind]);

const HUB_GUARD = {
  schema: HubCardInput,
  limit: { key: "action:regenerate-share-card", max: 30 },
  messages: { invalid_input: "That is not a card this page has." },
} as const;

/**
 * The hub's own rule: dLogos admins, and managers of the page's podcast, by the identity cookie's
 * email like the hub's other share reads (moving the hub to its access-token gate is P8's).
 */
async function requireHubPage(viewer: ServerIdentity | null, ref: HubEntityRef): Promise<void> {
  const podcastId = ref.kind === "speaker" ? null : (ref.podcastId ?? null);
  if (!(await loadHubViewer(viewer?.email ?? null, podcastId))) throw refusal("forbidden", "This account can't manage this page.");
}

/**
 * Admin Hub Generate / Regenerate / Links redraw: asks for one stored image of the page to be drawn
 * again now, overwriting its one address. Returns its URL at once; the hub takes `firedAt` before the
 * call and waits with `waitForShareImage(url, { since: firedAt })`, so it never takes the old file.
 */
export async function regenerateShareImageAction(ref: HubEntityRef, image: ShareImageKey, theme: ShareTheme = "light"): Promise<Envelope<ShareImageTicket>> {
  try {
    const { input, viewer } = await guard({ ref, image, theme }, HUB_GUARD);
    await requireHubPage(viewer, input.ref);
    const entry = shareImageEntry(input.image as ShareImageKey);
    if (entry.role === "preview" || entry.scope !== "page") throw refusal("invalid_input", "That card isn't stored for this page.");
    const requestedAt = new Date().toISOString();
    const { data: page } = await callService(shareImageRefByIds, input.ref);
    if (!page) throw refusal("not_found", "Couldn't find this page.");
    const reply = await callService(requestShareImages, { requests: [{ ref: page, image: input.image as ShareImageKey, theme: input.theme }] }, (r) => {
      if (!r.ok) return { message: "Couldn't draw that card. Try again." };
      const [resolved] = r.data;
      if (resolved) after(() => drawDue([resolved], { force: true }));
      return resolved ? { data: ticketOf(resolved, requestedAt), message: "Redrawing the card." } : { data: null };
    });
    if (!reply.data) throw refusal("not_found", "Couldn't draw that card. Try again.");
    return ok({ data: reply.data, message: reply.message });
  } catch (error) {
    return toEnvelope(error);
  }
}

/**
 * Admin Hub composer: asks for any entry of the page (preview entries included) to be drawn on the
 * server into a one-off object. Returns its URL at once; poll it until it exists before posting.
 */
export async function composeShareCardAction(ref: HubEntityRef, image: ShareImageKey, theme: ShareTheme = "light"): Promise<Envelope<{ url: string; requestedAt: string }>> {
  try {
    const { input, viewer } = await guard({ ref, image, theme }, HUB_GUARD);
    await requireHubPage(viewer, input.ref);
    const { data: page } = await callService(shareImageRefByIds, input.ref);
    if (!page) throw refusal("not_found", "Couldn't find this page.");
    const card = composerCard(page, input.image as ShareImageKey, input.theme);
    if (!card) throw refusal("unavailable", "Couldn't attach that card.");
    after(() => fireDraws([card.job]));
    return ok({ data: { url: card.url, requestedAt: new Date().toISOString() }, message: "Attaching the card." });
  } catch (error) {
    return toEnvelope(error);
  }
}
