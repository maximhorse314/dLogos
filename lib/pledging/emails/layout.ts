import { escapeHtml } from "@/lib/pledging/emails/escape";

/**
 * The shared HTML shell for money email.
 *
 * Hand-written template literal with a plaintext twin, NOT react-email. react-email exists
 * in this repo only inside `supabase/functions/*&#47;_templates/`, pinned per function as a
 * Deno npm import; the Next app has no such dependency and adding one to render two emails
 * would be the larger change. #1682 reached the same conclusion.
 *
 * Inline styles only, no `<style>` block and no remote asset: mail clients strip the first
 * and block the second, and a receipt that depends on a loaded image is a receipt that can
 * arrive blank. The layout degrades to readable left-aligned text with styling off, which
 * is the property that matters for a document someone may print for a dispute.
 *
 * Everything here is structure. Not one sentence is written in this file: the words all
 * come from `lib/pledging/copy.ts` (D5).
 */

/** Warm paper and violet ink, the same register the pledging surfaces use. */
const INK = "#251633";
const MUTED = "#6e6779";
const PAPER = "#fbf6f0";
const SURFACE = "#ffffff";
const HAIRLINE = "#e6ded4";
const ACCENT = "#826bff";

export interface EmailBlock {
  /** Paragraph text. Escaped for HTML, used verbatim for plaintext. */
  text: string;
  /** Renders smaller and muted. For the legal restatements a fan skims. */
  fine?: boolean;
}

export interface EmailLayoutInput {
  /** Shown as the leading line inside the card, not in the mail client's subject slot. */
  headline: string;
  /** Optional greeting name. Omitted entirely when absent rather than rendered as "Hi ,". */
  recipientName?: string | null;
  blocks: EmailBlock[];
  /** The one call to action. Optional so a future notice can be link-free. */
  action?: { label: string; url: string };
  /** Closing lines, rendered fine. */
  footerBlocks?: EmailBlock[];
}

/**
 * A row of `label: value` money facts, rendered as a bordered block in HTML and as
 * `label: value` lines in text.
 *
 * Separate from `blocks` because the breakdown is the part a fan checks against their
 * statement, and a figure buried mid-paragraph is harder to check than one on its own line.
 */
export interface EmailFactRow {
  label: string;
  value: string;
}

export function renderGreeting(recipientName?: string | null): string | null {
  const name = recipientName?.trim();
  return name ? `Hi ${name},` : null;
}

export function renderEmailHtml(input: EmailLayoutInput, facts: EmailFactRow[] = []): string {
  const greeting = renderGreeting(input.recipientName);

  const factRows = facts
    .map(
      (fact) =>
        "<tr>" +
        `<td style="padding:6px 0;color:${MUTED};font-size:14px;">${escapeHtml(fact.label)}</td>` +
        `<td style="padding:6px 0;color:${INK};font-size:14px;font-weight:600;text-align:right;">${escapeHtml(
          fact.value
        )}</td>` +
        "</tr>"
    )
    .join("");

  const factsTable = facts.length
    ? `<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="margin:20px 0;border-top:1px solid ${HAIRLINE};border-bottom:1px solid ${HAIRLINE};">${factRows}</table>`
    : "";

  const paragraph = (block: EmailBlock) =>
    `<p style="margin:0 0 14px 0;color:${block.fine ? MUTED : INK};font-size:${
      block.fine ? "13px" : "15px"
    };line-height:1.6;">${escapeHtml(block.text)}</p>`;

  const action = input.action
    ? `<p style="margin:24px 0 0 0;"><a href="${escapeHtml(
        input.action.url
      )}" style="display:inline-block;background:${ACCENT};color:#ffffff;text-decoration:none;padding:11px 20px;border-radius:8px;font-size:15px;font-weight:600;">${escapeHtml(
        input.action.label
      )}</a></p>`
    : "";

  return [
    "<!doctype html>",
    `<html><body style="margin:0;padding:0;background:${PAPER};">`,
    `<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background:${PAPER};padding:32px 16px;">`,
    "<tr><td align=\"center\">",
    `<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:560px;background:${SURFACE};border:1px solid ${HAIRLINE};border-radius:14px;">`,
    "<tr><td style=\"padding:28px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;\">",
    `<p style="margin:0 0 18px 0;color:${MUTED};font-size:12px;letter-spacing:0.04em;text-transform:uppercase;">dLogos</p>`,
    `<h1 style="margin:0 0 18px 0;color:${INK};font-size:22px;line-height:1.3;font-weight:600;">${escapeHtml(
      input.headline
    )}</h1>`,
    greeting ? paragraph({ text: greeting }) : "",
    input.blocks.map(paragraph).join(""),
    factsTable,
    action,
    (input.footerBlocks ?? []).map((block) => paragraph({ ...block, fine: true })).join(""),
    "</td></tr></table>",
    "</td></tr></table>",
    "</body></html>",
  ].join("");
}

/**
 * The plaintext twin. NOT escaped: an escaped plaintext body shows a fan
 * `Ben &amp; Jerry&#39;s`, which is a rendering bug that reads as a data bug.
 *
 * Written as its own composition rather than stripped from the HTML, because a regex that
 * removes tags also removes the structure that made the HTML legible, and this is the
 * version a screen reader or a dispute printout may get.
 */
export function renderEmailText(input: EmailLayoutInput, facts: EmailFactRow[] = []): string {
  const greeting = renderGreeting(input.recipientName);

  const lines: string[] = [input.headline, ""];

  if (greeting) lines.push(greeting, "");

  for (const block of input.blocks) lines.push(block.text, "");

  if (facts.length) {
    for (const fact of facts) lines.push(`${fact.label}: ${fact.value}`);
    lines.push("");
  }

  if (input.action) lines.push(`${input.action.label}: ${input.action.url}`, "");

  for (const block of input.footerBlocks ?? []) lines.push(block.text, "");

  // One trailing newline, not several: the body is byte-compared into `content_hash`, so
  // its whitespace is part of a stored artifact rather than a formatting preference.
  return `${lines.join("\n").trimEnd()}\n`;
}
