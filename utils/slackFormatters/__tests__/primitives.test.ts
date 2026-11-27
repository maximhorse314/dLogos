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
