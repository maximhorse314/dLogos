import type { Request, Response, NextFunction } from "express";
import { createHmac, randomBytes, timingSafeEqual } from "crypto";
import { config } from "../config";
import { errorResponse } from "./respond";

// Constant-time string compare that does not leak length. Both inputs are HMAC'd
// with a fresh per-call key, yielding equal-length digests for timingSafeEqual.
function safeEqual(a: string, b: string): boolean {
  const key = randomBytes(32);
  const ah = createHmac("sha256", key).update(a).digest();
  const bh = createHmac("sha256", key).update(b).digest();
  return timingSafeEqual(ah, bh);
}

export function apiKeyAuth(req: Request, res: Response, next: NextFunction): void {
  const expected = config.workerApiKey;
  const provided = req.header("x-api-key") ?? "";
  if (!expected || !safeEqual(provided, expected)) {
    res.status(401).json(errorResponse("Unauthorized"));
    return;
  }
  next();
}
