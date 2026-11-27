import type { NextApiResponse } from "next";
import { ERRORS } from "@/lib/errors";
import { toEnvelope } from "@/lib/guard/envelope";

/**
 * For the Pages API routes served for /admin until it is ported (legacy/to-port/README.md): runs a
 * current service (which throws `AppError`) and answers the standard envelope, with the error
 * registry's status for a refusal's code.
 */
export async function sendService<T>(res: NextApiResponse, run: () => Promise<T>, message?: string): Promise<void> {
  try {
    const data = await run();
    res.status(200).json({ success: true, data, message, error: null });
  } catch (error) {
    const envelope = toEnvelope(error);
    const code = envelope.error;
    res.status(code && code in ERRORS ? ERRORS[code as keyof typeof ERRORS].status : 500).json(envelope);
  }
}
