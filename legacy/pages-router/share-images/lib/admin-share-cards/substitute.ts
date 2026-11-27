import { parseHTML } from "linkedom";
import { DOMPurify } from "@/lib/purify";
import { ALLOWED_URI_REGEXP } from "./constants";
import type { Binding } from "./types";

// DOMPurify is sourced from ./purify so we don't pull `isomorphic-dompurify`'s
// jsdom@28 chain (which `require()`s the ESM-only `@exodus/bytes` and crashes
// on Vercel's serverless runtime). See purify.ts for the rationale.

const TOKEN_RX = /\{\{(\{)?([a-zA-Z][a-zA-Z0-9_]*)\}?\}\}/g;

/**
 * Unconditionally route any external http(s) URL through our same-origin image
 * proxy. Returns the input unchanged for data: URIs, absolute paths, and
 * fragment hrefs.
 *
 * Why force the proxy (instead of using `getProxiedImageUrl` from
 * utils/imageProxy)? At capture time, html-to-image inlines images via
 * `fetch()`; any source without `Access-Control-Allow-Origin` taints the
 * canvas and `toDataURL()` throws a SecurityError. Even some CDNs in the
 * "trusted" list lack CORS headers, so we proxy *every* external URL on the
 * substitution path.
 */
function proxyAnyExternalImage(url: string): string {
  if (url.startsWith("data:") || url.startsWith("#")) return url;
  if (url.startsWith("/") && !url.startsWith("//")) return url;
  try {
    new URL(url);
  } catch {
    return url;
  }
  return `/api/v2/image-proxy?url=${encodeURIComponent(url)}`;
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sanitizeHtmlFragment(html: string): string {
  // Re-purify any admin-/caller-supplied HTML before insertion. Same allowlist
  // as the upload-time sanitizer minus WHOLE_DOCUMENT (this is a fragment).
  return DOMPurify.sanitize(html, {
    ALLOW_DATA_ATTR: false,
    FORBID_TAGS: [
      "script", "iframe", "object", "embed", "form",
      "input", "textarea", "select", "link", "meta", "style",
    ],
    ALLOWED_URI_REGEXP,
  }) as unknown as string;
}

function formatByType(binding: Binding, value: unknown): string {
  if (value == null || value === "") {
    // Optional empty bindings render as empty — required validation is
    // upstream (zod schema in buildZodSchemaFromBindings).
    return "";
  }
  switch (binding.type) {
    case "number": {
      const n = typeof value === "number" ? value : Number(value);
      if (!Number.isFinite(n)) return String(value);
      return n.toLocaleString("en-US");
    }
    case "image": {
      const s = String(value);
      if (!ALLOWED_URI_REGEXP.test(s)) {
        throw new Error(`Invalid URL for binding "${binding.token}": ${s}`);
      }
      // Force-route external URLs through our same-origin image proxy so
      // html-to-image's canvas pipeline isn't tainted by cross-origin assets
      // without CORS headers (Twitter avatars, most podcast CDNs). Data-URIs
      // and absolute paths are returned as-is.
      return proxyAnyExternalImage(s);
    }
    case "html": {
      const s = String(value);
      const sanitized = sanitizeHtmlFragment(s);
      return binding.maxLength != null ? sanitized.slice(0, binding.maxLength) : sanitized;
    }
    case "color":
    case "text": {
      const s = String(value);
      return binding.maxLength != null ? s.slice(0, binding.maxLength) : s;
    }
  }
}

export function substitute(
  html: string,
  bindings: Binding[],
  props: Record<string, unknown>
): string {
  const byToken = new Map(bindings.map((b) => [b.token, b]));
  const { document } = parseHTML(html);

  // 1. Text-node tokens
  const walker = document.createTreeWalker(document.body ?? document, /* NodeFilter.SHOW_TEXT */ 0x4);
  const textTasks: { node: Node; replacement: string; hasHtml: boolean }[] = [];
  let n: Node | null = walker.nextNode();
  while (n) {
    const text = n.nodeValue ?? "";
    if (TOKEN_RX.test(text)) {
      TOKEN_RX.lastIndex = 0;
      let hasHtml = false;
      const replaced = text.replace(TOKEN_RX, (_full, tripleOpen, token) => {
        const binding = byToken.get(token);
        const value = props[token];
        const formatted = binding ? formatByType(binding, value) : "";
        if (tripleOpen && binding?.type === "html") {
          hasHtml = true;
          return formatted;
        }
        return escapeHtml(formatted);
      });
      textTasks.push({ node: n, replacement: replaced, hasHtml });
    }
    n = walker.nextNode();
  }
  for (const task of textTasks) {
    // Always replace via a span with innerHTML so that HTML entities like
    // &lt; are written literally (not re-encoded by linkedom's text node setter).
    const span = document.createElement("span");
    span.innerHTML = task.replacement;
    task.node.parentNode!.replaceChild(span, task.node);
  }

  // 2. data-bind attributes
  document.querySelectorAll("[data-bind]").forEach((el) => {
    const token = el.getAttribute("data-bind");
    if (!token) return;
    const binding = byToken.get(token);
    const value = props[token];
    if (value == null || !binding) return;
    const formatted = formatByType(binding, value);
    if (el.tagName === "IMG") el.setAttribute("src", formatted);
    else el.textContent = formatted;
  });

  // 3. data-bind-style="token:property"
  document.querySelectorAll("[data-bind-style]").forEach((el) => {
    const raw = el.getAttribute("data-bind-style") ?? "";
    const [token, prop] = raw.split(":");
    if (!token || !prop) return;
    const binding = byToken.get(token);
    const value = props[token];
    if (value == null || !binding) return;
    const formatted = formatByType(binding, value);
    const existing = el.getAttribute("style") ?? "";
    el.setAttribute("style", `${existing}${existing && !existing.endsWith(";") ? ";" : ""}${prop}: ${formatted}`.trim());
  });

  // 4. Strip data-bind* attrs (clean output)
  document
    .querySelectorAll(
      "[data-bind],[data-bind-style],[data-bind-type],[data-bind-default],[data-bind-label],[data-bind-required],[data-bind-max]"
    )
    .forEach((el) => {
      for (const attr of Array.from(el.attributes)) {
        if (attr.name.startsWith("data-bind")) el.removeAttribute(attr.name);
      }
    });

  return document.toString();
}
