import { after } from "next/server";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import { guardRequest, ok, toResponse, type RouteGuardConfig } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { cleanShareSubject, isShareImageKey, SHARE_PAGES_LIST } from "@/lib/share-templates/registry";
import { drawShareImages } from "@/services/shareCards/draw/generate";
import type { DrawJob } from "@/services/shareCards";
import { DRAW_KEY_HEADER, isDrawKey } from "@/app/_shared/share/draws";

/**
 * POST /api/v2/share-images/draw — internal: the share-image generator.
 *
 * The ONE server function that draws (it alone carries @napi-rs/canvas and the fonts, see
 * next.config.js). Every other caller (pages, actions, effects) posts its jobs here through
 * `app/_shared/share/draws.ts`, signed with a key derived from the service-role secret. Answers 202
 * at once and draws in `after()`: identities in, images in storage out. Nothing a caller sends is
 * drawn; every fact is read from the database (a job carrying anything but identities is refused:
 * the schemas are strict).
 */

export const maxDuration = 60;

/** Pages by slugs; a fan by their profile slug, a param by its value (`SHARE_SUBJECT`). */
const slug = z.string().trim().min(1).max(160).regex(/^[\w.-]+$/);
const subject = z.string().trim().max(100).refine((v) => cleanShareSubject(v) !== null);
const RequestSchema = z
  .object({
    ref: z.object({ page: z.enum(SHARE_PAGES_LIST as [string, ...string[]]), ids: z.record(slug) }),
    image: z.string().refine(isShareImageKey),
    theme: z.enum(["light", "dark"]).optional(),
    fan: subject.optional(),
    param: subject.optional(),
  })
  .strict();
const BodySchema = z.object({
  jobs: z
    .array(z.object({ request: RequestSchema, force: z.boolean().optional(), compose: z.boolean().optional() }).strict())
    .min(1)
    .max(40),
});

/** A server-to-server call: no CORS, no origin or bot checks; the signed key is the gate. */
const CONFIG: RouteGuardConfig<typeof BodySchema> = {
  schema: BodySchema,
  methods: ["POST"],
  cors: false,
  origin: false,
  bots: false,
  messages: { invalid_input: "That draw request was not valid.", method_not_allowed: "Not allowed." },
};

export async function POST(request: Request): Promise<Response> {
  try {
    // The key first: an unsigned request learns nothing about the body's shape.
    if (!isDrawKey(request.headers.get(DRAW_KEY_HEADER))) throw Object.assign(new AppError("unauthorized"), { userMessage: "Not allowed." });
    const { input } = await guardRequest(request, CONFIG);
    const jobs = input.jobs as DrawJob[];
    after(() => callService(drawShareImages, { jobs }).catch(() => undefined));
    return toResponse(ok({ data: null, message: "Drawing." }), { status: 202 });
  } catch (error) {
    return toResponse(error);
  }
}
