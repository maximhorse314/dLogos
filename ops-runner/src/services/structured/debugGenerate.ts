import type { JobOutcome } from "../../queue/defineBackgroundJob";
import type { PromptKey } from "@/constants/ai_prompt_registry";
import { debugFixtureFor } from "./debugFixtures";

// DEBUG generation: instead of calling a real LLM, sleep a random 5–30s (to
// emulate a slow web-search-backed generation) and return predictable,
// schema-valid dummy data. Gated entirely by the per-request `debug` flag, which
// the Next route only sets in non-production environments (see app_configs
// guardrails). Never reachable in production.
export const DEBUG_DELAY_MIN_MS = 5_000;
export const DEBUG_DELAY_MAX_MS = 30_000;

// rand is injectable for deterministic tests; defaults to Math.random.
export function pickDebugDelayMs(rand: () => number = Math.random): number {
  const span = DEBUG_DELAY_MAX_MS - DEBUG_DELAY_MIN_MS;
  return Math.round(DEBUG_DELAY_MIN_MS + rand() * span);
}

const defaultSleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

export async function runDebugGenerate(
  promptKey: PromptKey,
  deps: { sleep?: (ms: number) => Promise<void>; rand?: () => number } = {},
): Promise<JobOutcome> {
  const rand = deps.rand ?? Math.random;
  const delayMs = pickDebugDelayMs(rand);
  await (deps.sleep ?? defaultSleep)(delayMs);
  return {
    result: debugFixtureFor(promptKey),
    stats: {
      provider: "debug",
      model: "debug-sim",
      // Plausible NON-ZERO dummy token counts so the UI's "tokens beside time"
      // readout actually shows in debug mode (0/0 would render as nothing).
      tokens_in: 1500 + Math.round(rand() * 2500),
      tokens_out: 300 + Math.round(rand() * 900),
      elapsed_ms: delayMs,
      attempts: 1,
      debug: true,
    },
  };
}
