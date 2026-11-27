// Populated by express.json()'s `verify` callback in server.ts — the raw bytes of the
// request body, needed for HMAC signature verification (Linear webhooks) since the
// parsed `req.body` object round-trips through JSON.stringify differently than the
// original bytes and would break the signature check.
declare namespace Express {
  export interface Request {
    rawBody?: Buffer;
  }
}
