/**
 * Typed Slack Block Kit primitives shared by all formatters in this folder.
 *
 * Use these instead of building block objects inline so message shapes stay
 * consistent across notification types and Slack's API quirks (e.g. `emoji`
 * only on plain_text, `mrkdwn` for sections) live in one place.
 *
 * STATUS: Loaded but no production caller yet — see `lib/slack.ts` for the
 * project-wide notification scaffolding.
 */
export type HeaderBlock = {
  type: "header";
  text: { type: "plain_text"; text: string; emoji?: boolean };
};

export type SectionBlock = {
  type: "section";
  text?: { type: "mrkdwn" | "plain_text"; text: string; emoji?: boolean };
  fields?: Array<{ type: "mrkdwn" | "plain_text"; text: string }>;
};

export type DividerBlock = { type: "divider" };

export type ContextBlock = {
  type: "context";
  elements: Array<{ type: "mrkdwn"; text: string }>;
};

export type SlackBlock = HeaderBlock | SectionBlock | DividerBlock | ContextBlock;

export const header = (text: string): HeaderBlock => ({
  type: "header",
  text: { type: "plain_text", text, emoji: true },
});

export const section = (markdown: string): SectionBlock => ({
  type: "section",
  text: { type: "mrkdwn", text: markdown },
});

export const fields = (
  pairs: Array<[label: string, value: string]>
): SectionBlock => ({
  type: "section",
  fields: pairs.map(([label, value]) => ({
    type: "mrkdwn" as const,
    text: `*${label}:*\n${value}`,
  })),
});

export const divider = (): DividerBlock => ({ type: "divider" });

export const context = (markdown: string): ContextBlock => ({
  type: "context",
  elements: [{ type: "mrkdwn", text: markdown }],
});

export const link = (url: string, label?: string): string =>
  `<${url}|${label ?? url}>`;
