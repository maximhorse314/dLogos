# Unified Slack Notifications Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship a single `sendSlack()` module + `formatNominationSignature()` formatter, then wire them into the user-facing signing route so `nomination_signatures` inserts post a message to `#podcast-votes-and-nominations`.

**Architecture:** A code-level Slack API (`lib/slack.ts`) backed by a Slack bot token + `chat.postMessage`, plus a small formatter library (`utils/slackFormatters/`) of typed Block Kit primitives and one use-case-specific formatter. The Next.js POST route for signatures calls `sendSlack` fire-and-forget after the insert succeeds. Existing edge functions and inline webhook calls are left untouched.

**Tech Stack:** TypeScript, Next.js Pages Router (Node runtime), Slack Web API (`chat.postMessage`), Jest.

**Spec:** [`docs/superpowers/specs/2026-04-28-unified-slack-notifications-design.md`](../specs/2026-04-28-unified-slack-notifications-design.md)

**Scope deviation from spec:** The spec mentioned wiring `pages/api/v2/add-voters.ts` as well. On closer inspection, that path inserts via `createVotesBatch` in `lib/voteProcessing.ts`, which doesn't expose per-row created data (signature number, invite code) needed for the message. `add-voters` is also admin bulk-historical-import, not user voting. It's deliberately deferred and called out in the final section as a follow-up.

---

## File Structure

**Created:**
- `lib/slack.ts` — `sendSlack({ channel, text, blocks })` + `SlackMessage` type
- `lib/__tests__/slack.test.ts` — fetch-mocked unit tests
- `constants/slackChannels.ts` — typed channel registry
- `utils/slackFormatters/primitives.ts` — typed Block Kit helpers + block types
- `utils/slackFormatters/__tests__/primitives.test.ts`
- `utils/slackFormatters/nominationSignature.ts` — formats a signature payload into `{ text, blocks }`
- `utils/slackFormatters/__tests__/nominationSignature.test.ts`
- `utils/slackFormatters/index.ts` — barrel export

**Modified:**
- `.env.local.example` — add `SLACK_BOT_TOKEN`
- `pages/api/v2/podcasts/[id]/nominations/[xHandle]/signatures/index.ts` — fetch supporting data + call `sendSlack` after the RPC insert succeeds in the POST branch

**Untouched (intentional):**
- `supabase/functions/nomination-signatures-slack-notifier/` and the `call_nomination_signature_notifications()` Postgres trigger remain in place.

---

## Task 1: Add `SLACK_BOT_TOKEN` to env example

**Files:**
- Modify: `.env.local.example` (lines around 84–89, the `NOTIFICATIONS (Slack)` block)

- [ ] **Step 1: Edit the env example**

In `.env.local.example`, find the `NOTIFICATIONS (Slack)` section:

```
# =============================================================
# NOTIFICATIONS (Slack) — webhook URLs
# =============================================================
SLACK_FEEDBACK_WEBHOOK=
NEXT_PUBLIC_SLACK_FEEDBACK_WEBHOOK=
NEXT_PUBLIC_SLACK_MEDIA_WEBHOOK=
NEXT_PUBLIC_SLACK_START_PETITION_WEBHOOK=
```

Replace with:

```
# =============================================================
# NOTIFICATIONS (Slack) — webhook URLs
# =============================================================
SLACK_FEEDBACK_WEBHOOK=
NEXT_PUBLIC_SLACK_FEEDBACK_WEBHOOK=
NEXT_PUBLIC_SLACK_MEDIA_WEBHOOK=
NEXT_PUBLIC_SLACK_START_PETITION_WEBHOOK=

# Slack bot token (xoxb-...) for unified notifications via chat.postMessage.
# The bot must be invited to any channel it posts to. Used by lib/slack.ts.
SLACK_BOT_TOKEN=
```

- [ ] **Step 2: Commit**

```bash
git add .env.local.example
git commit -m "chore: document SLACK_BOT_TOKEN env var"
```

---

## Task 2: Create the channel registry

**Files:**
- Create: `constants/slackChannels.ts`

- [ ] **Step 1: Write the file**

Create `constants/slackChannels.ts`:

```ts
/**
 * Typed registry of Slack channels the app posts to via lib/slack.ts.
 * Add a new entry whenever a new use case starts notifying.
 *
 * The bot (SLACK_BOT_TOKEN) must be invited to each channel before it can post.
 */
export const Channel = {
  PODCAST_VOTES: "#podcast-votes-and-nominations",
} as const;

export type Channel = typeof Channel[keyof typeof Channel];
```

- [ ] **Step 2: Verify it typechecks**

Run: `npx tsc --noEmit`
Expected: no new errors.

- [ ] **Step 3: Commit**

```bash
git add constants/slackChannels.ts
git commit -m "feat(slack): add typed channel registry"
```

---

## Task 3: Create Block Kit primitives + block types

**Files:**
- Create: `utils/slackFormatters/primitives.ts`
- Create: `utils/slackFormatters/__tests__/primitives.test.ts`

- [ ] **Step 1: Write failing tests**

Create `utils/slackFormatters/__tests__/primitives.test.ts`:

```ts
import {
  header,
  section,
  fields,
  divider,
  context,
  link,
} from "@/utils/slackFormatters/primitives";

describe("slack primitives", () => {
  it("header returns a header block with plain_text + emoji", () => {
    expect(header("Hello")).toEqual({
      type: "header",
      text: { type: "plain_text", text: "Hello", emoji: true },
    });
  });

  it("section returns a markdown section", () => {
    expect(section("*bold*")).toEqual({
      type: "section",
      text: { type: "mrkdwn", text: "*bold*" },
    });
  });

  it("fields builds two-column markdown fields with bold labels", () => {
    expect(fields([["Podcast", "Foo"], ["Slug", "bar"]])).toEqual({
      type: "section",
      fields: [
        { type: "mrkdwn", text: "*Podcast:*\nFoo" },
        { type: "mrkdwn", text: "*Slug:*\nbar" },
      ],
    });
  });

  it("divider returns a divider block", () => {
    expect(divider()).toEqual({ type: "divider" });
  });

  it("context wraps markdown in a context block", () => {
    expect(context("Signature ID: 123")).toEqual({
      type: "context",
      elements: [{ type: "mrkdwn", text: "Signature ID: 123" }],
    });
  });

  it("link formats a markdown hyperlink with explicit label", () => {
    expect(link("https://example.com", "Example")).toBe(
      "<https://example.com|Example>"
    );
  });

  it("link defaults label to URL when omitted", () => {
    expect(link("https://example.com")).toBe(
      "<https://example.com|https://example.com>"
    );
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest utils/slackFormatters/__tests__/primitives.test.ts`
Expected: FAIL — "Cannot find module '@/utils/slackFormatters/primitives'".

- [ ] **Step 3: Implement primitives**

Create `utils/slackFormatters/primitives.ts`:

```ts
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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx jest utils/slackFormatters/__tests__/primitives.test.ts`
Expected: PASS, 7 tests.

- [ ] **Step 5: Commit**

```bash
git add utils/slackFormatters/primitives.ts utils/slackFormatters/__tests__/primitives.test.ts
git commit -m "feat(slack): add Block Kit primitives + types"
```

---

## Task 4: Create `lib/slack.ts` (sendSlack)

**Files:**
- Create: `lib/slack.ts`
- Create: `lib/__tests__/slack.test.ts`

- [ ] **Step 1: Write failing tests**

Create `lib/__tests__/slack.test.ts`:

```ts
import { sendSlack } from "@/lib/slack";

const ORIGINAL_ENV = process.env;
const ORIGINAL_FETCH = global.fetch;

describe("sendSlack", () => {
  let consoleErrorSpy: jest.SpyInstance;
  let consoleWarnSpy: jest.SpyInstance;

  beforeEach(() => {
    process.env = { ...ORIGINAL_ENV };
    consoleErrorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    consoleWarnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    process.env = ORIGINAL_ENV;
    global.fetch = ORIGINAL_FETCH;
    consoleErrorSpy.mockRestore();
    consoleWarnSpy.mockRestore();
  });

  it("posts to chat.postMessage with bot-token auth and the payload", async () => {
    process.env.SLACK_BOT_TOKEN = "xoxb-test-token";
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true }),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    await sendSlack({
      channel: "#general",
      text: "fallback",
      blocks: [{ type: "divider" }],
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://slack.com/api/chat.postMessage");
    expect(init.method).toBe("POST");
    expect(init.headers["Authorization"]).toBe("Bearer xoxb-test-token");
    expect(init.headers["Content-Type"]).toBe(
      "application/json; charset=utf-8"
    );
    expect(JSON.parse(init.body)).toEqual({
      channel: "#general",
      text: "fallback",
      blocks: [{ type: "divider" }],
    });
  });

  it("no-ops with a warning when SLACK_BOT_TOKEN is unset", async () => {
    delete process.env.SLACK_BOT_TOKEN;
    const fetchMock = jest.fn();
    global.fetch = fetchMock as unknown as typeof fetch;

    await sendSlack({ channel: "#general", text: "fallback" });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(consoleWarnSpy).toHaveBeenCalledWith(
      expect.stringContaining("SLACK_BOT_TOKEN not set")
    );
  });

  it("logs and swallows when Slack returns ok:false", async () => {
    process.env.SLACK_BOT_TOKEN = "xoxb-test-token";
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ ok: false, error: "channel_not_found" }),
    }) as unknown as typeof fetch;

    await expect(
      sendSlack({ channel: "#nope", text: "fallback" })
    ).resolves.toBeUndefined();

    expect(consoleErrorSpy).toHaveBeenCalledWith(
      expect.stringContaining("channel_not_found")
    );
  });

  it("logs and swallows on network failure", async () => {
    process.env.SLACK_BOT_TOKEN = "xoxb-test-token";
    global.fetch = jest
      .fn()
      .mockRejectedValue(new Error("network down")) as unknown as typeof fetch;

    await expect(
      sendSlack({ channel: "#general", text: "fallback" })
    ).resolves.toBeUndefined();

    expect(consoleErrorSpy).toHaveBeenCalledWith(
      expect.stringContaining("network down")
    );
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest lib/__tests__/slack.test.ts`
Expected: FAIL — "Cannot find module '@/lib/slack'".

- [ ] **Step 3: Implement `lib/slack.ts`**

Create `lib/slack.ts`:

```ts
import type { SlackBlock } from "@/utils/slackFormatters/primitives";

export type SlackMessage = {
  /** Channel name like "#podcast-votes-and-nominations" or a Channel registry value. */
  channel: string;
  /** Required by Slack — fallback shown in notifications and where blocks can't render. */
  text: string;
  blocks?: SlackBlock[];
};

const SLACK_API_URL = "https://slack.com/api/chat.postMessage";

/**
 * Post a message to Slack via chat.postMessage.
 *
 * Never throws. If SLACK_BOT_TOKEN is unset (e.g. local dev without secrets),
 * logs a warning and no-ops. Network failures and Slack ok:false responses
 * are logged via console.error and swallowed — callers fire-and-forget so
 * a Slack outage cannot break the user-facing flow.
 */
export async function sendSlack(msg: SlackMessage): Promise<void> {
  const token = process.env.SLACK_BOT_TOKEN;

  if (!token) {
    console.warn(
      `[slack] SLACK_BOT_TOKEN not set; skipping post to ${msg.channel}`
    );
    return;
  }

  try {
    const response = await fetch(SLACK_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        channel: msg.channel,
        text: msg.text,
        ...(msg.blocks ? { blocks: msg.blocks } : {}),
      }),
    });

    const body = (await response.json()) as { ok: boolean; error?: string };
    if (!body.ok) {
      console.error(
        `[slack] chat.postMessage to ${msg.channel} failed: ${
          body.error ?? "unknown"
        }`
      );
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[slack] chat.postMessage to ${msg.channel} threw: ${message}`);
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx jest lib/__tests__/slack.test.ts`
Expected: PASS, 4 tests.

- [ ] **Step 5: Commit**

```bash
git add lib/slack.ts lib/__tests__/slack.test.ts
git commit -m "feat(slack): add sendSlack via chat.postMessage with bot token"
```

---

## Task 5: Create the `formatNominationSignature` formatter

**Files:**
- Create: `utils/slackFormatters/nominationSignature.ts`
- Create: `utils/slackFormatters/__tests__/nominationSignature.test.ts`

The output mirrors the existing `supabase/functions/nomination-signatures-slack-notifier/index.ts` so the new path looks identical to the (broken) old one.

- [ ] **Step 1: Write failing tests**

Create `utils/slackFormatters/__tests__/nominationSignature.test.ts`:

```ts
import { formatNominationSignature } from "@/utils/slackFormatters/nominationSignature";

const baseInput = {
  record: {
    id: "sig-1",
    first_name: "Alice",
    last_name: "Smith",
    email: "alice@example.com",
    display_name: "Alice S.",
    is_public: true,
    comment: null,
    invite_code: "ABC123",
    referrer_code: null,
    signature_number: 1,
    created_at: "2026-04-28T15:30:00Z",
  },
  podcast: { name: "Dwarkesh Podcast", slug: "dwarkesh" },
  nominee: { x_handle: "elonmusk", first_name: "Elon", last_name: "Musk" },
  signatureCount: 1,
  referrerName: null,
  baseUrl: "https://dlogos.xyz",
};

describe("formatNominationSignature", () => {
  it("uses the celebratory header for the first signature", () => {
    const { text, blocks } = formatNominationSignature(baseInput);
    expect(text).toContain("New Nomination Petition Started");
    expect(blocks[0]).toMatchObject({
      type: "header",
      text: { text: expect.stringContaining("New Nomination Petition Started") },
    });
  });

  it("uses the signature header for additional signatures", () => {
    const { text, blocks } = formatNominationSignature({
      ...baseInput,
      record: { ...baseInput.record, signature_number: 5 },
      signatureCount: 5,
    });
    expect(text).toContain("New Petition Signature");
    expect(blocks[0]).toMatchObject({
      type: "header",
      text: { text: expect.stringContaining("New Petition Signature") },
    });
  });

  it("includes podcast name and nominee handle in the first fields row", () => {
    const { blocks } = formatNominationSignature(baseInput);
    const podcastRow = blocks[1] as any;
    expect(podcastRow.fields[0].text).toBe("*Podcast:*\nDwarkesh Podcast");
    expect(podcastRow.fields[1].text).toContain("Elon Musk");
    expect(podcastRow.fields[1].text).toContain("(elonmusk)");
  });

  it("shows display_name for public signers and 'Anonymous' for private", () => {
    const publicResult = formatNominationSignature(baseInput);
    const publicBlocks = JSON.stringify(publicResult.blocks);
    expect(publicBlocks).toContain("Alice S.");

    const privateResult = formatNominationSignature({
      ...baseInput,
      record: { ...baseInput.record, is_public: false },
    });
    const privateBlocks = JSON.stringify(privateResult.blocks);
    expect(privateBlocks).toContain("Anonymous");
    expect(privateBlocks).not.toContain("Alice S.");
  });

  it("adds a referrer block only when both referrer_code and referrerName are present", () => {
    const without = formatNominationSignature(baseInput);
    expect(JSON.stringify(without.blocks)).not.toContain("Referred by");

    const withReferrer = formatNominationSignature({
      ...baseInput,
      record: { ...baseInput.record, referrer_code: "XYZ789" },
      referrerName: "Bob R.",
    });
    expect(JSON.stringify(withReferrer.blocks)).toContain("Referred by");
    expect(JSON.stringify(withReferrer.blocks)).toContain("Bob R.");
    expect(JSON.stringify(withReferrer.blocks)).toContain("XYZ789");
  });

  it("adds a comment block only when comment is non-empty", () => {
    const withoutComment = formatNominationSignature(baseInput);
    expect(JSON.stringify(withoutComment.blocks)).not.toContain("*Comment:*");

    const withComment = formatNominationSignature({
      ...baseInput,
      record: { ...baseInput.record, comment: "Great pick!" },
    });
    expect(JSON.stringify(withComment.blocks)).toContain("*Comment:*");
    expect(JSON.stringify(withComment.blocks)).toContain("Great pick!");

    const whitespaceOnly = formatNominationSignature({
      ...baseInput,
      record: { ...baseInput.record, comment: "   " },
    });
    expect(JSON.stringify(whitespaceOnly.blocks)).not.toContain("*Comment:*");
  });

  it("links to the nomination page using baseUrl + slug + handle (without @)", () => {
    const { blocks } = formatNominationSignature({
      ...baseInput,
      nominee: { ...baseInput.nominee, x_handle: "@elonmusk" },
    });
    const json = JSON.stringify(blocks);
    expect(json).toContain(
      "<https://dlogos.xyz/podcasts/dwarkesh/guests/elonmusk|View Nomination>"
    );
  });

  it("ends with a context block (signature ID + invite code) and a divider", () => {
    const { blocks } = formatNominationSignature(baseInput);
    const last = blocks[blocks.length - 1];
    const secondLast = blocks[blocks.length - 2];
    expect(last).toEqual({ type: "divider" });
    expect(secondLast).toMatchObject({
      type: "context",
      elements: [
        {
          type: "mrkdwn",
          text: expect.stringContaining("Signature ID: sig-1"),
        },
      ],
    });
    expect((secondLast as any).elements[0].text).toContain("Invite Code: ABC123");
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `npx jest utils/slackFormatters/__tests__/nominationSignature.test.ts`
Expected: FAIL — "Cannot find module '@/utils/slackFormatters/nominationSignature'".

- [ ] **Step 3: Implement the formatter**

Create `utils/slackFormatters/nominationSignature.ts`:

```ts
import {
  context,
  divider,
  fields,
  header,
  link,
  section,
  type SlackBlock,
} from "./primitives";

export type FormatNominationSignatureInput = {
  record: {
    id: string;
    first_name: string;
    last_name: string;
    email: string;
    display_name: string | null;
    is_public: boolean;
    comment: string | null;
    invite_code: string;
    referrer_code: string | null;
    signature_number: number;
    created_at: string;
  };
  podcast: { name: string; slug: string };
  nominee: {
    x_handle: string;
    first_name: string | null;
    last_name: string | null;
  };
  signatureCount: number;
  referrerName: string | null;
  /** App base URL, e.g. process.env.NEXT_PUBLIC_BASE_URL or "https://dlogos.xyz". */
  baseUrl: string;
};

const TIMEZONE = "America/Los_Angeles";

function formatNomineeName(nominee: FormatNominationSignatureInput["nominee"]): string {
  const handleNoAt = nominee.x_handle.replace(/^@/, "");
  const parts: string[] = [];
  if (nominee.first_name || nominee.last_name) {
    parts.push(`${nominee.first_name ?? ""} ${nominee.last_name ?? ""}`.trim());
  }
  parts.push(`(${handleNoAt})`);
  return parts.join(" ");
}

function formatSignerName(record: FormatNominationSignatureInput["record"]): string {
  if (!record.is_public) return "Anonymous";
  const fullName = `${record.first_name} ${record.last_name}`.trim();
  return record.display_name || fullName || "Anonymous";
}

export function formatNominationSignature(
  input: FormatNominationSignatureInput
): { text: string; blocks: SlackBlock[] } {
  const { record, podcast, nominee, signatureCount, referrerName, baseUrl } =
    input;

  const eventTime = new Date(record.created_at);
  const formattedDate = eventTime.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: TIMEZONE,
  });
  const formattedTime = eventTime.toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: TIMEZONE,
  });

  const isFirstSignature = signatureCount === 1;
  const headerText = isFirstSignature
    ? "🎉 New Nomination Petition Started!"
    : "✍️ New Petition Signature";

  const handleNoAt = nominee.x_handle.replace(/^@/, "");
  const nominationUrl = `${baseUrl}/podcasts/${podcast.slug}/guests/${handleNoAt}`;

  const blocks: SlackBlock[] = [
    header(headerText),
    fields([
      ["Podcast", podcast.name],
      ["Guest Nominee", formatNomineeName(nominee)],
    ]),
    fields([
      ["Signature #", `${record.signature_number} of ${signatureCount}`],
      ["Signed on", `${formattedDate} at ${formattedTime} PST`],
    ]),
    fields([
      ["Signer", formatSignerName(record)],
      ["Email", record.email],
    ]),
  ];

  if (record.referrer_code && referrerName) {
    blocks.push(
      fields([
        ["Referred by", referrerName],
        ["Referral Code", record.referrer_code],
      ])
    );
  }

  if (record.comment?.trim()) {
    blocks.push(section(`*Comment:*\n${record.comment}`));
  }

  blocks.push(
    section(`*Nomination Page:*\n${link(nominationUrl, "View Nomination")}`)
  );
  blocks.push(
    context(`Signature ID: ${record.id} | Invite Code: ${record.invite_code}`)
  );
  blocks.push(divider());

  return { text: headerText, blocks };
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `npx jest utils/slackFormatters/__tests__/nominationSignature.test.ts`
Expected: PASS, 8 tests.

- [ ] **Step 5: Commit**

```bash
git add utils/slackFormatters/nominationSignature.ts utils/slackFormatters/__tests__/nominationSignature.test.ts
git commit -m "feat(slack): add nomination signature formatter"
```

---

## Task 6: Create the barrel export

**Files:**
- Create: `utils/slackFormatters/index.ts`

- [ ] **Step 1: Write the file**

Create `utils/slackFormatters/index.ts`:

```ts
export * from "./primitives";
export * from "./nominationSignature";
```

- [ ] **Step 2: Verify imports resolve**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add utils/slackFormatters/index.ts
git commit -m "feat(slack): add slackFormatters barrel export"
```

---

## Task 7: Wire up the signing route

**Files:**
- Modify: `pages/api/v2/podcasts/[id]/nominations/[xHandle]/signatures/index.ts`

The change goes in the POST branch. After the `create_nomination_signature` RPC succeeds (line ~445, where `signature = result[0]` is set) and *after* the optional metadata-update block — so we have the final inserted state — we (a) gather supporting data, (b) call `sendSlack` fire-and-forget, then (c) send the existing 201 response.

Important behavioral notes:
- The `idempotent already-signed` branch (line ~370–393) does NOT trigger a notification — that signature was already announced. This matches the existing trigger semantics (trigger fires `AFTER INSERT`, not on duplicate-replay).
- The Slack call must happen after the response is sent or in parallel without blocking it. We use fire-and-forget by **not awaiting** and attaching `.catch`, so the response goes out immediately and Slack delivery happens asynchronously.

- [ ] **Step 1: Add imports at the top of the file**

Find the existing imports (lines 1–11). After the last existing import, add:

```ts
import { sendSlack } from "@/lib/slack";
import { Channel } from "@/constants/slackChannels";
import { formatNominationSignature } from "@/utils/slackFormatters";
```

- [ ] **Step 2: Add a helper to gather supporting data**

Right above the `export default async function handler(...)` declaration (currently around line 115), add:

```ts
async function notifyNominationSignatureCreated(
  supabase: ReturnType<typeof createBackendSupabaseClient>,
  args: {
    podcastId: string;
    normalizedHandle: string;
    signatureId: string;
    signatureNumber: number;
    inviteCode: string;
    firstName: string;
    lastName: string;
    email: string;
    displayName: string;
    isPublic: boolean;
    comment: string | null;
    referrerCode: string | null;
    createdAt: string;
  }
): Promise<void> {
  // Fetch supporting data the formatter needs. Errors here are logged
  // and swallowed — failing to look up a name must not break notification.
  const [{ data: podcast }, { data: nominee }, { count }, referrerName] =
    await Promise.all([
      supabase
        .from("podcasts")
        .select("name, slug")
        .eq("id", args.podcastId)
        .single(),
      supabase
        .from("reserved_profiles")
        .select("first_name, last_name, x_handle")
        .ilike("x_handle", args.normalizedHandle)
        .maybeSingle(),
      supabase
        .from("nomination_signatures")
        .select("id", { count: "exact", head: true })
        .eq("podcast_id", args.podcastId)
        .ilike("x_handle", args.normalizedHandle),
      args.referrerCode
        ? supabase
            .from("nomination_signatures")
            .select("first_name, last_name")
            .eq("invite_code", args.referrerCode)
            .maybeSingle()
            .then(({ data }) =>
              data ? `${data.first_name ?? ""} ${data.last_name ?? ""}`.trim() : null
            )
        : Promise.resolve<string | null>(null),
    ]);

  if (!podcast) {
    console.error(
      `[slack] notifyNominationSignatureCreated: podcast ${args.podcastId} not found`
    );
    return;
  }

  const baseUrl =
    process.env.NEXT_PUBLIC_BASE_URL ??
    process.env.NEXT_PUBLIC_APP_URL ??
    "https://dlogos.xyz";

  await sendSlack({
    channel: Channel.PODCAST_VOTES,
    ...formatNominationSignature({
      record: {
        id: args.signatureId,
        first_name: args.firstName,
        last_name: args.lastName,
        email: args.email,
        display_name: args.displayName,
        is_public: args.isPublic,
        comment: args.comment,
        invite_code: args.inviteCode,
        referrer_code: args.referrerCode,
        signature_number: args.signatureNumber,
        created_at: args.createdAt,
      },
      podcast: { name: podcast.name, slug: podcast.slug },
      nominee: {
        x_handle: args.normalizedHandle,
        first_name: nominee?.first_name ?? null,
        last_name: nominee?.last_name ?? null,
      },
      signatureCount: count ?? 1,
      referrerName,
      baseUrl,
    }),
  });
}
```

- [ ] **Step 3: Trigger the notification after a successful insert**

Find the section that ends the POST branch (the `res.status(201).json(...)` call, currently around lines 471–488). Just before that 201 response is sent, fire-and-forget the notification. Replace the existing block:

```ts
      res.status(201).json(
        successResponse({
          signature: {
            id: signature.id,
            podcast_id: podcastId,
            x_handle: normalizedHandle,
            display_name: finalDisplayName,
            is_public,
            invite_code: signature.invite_code,
            signature_number: signature.signature_number,
            signer_id: signerId,
            first_name,
            comment,
            created_at: new Date().toISOString(),
            is_new: signature.is_new,
          },
        })
      );

      // Share image generation is handled client-side via canvas

      return;
```

with:

```ts
      const createdAt = new Date().toISOString();

      // Fire-and-forget Slack notification. Do not await; Slack failures must
      // never delay or fail the user-facing 201 response.
      notifyNominationSignatureCreated(supabase, {
        podcastId,
        normalizedHandle,
        signatureId: signature.id,
        signatureNumber: signature.signature_number,
        inviteCode: signature.invite_code,
        firstName: first_name,
        lastName: last_name,
        email: email.toLowerCase(),
        displayName: finalDisplayName,
        isPublic: is_public,
        comment: comment ?? null,
        referrerCode: referrer_code ?? null,
        createdAt,
      }).catch((err) =>
        console.error("[slack] notifyNominationSignatureCreated threw:", err)
      );

      res.status(201).json(
        successResponse({
          signature: {
            id: signature.id,
            podcast_id: podcastId,
            x_handle: normalizedHandle,
            display_name: finalDisplayName,
            is_public,
            invite_code: signature.invite_code,
            signature_number: signature.signature_number,
            signer_id: signerId,
            first_name,
            comment,
            created_at: createdAt,
            is_new: signature.is_new,
          },
        })
      );

      // Share image generation is handled client-side via canvas

      return;
```

- [ ] **Step 4: Typecheck**

Run: `npx tsc --noEmit`
Expected: no new errors.

- [ ] **Step 5: Run the existing test suite to confirm nothing broke**

Run: `npx jest`
Expected: all existing tests still pass; the three new test files pass too.

- [ ] **Step 6: Manual smoke test in dev**

1. Set `SLACK_BOT_TOKEN` in `.env.local` to a test bot token (or use a real one that's been invited to a test channel).
2. Temporarily change `Channel.PODCAST_VOTES` to a test channel name in `constants/slackChannels.ts` (don't commit this).
3. Run: `npm run dev`
4. POST a signature via the UI or curl to `/api/v2/podcasts/[id]/nominations/[xHandle]/signatures` with a fresh email (so it isn't deduped to `already_signed`).
5. Verify a message appears in the test Slack channel matching the existing edge-function format.
6. Revert the channel change.

- [ ] **Step 7: Commit**

```bash
git add pages/api/v2/podcasts/[id]/nominations/[xHandle]/signatures/index.ts
git commit -m "feat(slack): notify #podcast-votes-and-nominations on new signature"
```

---

## Self-Review Notes

- **Spec coverage:** All goals (1) bug fix via inline call, (2) `sendSlack` module, (3) primitives + use-case formatter — covered by Tasks 4, 3+5, 7. Channel registry covered by Task 2. Env var documented in Task 1. Untouched edge functions: explicit non-goal honored.
- **Placeholders:** None. All steps include actual code or commands.
- **Type consistency:** `SlackBlock`, `SlackMessage`, `FormatNominationSignatureInput`, and `Channel` are defined once and imported consistently. The formatter input shape used in the test (Task 5) matches the type defined in the implementation, which matches the args built in Task 7.
- **Scope deviation called out:** `add-voters.ts` deferred — see top of plan and follow-ups below.

---

## Follow-ups (out of scope)

These are intentionally not part of this plan; capture as separate tickets when motivation arises:

1. **Wire up `add-voters.ts`** — requires `lib/voteProcessing.ts::createVotesBatch` to return per-row created signature data (id, signature_number, invite_code, voter info). May also need a "summary message" mode (1 message per import batch) instead of per-row to avoid Slack noise on 100-vote bulk imports.
2. **Migrate `nomination-signatures-slack-notifier` edge function** — once Task 7 is verified delivering, the edge function and its trigger can be deleted (or left as backup; no dedupe between the two paths today, so deleting prevents future double-posts if the trigger ever recovers).
3. **Migrate other inline Slack calls** (`feedbacks.ts`, `submit-petition.ts`, `crowdsource-media.ts`, etc.) one at a time onto `sendSlack` + dedicated formatters. Each one independently invites a `Channel` registry entry.
