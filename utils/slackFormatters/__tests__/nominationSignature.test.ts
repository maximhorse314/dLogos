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
