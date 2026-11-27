import { Stream } from "node:stream";
import type { IncomingHttpHeaders } from "node:http";
import { headerObject } from "./request";
import type { ServiceResult } from "@/lib/api/serviceResult";

type HeaderValue = string | number | readonly string[];

const JSON_CONTENT_TYPE = "application/json; charset=utf-8";

/** Next's ETag: FNV-1a 52-bit of the payload plus its length, base 36 (Pages API parity). */
function fnv1a52(str: string): number {
  const len = str.length;
  let i = 0, t0 = 0, v0 = 0x2325, t1 = 0, v1 = 0x8422, t2 = 0, v2 = 0x9ce4, t3 = 0, v3 = 0xcbf2;
  while (i < len) {
    v0 ^= str.charCodeAt(i++);
    t0 = v0 * 435;
    t1 = v1 * 435;
    t2 = v2 * 435;
    t3 = v3 * 435;
    t2 += v0 << 8;
    t3 += v1 << 8;
    t1 += t0 >>> 16;
    v0 = t0 & 65535;
    t2 += t1 >>> 16;
    v1 = t1 & 65535;
    v3 = (t3 + (t2 >>> 16)) & 65535;
    v2 = t2 & 65535;
  }
  return (v3 & 15) * 281474976710656 + v2 * 4294967296 + v1 * 65536 + (v0 ^ (v3 >> 4));
}

export function generateETag(payload: string): string {
  return `"${fnv1a52(payload).toString(36)}${payload.length.toString(36)}"`;
}

/** The `fresh` package's conditional-GET test, as Pages API routes apply it. */
function isFresh(reqHeaders: IncomingHttpHeaders, etag: string, lastModified?: string): boolean {
  const modifiedSince = reqHeaders["if-modified-since"];
  const noneMatch = reqHeaders["if-none-match"];
  if (!modifiedSince && !noneMatch) return false;
  const cacheControl = reqHeaders["cache-control"];
  if (cacheControl && /(?:^|,)\s*?no-cache\s*?(?:,|$)/.test(cacheControl)) return false;
  if (noneMatch && noneMatch !== "*") {
    const matches = noneMatch.split(",").map((t) => t.trim()).filter(Boolean);
    if (!matches.some((m) => m === etag || m === "W/" + etag || "W/" + m === etag)) return false;
  }
  if (modifiedSince) {
    const stale = !lastModified || !(Date.parse(lastModified) <= Date.parse(modifiedSince));
    if (stale) return false;
  }
  return true;
}

function headersSentError(): Error {
  return Object.assign(new Error("Cannot set headers after they are sent to the client"), { code: "ERR_HTTP_HEADERS_SENT" });
}

/**
 * A Pages API response (`NextApiResponse`) recorded in memory and turned into a Web `Response`:
 * the same `status`/`json`/`send`/`redirect`/`setHeader`/`end` semantics as Next's Pages API
 * runtime (JSON content type, ETag + 304, 204 stripping, headers locked once sent).
 * docs/features/api/playbook.md §Route handlers.
 */
export class RouteApiResponse {
  statusCode = 200;
  statusMessage = "";
  private readonly headerMap = new Map<string, { name: string; value: HeaderValue }>();
  private readonly chunks: Buffer[] = [];
  private sent = false;
  private sentStatus = 200;
  private resolveEnded!: () => void;
  /** Settles when the response is complete (`end` was called). */
  readonly ended = new Promise<void>((resolve) => (this.resolveEnded = resolve));

  constructor(private readonly reqHeaders: IncomingHttpHeaders = {}) {}

  get headersSent() {
    return this.sent;
  }
  get finished() {
    return this.sent;
  }
  get writableEnded() {
    return this.sent;
  }

  setHeader(name: string, value: HeaderValue) {
    if (this.sent) throw headersSentError();
    if (value === undefined) throw new TypeError(`Invalid value "undefined" for header "${name}"`);
    this.headerMap.set(name.toLowerCase(), { name, value });
    return this;
  }
  getHeader(name: string) {
    return this.headerMap.get(name.toLowerCase())?.value;
  }
  getHeaders() {
    return Object.fromEntries(Array.from(this.headerMap).map(([k, v]) => [k, v.value]));
  }
  hasHeader(name: string) {
    return this.headerMap.has(name.toLowerCase());
  }
  removeHeader(name: string) {
    if (this.sent) throw headersSentError();
    this.headerMap.delete(name.toLowerCase());
  }
  /** Name/value pairs in send order, `Set-Cookie` arrays expanded. */
  headerEntries(): [string, string][] {
    const out: [string, string][] = [];
    for (const { name, value } of Array.from(this.headerMap.values())) {
      if (Array.isArray(value)) for (const v of value) out.push([name, String(v)]);
      else out.push([name, String(value)]);
    }
    return out;
  }

  status(statusCode: number) {
    this.statusCode = statusCode;
    return this;
  }

  writeHead(statusCode: number, reason?: string | Record<string, HeaderValue>, headers?: Record<string, HeaderValue>) {
    this.statusCode = statusCode;
    if (typeof reason === "string") this.statusMessage = reason;
    else headers = reason;
    for (const [k, v] of Object.entries(headers ?? {})) this.setHeader(k, v);
    return this;
  }

  write(chunk: string | Buffer | Uint8Array) {
    if (!this.sent && chunk != null) this.chunks.push(Buffer.from(chunk as string));
    return true;
  }

  end(chunk?: unknown, ...rest: unknown[]) {
    if (typeof chunk === "function") chunk = undefined;
    if (this.sent) {
      if (chunk != null) throw Object.assign(new Error("write after end"), { code: "ERR_STREAM_WRITE_AFTER_END" });
      return this;
    }
    if (chunk != null) this.write(chunk as Buffer);
    this.sent = true;
    this.sentStatus = this.statusCode;
    this.resolveEnded();
    const cb = [chunk, ...rest].find((a) => typeof a === "function") as (() => void) | undefined;
    cb?.();
    return this;
  }

  json(body: unknown) {
    this.setHeader("Content-Type", JSON_CONTENT_TYPE);
    return this.send(JSON.stringify(body));
  }

  /** Next's Pages `sendData`, step for step. */
  send(body: unknown) {
    if (body === null || body === undefined) return this.end();
    if (this.statusCode === 204 || this.statusCode === 304) {
      this.removeHeader("Content-Type");
      this.removeHeader("Content-Length");
      this.removeHeader("Transfer-Encoding");
      return this.end();
    }
    const contentType = this.getHeader("Content-Type");
    if (body instanceof Stream) {
      if (!contentType) this.setHeader("Content-Type", "application/octet-stream");
      body.on("data", (c: Buffer) => this.write(c));
      body.on("end", () => this.end());
      return this;
    }
    const isJSONLike = ["object", "number", "boolean"].includes(typeof body);
    const stringified = (isJSONLike ? JSON.stringify(body) : body) as string;
    const etag = generateETag(stringified);
    this.setHeader("ETag", etag);
    if (isFresh(this.reqHeaders, etag, this.getHeader("Last-Modified") as string | undefined)) {
      this.statusCode = 304;
      return this.end();
    }
    if (Buffer.isBuffer(body)) {
      if (!contentType) this.setHeader("Content-Type", "application/octet-stream");
      this.setHeader("Content-Length", body.length);
      return this.end(body);
    }
    if (isJSONLike) this.setHeader("Content-Type", JSON_CONTENT_TYPE);
    this.setHeader("Content-Length", Buffer.byteLength(stringified));
    return this.end(stringified);
  }

  redirect(statusOrUrl: number | string, url?: string) {
    if (typeof statusOrUrl === "string") {
      url = statusOrUrl;
      statusOrUrl = 307;
    }
    if (typeof statusOrUrl !== "number" || typeof url !== "string") {
      throw new Error("Invalid redirect arguments. Please use a single argument URL, e.g. res.redirect('/destination') or use a status code and URL, e.g. res.redirect(307, '/destination').");
    }
    this.writeHead(statusOrUrl, { Location: url });
    this.write(url);
    return this.end();
  }

  /** The Pages runtime's plain-text error (body parse failures, uncaught errors). */
  sendError(statusCode: number, message: string) {
    this.statusCode = statusCode;
    this.statusMessage = message;
    return this.end(message);
  }

  toResponse(): Response {
    const status = this.sent ? this.sentStatus : this.statusCode;
    const noBody = status === 204 || status === 304;
    const init = { status, headers: new Headers(this.headerEntries()) };
    const body = noBody ? null : new Uint8Array(Buffer.concat(this.chunks));
    try {
      return new Response(body, { ...init, statusText: this.statusMessage });
    } catch {
      return new Response(body, init);
    }
  }
}

/** A recorder for a native route handler's reply, keyed to its request's conditional headers. */
function recorder(request: Request, headers?: HeadersInit) {
  const res = new RouteApiResponse(headerObject(request.headers));
  const init = new Headers(headers);
  init.forEach((value, name) => {
    if (name !== "set-cookie") res.setHeader(name, value);
  });
  const cookies = init.getSetCookie();
  if (cookies.length) res.setHeader("Set-Cookie", cookies);
  return res;
}

/**
 * A JSON reply from a route handler, byte-for-byte what a Pages API route's `res.json` sent:
 * `application/json; charset=utf-8`, an ETag, 304 on a matching `If-None-Match`.
 */
export function jsonResponse(request: Request, body: unknown, init: { status?: number; headers?: HeadersInit } = {}): Response {
  return recorder(request, init.headers).status(init.status ?? 200).json(body).toResponse();
}

/** A text or binary reply, as a Pages API route's `res.send` sent it (the caller sets the content type). */
export function sendResponse(request: Request, body: string | Buffer, init: { status?: number; headers?: HeadersInit } = {}): Response {
  return recorder(request, init.headers).status(init.status ?? 200).send(body).toResponse();
}

/** `sendServiceResult` for route handlers: the result's status and envelope; a 204 has no body. */
export function serviceResultResponse(request: Request, result: ServiceResult<unknown>, headers?: HeadersInit): Response {
  if (result.status === 204) return recorder(request, headers).status(204).end().toResponse();
  return jsonResponse(request, result.body, { status: result.status, headers });
}
