import { Readable } from "node:stream";
import type { IncomingHttpHeaders } from "node:http";
import { parse as parseCookieHeader } from "cookie";
import type { NextApiRequest } from "next";

export type RouteParams = Record<string, string | string[] | undefined>;
export type RouteContext = { params?: Promise<RouteParams> };
type SizeLimit = string | number;

/** The request body's exact bytes: what a webhook verifies its signature over. */
export async function readRawBody(request: Request): Promise<Buffer> {
  if (!request.body) return Buffer.alloc(0);
  return Buffer.from(await request.arrayBuffer());
}

/** Node-style query: a repeated key becomes an array (`querystring.parse`). */
function searchQuery(url: URL): Record<string, string | string[]> {
  const query: Record<string, string | string[]> = {};
  url.searchParams.forEach((value, key) => {
    const prev = query[key];
    query[key] = prev === undefined ? value : Array.isArray(prev) ? [...prev, value] : [prev, value];
  });
  return query;
}

export function headerObject(headers: Headers): IncomingHttpHeaders {
  const out: IncomingHttpHeaders = {};
  headers.forEach((value, name) => {
    out[name] = value;
  });
  return out;
}

/**
 * A `NextApiRequest` over a Web `Request`: method, path-and-query `url`, lower-cased headers,
 * the query (search params, then path params on top, as Pages merged them), lazy cookies, and a
 * readable stream of the body's bytes for handlers that parse it themselves (`micro`'s `buffer`,
 * formidable).
 */
export function toApiRequest(request: Request, bytes: Buffer, params: RouteParams = {}): NextApiRequest {
  const url = new URL(request.url);
  const headers = headerObject(request.headers);
  if (bytes.length) {
    // The body is already buffered: its length is known (formidable and raw-body read it).
    headers["content-length"] = String(bytes.length);
    delete headers["transfer-encoding"];
  }
  let pushed = false;
  const req = new Readable({
    read() {
      if (!pushed && bytes.length) {
        pushed = true;
        this.push(bytes);
      }
      this.push(null);
    },
  });
  const query = { ...searchQuery(url) } as NextApiRequest["query"];
  for (const [k, v] of Object.entries(params)) if (v !== undefined) query[k] = v;
  Object.assign(req, {
    method: request.method,
    url: url.pathname + url.search,
    headers,
    rawHeaders: Object.entries(headers).flat(),
    httpVersion: "1.1",
    socket: { remoteAddress: undefined, encrypted: url.protocol === "https:" },
    query,
    body: undefined,
    aborted: false,
  });
  Object.defineProperty(req, "cookies", {
    configurable: true,
    enumerable: true,
    get() {
      const value = headers.cookie ? parseCookieHeader(headers.cookie) : {};
      Object.defineProperty(req, "cookies", { value, writable: true, configurable: true, enumerable: true });
      return value;
    },
  });
  return req as unknown as NextApiRequest;
}

/** `bytes`-package sizes ("1mb", "4mb", 1000), 1024-based. */
function byteLimit(limit: SizeLimit): number {
  if (typeof limit === "number") return limit;
  const m = /^((-|\+)?(\d+(?:\.\d+)?)) *(b|kb|mb|gb|tb|pb)$/i.exec(String(limit));
  if (!m) return parseInt(String(limit), 10);
  const unit = { b: 1, kb: 1 << 10, mb: 1 << 20, gb: 1 << 30, tb: 1024 ** 4, pb: 1024 ** 5 }[m[4].toLowerCase() as "b"];
  return Math.floor(unit * parseFloat(m[1]));
}

const TOKEN = /^[!#$%&'*+.^_`|~0-9A-Za-z-]+\/[!#$%&'*+.^_`|~0-9A-Za-z-]+$/;

/** The content type's media type and charset; an unparseable header reads as text/plain. */
function contentType(header: string | undefined): { type: string; charset: string } {
  const [type, ...params] = (header || "text/plain").split(";");
  const mediaType = type.trim().toLowerCase();
  if (!TOKEN.test(mediaType)) return { type: "text/plain", charset: "utf-8" };
  let charset = "utf-8";
  for (const p of params) {
    const [k, v] = p.split("=");
    if (k?.trim().toLowerCase() === "charset" && v) charset = v.trim().replace(/^"|"$/g, "").toLowerCase();
  }
  return { type: mediaType, charset };
}

/**
 * The Pages API body parser: JSON (empty is `{}`), urlencoded, else the text; 413 over the size
 * limit (default 1mb), 400 on invalid JSON or an undecodable charset. An empty GET body is `""`.
 */
export function parseApiBody(
  contentTypeHeader: string | undefined,
  bytes: Buffer,
  sizeLimit: SizeLimit = "1mb",
): { body: unknown } | { status: number; message: string } {
  const { type, charset } = contentType(contentTypeHeader);
  if (bytes.length > byteLimit(sizeLimit)) return { status: 413, message: `Body exceeded ${sizeLimit} limit` };
  let text: string;
  try {
    text = new TextDecoder(charset, { fatal: false }).decode(bytes);
  } catch {
    return { status: 400, message: "Invalid body" };
  }
  if (type === "application/json" || type === "application/ld+json") {
    if (text.length === 0) return { body: {} };
    try {
      return { body: JSON.parse(text) };
    } catch {
      return { status: 400, message: "Invalid JSON" };
    }
  }
  if (type === "application/x-www-form-urlencoded") {
    return { body: Object.fromEntries(Object.entries(searchQuery(new URL("http://x/?" + text)))) };
  }
  return { body: text };
}
