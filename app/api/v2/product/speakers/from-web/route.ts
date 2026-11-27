import { after } from "next/server";
import { z } from "zod";
import { guardRequest, ok, preflight, routeHeaders, toResponse, type RouteGuardConfig } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { indexPerson } from "@/services/search";
import { mintPersonByName } from "@/services/webPeopleSearch";
import { replyMessage, toResponseData } from "./projection";

/**
 * POST /api/v2/product/speakers/from-web — one call for a trusted operator (Bearer PRODUCT_API_KEY):
 * find a person on the web, mint their dLogos speaker page, return its URL
 * (`services/webPeopleSearch` `mintPersonByName`). It writes a `profiles` row and spends LLM
 * budget; the platform's daily cap bounds it, the per-caller allowance does not apply (a shared
 * secret, not an anonymous caller). Every call is still metered under `surface='product_api'`.
 */

// LLM web search runs 7-10 s; creation adds a photo fetch, an upload and an index write.
export const maxDuration = 60;

const BodySchema = z.object({
  // Same bounds as `q` on GET /api/v2/search/web-people.
  name: z.string().trim().min(2).max(80),
  // Pick a specific person from a previous call's `alternatives`.
  person_key: z.string().min(8).max(64).optional(),
  // Create even though profiles already carry this exact name.
  force: z.boolean().optional(),
  provider: z.enum(["openai", "anthropic", "gemini"]).optional(),
});

const CONFIG: RouteGuardConfig<typeof BodySchema> = {
  schema: BodySchema,
  methods: ["POST"],
  cors: false,
  origin: false,
  bots: false,
  auth: "apiKey",
  apiKey: { header: "authorization", env: "PRODUCT_API_KEY" },
  messages: { invalid_input: "Send a JSON body with a name of 2 to 80 characters." },
};

export const OPTIONS = (request: Request) => preflight(request, CONFIG);

export async function POST(request: Request) {
  try {
    const { input, headers } = await guardRequest(request, CONFIG);
    const reply = await callService(
      mintPersonByName,
      { name: input.name, personKey: input.person_key, force: input.force, provider: input.provider, surface: "product_api" },
      (r) => {
        if (!r.ok) {
          if (r.error.code === "no_web_results") return { message: `The web search found nobody for "${input.name}". Try their full name.` };
          if (r.error.code === "unknown_person_key") return { message: "That person_key is not in this search. Send the name on its own to see the current results." };
          return {};
        }
        const made = r.data.create.created ? r.data.create.profile : null;
        if (made) after(() => indexPerson(made));
        const data = toResponseData(r.data);
        return { data, message: replyMessage(data) };
      },
    );
    return toResponse(ok(reply), { headers });
  } catch (error) {
    return toResponse(error, { headers: routeHeaders(request, CONFIG) });
  }
}
