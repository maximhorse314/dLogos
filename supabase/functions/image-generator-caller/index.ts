import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { z } from "https://deno.land/x/zod@v3.23.8/mod.ts";
// -- ENV Variables --
const IMAGE_GENERATOR_BASE_URL_PRODUCTION = Deno.env.get("IMAGE_GENERATOR_BASE_URL_PRODUCTION");
const IMAGE_GENERATOR_BASE_URL_TESTNET = Deno.env.get("IMAGE_GENERATOR_BASE_URL_TESTNET");
const IMAGE_GENERATOR_API_KEY = Deno.env.get("IMAGE_GENERATOR_API_KEY");

// -- Request schema --
const RequestSchema = z.object({
  environment: z.enum([
    "production",
    "testnet"
  ]),
  operation: z.string().min(1),
  payload: z.record(z.string(), z.unknown())
});
// -- Supported operations and schema definitions --
const operationPathMap: Record<string, string> = {
  "podcast-nomination": "podcast-nomination",
  "speaker-seo-v1": "speaker-seo-v1",
  "podcast-seo-v1": "podcast-seo-v1"
};
const schemaMap = {
  "podcast-nomination": z.object({
    guestName: z.string().min(1),
    guestBio: z.string().optional().default(""),
    guestImage: z.string().optional().default(""),
    podcastName: z.string().min(1),
    podcastSlug: z.string().min(1),
    podcastFollowers: z.number().int().nonnegative(),
    podcastImage: z.string().optional().default(""),
    voteCount: z.number().int().positive(),
    xHandle: z.string().min(1)
  }),
  "speaker-seo-v1": z.object({
    speakerName: z.string().min(1),
    speakerImage: z.string().optional().default(""),
    speakerId: z.string().min(1),
    sourceTable: z.string().min(1)
  }),
  "podcast-seo-v1": z.object({
    podcastId: z.string().min(1),
    podcastName: z.string().min(1),
    podcastImage: z.string().optional().default("")
  })
};
function getBaseUrl(environment) {
  const baseUrl = environment === "production" ? IMAGE_GENERATOR_BASE_URL_PRODUCTION : IMAGE_GENERATOR_BASE_URL_TESTNET;
  if (!baseUrl) throw new Error(`IMAGE_GENERATOR_BASE_URL is not set for ${environment}`);
  return baseUrl;
}
function resolveOperation(operation, payload) {
  const operationPath = operationPathMap[operation];
  if (!operationPath) throw new Error(`Unsupported operation: ${operation}`);
  const schema = schemaMap[operation];
  if (!schema) throw new Error(`Schema not found for operation: ${operation}`);
  const result = schema.safeParse(payload);
  if (!result.success) {
    const errors = result.error.issues.map((i)=>`${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid payload for '${operation}': ${errors}`);
  }
  return {
    operationPath,
    validatedPayload: result.data
  };
}

async function sendToImageGenerator(
  baseUrl: string,
  operationPath: string,
  payload: Record<string, unknown>,
) {
  const url = `${baseUrl}/generate/${operationPath}`;
  console.log("Sending request to:", url);
  console.log("Payload:", payload);
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${IMAGE_GENERATOR_API_KEY}`,
    },
    body: JSON.stringify(payload)
  });

  if (!res.ok) {
  const text = await res.text();
    throw new Error(`Image generator error ${res.status}: ${text}`);
  }

  return await res.json();
}

Deno.serve(async (req) => {
  try {
    if (req.method !== "POST") {
      return new Response(
        JSON.stringify({ success: false, error: "Method not allowed", data: null }),
        { status: 405, headers: { "Content-Type": "application/json" } },
      );
    }
    const json = await req.json();
    console.log("Incoming request:", json);
    const parsed = RequestSchema.safeParse(json);
    if (!parsed.success) {
      const errorMessage = parsed.error.issues.map((e) => `${e.message}`).join("; ");
      return new Response(
        JSON.stringify({ success: false, error: `Invalid request: ${errorMessage}`, data: null }),
        { status: 400, headers: { "Content-Type": "application/json" } },
      );
    }
    const { environment, operation, payload } = parsed.data;
    const baseUrl = getBaseUrl(environment);
    const { operationPath, validatedPayload } = resolveOperation(operation, payload);
    const result = await sendToImageGenerator(baseUrl, operationPath, validatedPayload);

    return new Response(
      JSON.stringify({ success: true, error: null, data: result }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  } catch (err) {
    console.error("Function error:", err);
    const message = err instanceof Error ? err.message : "Unknown error";
    return new Response(
      JSON.stringify({ success: false, error: message, data: null }),
      { status: 400, headers: { "Content-Type": "application/json" } },
    );
  }
});
