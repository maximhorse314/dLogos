/**
 * Strict allowlist for dLogos editorial blog HTML.
 *
 * Blog post bodies are restricted to a curated set of tags + classes that
 * map 1-to-1 onto patterns in `styles/blog-prose.css`. Anything outside
 * this allowlist is rejected at save time so the design system stays
 * coherent across posts.
 *
 * Two surfaces use this:
 *   1. Server-side validator (in the create/update API) — hard reject.
 *   2. Client-side preview/error UI (in BlogPostEditor) — same rules,
 *      same messages, so authors see issues before submitting.
 *
 * When a new editorial pattern is approved, add its tag(s)/class(es) here
 * AND write its CSS in blog-prose.css.
 */

import { DOMPurify, type Config } from "@/lib/purify";

// ─────────────────────────────────────────────────────────────────────────
// Allowlist registry
// ─────────────────────────────────────────────────────────────────────────

export const ALLOWED_TAGS = [
  // Structure
  "div",
  "section",
  "aside",
  "p",
  "br",
  "hr",
  // Headings — h1 will be demoted to h2 before render
  "h2",
  "h3",
  "h4",
  // Lists
  "ul",
  "ol",
  "li",
  // Inline
  "strong",
  "em",
  "span",
  "a",
  "code",
  // Quote
  "blockquote",
  "cite",
  // Accordion
  "details",
  "summary",
  // Media — inline images, uploaded through the editor's Insert Image
  // button (not authored as raw <img> by hand or by an LLM prompt)
  "img",
  "figcaption",
] as const;

/**
 * Classes that may appear on elements in blog body HTML. Anything else
 * gets stripped (DOMPurify) and surfaced as a validation error.
 *
 * Grouped here so adding a new pattern is a deliberate review step.
 */
export const ALLOWED_CLASSES: ReadonlySet<string> = new Set([
  // BLUF callout
  "bluf",
  "bluf-label",
  // Numbered section heading
  "num",
  // Section divider
  "section-rule",
  // Pull quote
  "pull-quote",
  "pull-quote-cite",
  // Comparison table
  "compare-table",
  "compare-row",
  "compare-cell",
  "header",
  "label",
  "dlogos",
  "check",
  "cross",
  // Proof callout (stats block)
  "proof-callout",
  "proof-label",
  "proof-headline",
  "proof-stats",
  "stat-num",
  "stat-label",
  "proof-link",
  // FAQ accordion
  "faq-list",
  "faq-item",
  "faq-answer",
]);

/**
 * Attributes allowed by tag. Anything not in this map for a given tag is
 * stripped. `class` is always validated against ALLOWED_CLASSES regardless
 * of where it appears.
 */
export const ALLOWED_ATTRS_BY_TAG: Record<string, ReadonlySet<string>> = {
  a: new Set(["href", "title", "class", "id"]),
  details: new Set(["open", "class", "id"]),
  div: new Set(["class", "id"]),
  section: new Set(["class", "id"]),
  aside: new Set(["class", "id"]),
  p: new Set(["class", "id"]),
  h2: new Set(["id", "class"]),
  h3: new Set(["id", "class"]),
  h4: new Set(["id", "class"]),
  span: new Set(["class"]),
  blockquote: new Set(["class"]),
  cite: new Set(["class"]),
  hr: new Set(["class"]),
  summary: new Set(["class"]),
  ul: new Set(["class"]),
  ol: new Set(["class"]),
  li: new Set(["class"]),
  strong: new Set([]),
  em: new Set([]),
  code: new Set([]),
  br: new Set([]),
  img: new Set(["src", "alt"]),
  figcaption: new Set([]),
};

// Tags whose presence at any depth is an outright error (script-y things
// DOMPurify already strips, but we surface them explicitly so authors
// understand the rejection).
const FORBIDDEN_TAGS = new Set([
  "script",
  "style",
  "iframe",
  "object",
  "embed",
  "form",
  "input",
  "textarea",
  "button",
  "link",
  "meta",
  "table", // use the .compare-table div pattern instead
  "thead",
  "tbody",
  "tr",
  "th",
  "td",
]);

// ─────────────────────────────────────────────────────────────────────────
// Validation
// ─────────────────────────────────────────────────────────────────────────

export interface ValidationIssue {
  /** Short machine code, e.g. "tag-forbidden" */
  code:
    | "tag-not-allowed"
    | "tag-forbidden"
    | "class-not-allowed"
    | "attr-not-allowed"
    | "inline-style"
    | "javascript-uri";
  /** Human-friendly message admins should see */
  message: string;
  /** Optional offending value (tag name, class name, attribute) */
  value?: string;
}

export interface ValidationResult {
  ok: boolean;
  issues: ValidationIssue[];
  /** Sanitized HTML (always defined; equal to input when ok=true). */
  sanitizedHtml: string;
}

/**
 * Validate + sanitize a blog post body HTML fragment. Returns:
 *   - ok=true and sanitizedHtml === input if everything is on the allowlist.
 *   - ok=false with a list of structured issues otherwise. sanitizedHtml
 *     still reflects what would have made it through, so authors can see
 *     the diff.
 */
export function validateBlogHtml(html: string): ValidationResult {
  const issues: ValidationIssue[] = [];

  // Pre-scan: detect explicit forbidden tags + inline styles + js: URIs
  // before DOMPurify silently strips them. We need to TELL the author
  // what's wrong, not just remove it.
  const tagRegex = /<\s*([a-zA-Z][a-zA-Z0-9-]*)\b/g;
  const seenForbidden = new Set<string>();
  let m: RegExpExecArray | null;
  while ((m = tagRegex.exec(html)) !== null) {
    const tag = m[1].toLowerCase();
    if (FORBIDDEN_TAGS.has(tag) && !seenForbidden.has(tag)) {
      seenForbidden.add(tag);
      issues.push({
        code: "tag-forbidden",
        value: tag,
        message: forbiddenTagMessage(tag),
      });
    } else if (
      !FORBIDDEN_TAGS.has(tag) &&
      !(ALLOWED_TAGS as readonly string[]).includes(tag) &&
      tag !== "h1" // h1 gets demoted by BlogPostContent, allow it through
    ) {
      const key = `tna:${tag}`;
      if (!seenForbidden.has(key)) {
        seenForbidden.add(key);
        issues.push({
          code: "tag-not-allowed",
          value: tag,
          message: `<${tag}> is not allowed. Allowed tags: ${Array.from(ALLOWED_TAGS).join(", ")}.`,
        });
      }
    }
  }

  if (/\sstyle\s*=/.test(html)) {
    issues.push({
      code: "inline-style",
      message:
        "Inline style attributes are not allowed. Use one of the curated classes (e.g. bluf, pull-quote, proof-callout) — visual styling lives in blog-prose.css.",
    });
  }

  // Event-handler attributes: DOMPurify does not run without a DOM on the server, so the stored body
  // keeps them and the post page renders it as HTML. Refused here, whatever the handler.
  if (/<[^>]*\son[a-z]+\s*=/i.test(html)) {
    issues.push({
      code: "attr-not-allowed",
      message: "Event-handler attributes (onclick, onload, ...) are not allowed.",
    });
  }

  if (/href\s*=\s*['"]\s*javascript:/i.test(html)) {
    issues.push({
      code: "javascript-uri",
      message: "javascript: URIs are not allowed in links.",
    });
  }

  // Sanitize via DOMPurify to produce the canonical safe HTML
  const purified = DOMPurify.sanitize(html, buildPurifyConfig()) as unknown as string;

  // Class check: walk the original DOM (or scan via regex — we use regex
  // since we don't have JSDOM here at server compile time) to flag any
  // class= values that include disallowed tokens. DOMPurify keeps the
  // attribute when ANY of its tokens is allowed; we want all-or-nothing
  // and an explicit error per stripped token.
  const classRegex = /class\s*=\s*['"]([^'"]+)['"]/g;
  const seenBadClasses = new Set<string>();
  let cm: RegExpExecArray | null;
  while ((cm = classRegex.exec(html)) !== null) {
    const tokens = cm[1].split(/\s+/).filter(Boolean);
    for (const token of tokens) {
      if (!ALLOWED_CLASSES.has(token) && !seenBadClasses.has(token)) {
        seenBadClasses.add(token);
        issues.push({
          code: "class-not-allowed",
          value: token,
          message: `class="${token}" is not part of the editorial system. Allowed classes: ${Array.from(ALLOWED_CLASSES).sort().join(", ")}.`,
        });
      }
    }
  }

  return {
    ok: issues.length === 0,
    issues,
    sanitizedHtml: purified,
  };
}

function forbiddenTagMessage(tag: string): string {
  if (tag === "table" || tag === "tr" || tag === "th" || tag === "td" || tag === "thead" || tag === "tbody") {
    return `<${tag}> is not allowed. Use the comparison-table div pattern instead: <div class="compare-table"><div class="compare-row header">...</div><div class="compare-row">...</div></div>`;
  }
  if (tag === "script" || tag === "style") {
    return `<${tag}> is not allowed. The editorial system has no place for custom scripts or styles — everything lives in blog-prose.css.`;
  }
  return `<${tag}> is not allowed in editorial blog content.`;
}

/**
 * Build the DOMPurify config from our allowlist. Used both by
 * validateBlogHtml() and by the editor's preview pane (which sanitizes
 * for safety even though it doesn't enforce).
 */
function buildPurifyConfig(): Config {
  // Build a flat allowed-attributes list. DOMPurify's per-tag attribute
  // config requires a hook; the simpler approach is to allow the union
  // and let our explicit pre-scan surface attribute issues.
  const attrs = new Set<string>();
  for (const set of Object.values(ALLOWED_ATTRS_BY_TAG)) {
    set.forEach((a) => attrs.add(a));
  }
  return {
    ALLOWED_TAGS: [...Array.from(ALLOWED_TAGS), "h1"], // h1 demoted at render time
    ALLOWED_ATTR: Array.from(attrs),
    KEEP_CONTENT: true,
    FORBID_TAGS: Array.from(FORBIDDEN_TAGS),
    FORBID_ATTR: ["style", "onerror", "onload", "onclick", "onmouseover"],
  };
}

/**
 * The canonical content authoring prompt. Copy-paste-able into any LLM
 * to generate a new editorial blog post that conforms to this allowlist.
 */
export const BLOG_AUTHORING_PROMPT = `You are writing the body HTML for a dLogos editorial blog post. dLogos coordinates audience-driven podcasting — fans nominate guests, vote, submit topics and questions, and pledge to make conversations happen.

# Voice
Editorial, confident, structured. First-person plural ("we") when speaking from dLogos; second-person ("you") when addressing hosts or fans. Specific, evidence-backed claims over generalities. No marketing fluff.

# Output format
Return ONLY the HTML for the post BODY. No <html>, <head>, <body>, no Markdown, no commentary. The body lives inside <div class="blog-prose"> at render time — do not include that wrapper. Do not include the page title, byline, breadcrumb, CTA, or author bio (the page renders those).

# Required structure
1. Open with a <div class="bluf"> containing a <span class="bluf-label">In one paragraph</span> and one tight paragraph that summarizes the whole post.
2. Numbered <h2> sections with an inline <span class="num"> eyebrow:
   <h2 id="kebab-slug"><span class="num">§ 01 / Definition</span>Heading text</h2>
3. Body paragraphs of 2–4 sentences. Use <strong> for emphasis sparingly. <em> for italic accents.
4. Between sections use: <hr class="section-rule">
5. Insert at most ONE pull-quote per post:
   <blockquote class="pull-quote">Quote text here.<cite class="pull-quote-cite">— Attribution</cite></blockquote>
6. Optionally include ONE comparison table if comparing options:
   <div class="compare-table">
     <div class="compare-row header"><div class="compare-cell">Property</div><div class="compare-cell">A</div><div class="compare-cell">B</div><div class="compare-cell">dLogos</div></div>
     <div class="compare-row"><div class="compare-cell label">Row label</div><div class="compare-cell">…</div><div class="compare-cell">…</div><div class="compare-cell dlogos">…</div></div>
   </div>
   Use <span class="check">✓</span> and <span class="cross">✕</span> for visual signal.
7. Optionally include ONE proof callout (stats block, max 3 stats):
   <div class="proof-callout">
     <div class="proof-label">Case study · Month YYYY</div>
     <div class="proof-headline">One sentence framing the proof.</div>
     <div class="proof-stats">
       <div><div class="stat-num">800</div><div class="stat-label">Signatures</div></div>
       <div><div class="stat-num">250K</div><div class="stat-label">Views</div></div>
       <div><div class="stat-num">10%</div><div class="stat-label">Share rate</div></div>
     </div>
     <a href="/case-study-slug" class="proof-link">Read the full case study →</a>
   </div>
8. Optionally close with a FAQ list (3–10 items):
   <div class="faq-list">
     <details class="faq-item" open><summary>Question?</summary><div class="faq-answer">Answer paragraph.</div></details>
     <details class="faq-item"><summary>Question?</summary><div class="faq-answer">Answer paragraph.</div></details>
   </div>
9. Optionally insert an inline image after any paragraph:
   <img src="IMAGE_URL" alt="Descriptive alt text"><figcaption>Optional caption</figcaption>
   Never invent a real-looking IMAGE_URL — leave the literal placeholder IMAGE_URL and let the human author replace it via the editor's Insert Image button.

# Hard rules
- ONLY use these tags: div, section, aside, p, br, hr, h2, h3, h4, ul, ol, li, strong, em, span, a, code, blockquote, cite, details, summary, img, figcaption.
- ONLY use these classes: bluf, bluf-label, num, section-rule, pull-quote, pull-quote-cite, compare-table, compare-row, compare-cell, header, label, dlogos, check, cross, proof-callout, proof-label, proof-headline, proof-stats, stat-num, stat-label, proof-link, faq-list, faq-item, faq-answer.
- NO inline style="..." attributes. NO <script>, <style>, <iframe>, <table>, <form>.
- NO custom classes. NO data-* attributes (except inside the existing patterns).
- Every <h2> needs an id (kebab-case).
- First paragraph after the BLUF should be punchy; it gets a decorative drop cap.
- Length target: 800–2000 words. 4–8 numbered sections.

If the user gives you a topic, produce a complete, publishable post in this exact structure. If the user gives you raw notes or a rough draft, restructure it into this format.`;
