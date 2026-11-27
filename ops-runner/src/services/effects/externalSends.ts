import { callService } from "@/lib/services/callService";
import { getSeedingGuardrails } from "@/services/appConfig";
import { config } from "../../config";

/** The database's own environment (`app_configs.environment`; absent or unreadable reads as production). */
const appEnvironment = async (): Promise<string> => (await callService(getSeedingGuardrails, undefined)).data.environment;

/**
 * THE GATE ON A SIDE EFFECT'S EXTERNAL SENDS (Slack, X): `EFFECTS_EXTERNAL_SENDS=true|false` wins;
 * unset, they send only when the environment is production, so testnet and development post
 * nothing to the team's Slack and spend nothing on X. In-app notifications are our own rows, never
 * gated. Read per job: the environment row can change without a restart.
 */
export async function externalSendsEnabled(override: boolean | null = config.effectsExternalSends, environment: () => Promise<string> = appEnvironment): Promise<boolean> {
  if (override !== null) return override;
  return (await environment()) === "production";
}
