import { isRefCode, newRefCode, REF_CODE_PATTERN } from "../refCode";
import {
  catalystCardRequest,
  catalystIdentifierOf,
  catalystPath,
  catalystInvitePath,
  parseCatalystIdentifier,
  parseCatalystNominationParam,
} from "../paths";
import { xIdentityOf } from "../xIdentity";
import { catalystReplyDraft, firstNameOf } from "../copy";
import { referrerCodeOf } from "@/lib/attribution";

describe("rally codes", () => {
  it("are 8 lowercase letters or digits", () => {
    for (let i = 0; i < 200; i++) {
      const code = newRefCode();
      expect(code).toMatch(REF_CODE_PATTERN);
      expect(isRefCode(code)).toBe(true);
    }
  });

  it("are accepted by the vote API as a referrer_code", () => {
    // The vote API refuses a whole vote whose referrer_code fails its pattern.
    const code = newRefCode();
    expect(referrerCodeOf({ ref: code })).toBe(code);
  });

  it("never look like a signature invite code (6 uppercase hex)", () => {
    expect(isRefCode("A1B2C3")).toBe(false);
    expect(isRefCode("ABCDEF12")).toBe(false);
    expect(isRefCode("abc")).toBe(false);
    expect(isRefCode("abcdefgh")).toBe(true);
  });
});

describe("catalyst page paths", () => {
  it("use the bare lowercase X handle when there is one", () => {
    expect(catalystIdentifierOf({ x_handle: "@MayaWrites", slug: "maya-chen-1a2b3c" })).toBe("mayawrites");
    expect(catalystPath({ x_handle: "@mayawrites", slug: "maya-chen-1a2b3c" })).toBe("/c/mayawrites");
  });

  it("fall back to the profile slug for someone with no X handle", () => {
    expect(catalystPath({ x_handle: null, slug: "sam-reddit-9f8e7d" })).toBe("/c/sam-reddit-9f8e7d");
  });

  it("have no page for a profile with neither", () => {
    expect(catalystIdentifierOf({ x_handle: null, slug: null })).toBeNull();
    expect(catalystPath({ x_handle: null, slug: null })).toBeNull();
  });

  it("mark the invite link with ?claim", () => {
    expect(catalystInvitePath({ x_handle: "@mayawrites", slug: "x" })).toBe("/c/mayawrites?claim");
  });

  it("names the nomination an invite is about, so the handle can be swapped", () => {
    const nom = { podcastSlug: "lex-fridman-podcast", guestSlug: "sam-altman-d3a002" };
    expect(catalystInvitePath({ x_handle: "@noraquinn", slug: null }, nom)).toBe(
      "/c/noraquinn?claim&nom=lex-fridman-podcast/sam-altman-d3a002",
    );
    // Their card: the nomination by its slugs, the catalyst by their profile slug (the registry's address).
    expect(catalystCardRequest("nora-quinn-d3c001", nom)).toEqual({
      ref: { page: "nomination", ids: { podcast: "lex-fridman-podcast", person: "sam-altman-d3a002" } },
      image: "nomination.catalyst-card",
      param: "nora-quinn-d3c001",
    });
    expect(catalystCardRequest(null, nom)).toBeNull();
    expect(catalystCardRequest("nora-quinn-d3c001", null)).toBeNull();
    expect(parseCatalystNominationParam("lex-fridman-podcast/sam-altman-d3a002")).toEqual(nom);
    expect(parseCatalystNominationParam(["Lex-Fridman-Podcast/Sam-Altman-d3a002"])).toEqual(nom);
    for (const bad of ["lex", "a/b/c", "a/", "/b", "a b/c", "../x/y", null, undefined]) {
      expect(parseCatalystNominationParam(bad)).toBeNull();
    }
  });

  it("read a hyphenated identifier as a slug and anything else as a handle", () => {
    // X handles never contain a hyphen; profile slugs always do. A slug-shaped string in
    // the handle column (g176) can therefore never be looked up as a handle from here.
    expect(parseCatalystIdentifier("mayawrites")).toEqual({ kind: "handle", handle: "@mayawrites" });
    expect(parseCatalystIdentifier("MayaWrites")).toEqual({ kind: "handle", handle: "@mayawrites" });
    expect(parseCatalystIdentifier("maya-chen-1a2b3c")).toEqual({ kind: "slug", slug: "maya-chen-1a2b3c" });
    expect(parseCatalystIdentifier("")).toBeNull();
    expect(parseCatalystIdentifier("bad handle!")).toBeNull();
    expect(parseCatalystIdentifier("x".repeat(80))).toBeNull();
  });
});

describe("the X identity on a Supabase user", () => {
  it("comes from the twitter identity, not from editable user_metadata", () => {
    const user = {
      user_metadata: { user_name: "someone_else" },
      identities: [
        { provider: "email", id: "e1", identity_data: { email: "a@b.c" } },
        { provider: "twitter", id: "1234567890", identity_data: { user_name: "MayaWrites", provider_id: "1234567890" } },
      ],
    };
    expect(xIdentityOf(user)).toEqual({ handle: "@mayawrites", xUserId: "1234567890" });
  });

  it("is null without a linked X account", () => {
    // user_metadata is the person's own to edit, so it never counts as proof.
    const metadataOnly = { user_metadata: { user_name: "mayawrites" }, identities: [] };
    expect(xIdentityOf(metadataOnly)).toBeNull();
    expect(xIdentityOf({ identities: null })).toBeNull();
    expect(xIdentityOf(null)).toBeNull();
  });

  it("accepts the newer x provider name and preferred_username", () => {
    expect(xIdentityOf({ identities: [{ provider: "x", identity_data: { preferred_username: "maya_w", sub: "42" } }] })).toEqual({
      handle: "@maya_w",
      xUserId: "42",
    });
  });

  it("refuses a handle X would not issue", () => {
    expect(xIdentityOf({ identities: [{ provider: "twitter", identity_data: { user_name: "not a handle" } }] })).toBeNull();
  });
});

describe("the outreach reply draft", () => {
  it("states the facts and carries the link", () => {
    const draft = catalystReplyDraft({
      handle: "@mayawrites",
      guestName: "Nathan Fielder",
      podcastName: "Lex Fridman Podcast",
      voteCount: 230,
      votesSinceAsked: 214,
      url: "https://dlogos.xyz/c/mayawrites?claim",
    });
    expect(draft).toBe(
      "@mayawrites you asked for Nathan Fielder on Lex Fridman Podcast. 214 people have voted for it since. It has your name on it: https://dlogos.xyz/c/mayawrites?claim",
    );
  });

  it("says one person, and skips the count when nobody has voted since", () => {
    const base = { handle: "@a", guestName: "G", podcastName: "P", voteCount: 5, url: "u" };
    expect(catalystReplyDraft({ ...base, votesSinceAsked: 1 })).toContain("1 person has voted for it since.");
    expect(catalystReplyDraft({ ...base, votesSinceAsked: 0 })).toBe("@a you asked for G on P. It has your name on it: u");
  });

  it("never says they asked for it without their post on the invite", () => {
    const base = { handle: "@a", guestName: "G", podcastName: "P", votesSinceAsked: null, url: "u" };
    expect(catalystReplyDraft({ ...base, voteCount: 26 })).toBe("@a 26 people want G on P. Champion it: u");
    expect(catalystReplyDraft({ ...base, voteCount: 1 })).toBe("@a 1 person wants G on P. Champion it: u");
  });

  it("follows the copy rules: no exclamation marks, no em dashes", () => {
    for (const votesSinceAsked of [3, null]) {
      const draft = catalystReplyDraft({ handle: "@a", guestName: "G", podcastName: "P", voteCount: 3, votesSinceAsked, url: "u" });
      expect(draft).not.toMatch(/[!—–]/);
    }
  });
});

describe("firstNameOf", () => {
  it("takes the first word of a display name, else the handle", () => {
    expect(firstNameOf("Maya Chen", "@mayawrites")).toBe("Maya");
    expect(firstNameOf("", "@mayawrites")).toBe("@mayawrites");
    expect(firstNameOf(null, null)).toBe("");
  });
});
