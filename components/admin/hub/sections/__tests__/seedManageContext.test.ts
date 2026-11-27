// components/admin/hub/sections/__tests__/seedManageContext.test.ts
//
// Seed/Manage are Hub-native now (no longer gated by the pencil's HubToolHost —
// see AdminEditButton.toolGates.test.tsx's "never publishes seed/manage" case),
// so their availability gates live here instead, mirroring adminEditTools.ts's
// per-kind rules for a HubEntity.
import { seedAvailableFor, manageAvailableFor, modalContextFor } from "../seedManageContext";
import type { HubEntity } from "../../types";

const PODCAST: HubEntity = {
  kind: "podcast",
  key: "p1",
  name: "JRE",
  href: "https://dlogos.xyz/podcasts/jre",
  podcast: { id: "p1", slug: "jre", name: "JRE", imageUrl: null },
};

const SPEAKER_FULL: HubEntity = {
  kind: "speaker",
  key: "s1",
  name: "Michael Saylor",
  href: "https://dlogos.xyz/u/michael-saylor",
  speaker: { id: "s1", slug: "michael-saylor", name: "Michael Saylor", xHandle: "@saylor", imageUrl: null },
};

const SPEAKER_NO_HANDLE: HubEntity = {
  ...SPEAKER_FULL,
  speaker: { ...SPEAKER_FULL.speaker!, xHandle: null },
};

const NOMINATION_FULL: HubEntity = {
  kind: "nomination",
  key: "p1:s1",
  name: "Michael Saylor on JRE",
  href: "https://dlogos.xyz/podcasts/jre/guests/michael-saylor",
  podcast: PODCAST.podcast,
  speaker: SPEAKER_FULL.speaker,
};

// An X-less nominee: a profile id and slug, no handle.
const NOMINATION_X_LESS: HubEntity = {
  ...NOMINATION_FULL,
  key: "p1:s2",
  speaker: { id: "s2", slug: "jamie-lee", name: "Jamie Lee", xHandle: null, imageUrl: null },
};

describe("seedAvailableFor / manageAvailableFor", () => {
  it("podcast: both available", () => {
    expect(seedAvailableFor(PODCAST)).toBe(true);
    expect(manageAvailableFor(PODCAST)).toBe(true);
  });

  it("speaker: both need id + handle", () => {
    expect(seedAvailableFor(SPEAKER_FULL)).toBe(true);
    expect(manageAvailableFor(SPEAKER_FULL)).toBe(true);
    expect(seedAvailableFor(SPEAKER_NO_HANDLE)).toBe(false);
    expect(manageAvailableFor(SPEAKER_NO_HANDLE)).toBe(false);
  });

  it("nomination, fully wired: both available", () => {
    expect(seedAvailableFor(NOMINATION_FULL)).toBe(true);
    expect(manageAvailableFor(NOMINATION_FULL)).toBe(true);
  });

  // Manage's nomination reads name the nominee by profile slug / id, so an X-less
  // nominee manages like any other.
  it("nomination, X-less nominee: can seed and manage", () => {
    expect(seedAvailableFor(NOMINATION_X_LESS)).toBe(true);
    expect(manageAvailableFor(NOMINATION_X_LESS)).toBe(true);
  });

  // With neither, the reads would have nothing to filter by — and those endpoints
  // treat a missing filter as none, returning other nominees' rows.
  it("nomination with no slug and no handle: cannot manage", () => {
    const bare: HubEntity = { ...NOMINATION_X_LESS, speaker: { ...NOMINATION_X_LESS.speaker!, slug: "" } };
    expect(manageAvailableFor(bare)).toBe(false);
  });
});

describe("modalContextFor", () => {
  it("maps a podcast entity", () => {
    expect(modalContextFor(PODCAST)).toEqual({
      surface: "podcast",
      context: { podcast_id: "p1", podcast_name: "JRE", podcast_slug: "jre" },
    });
  });

  it("maps a nomination entity, x_handle passed through with its leading @", () => {
    expect(modalContextFor(NOMINATION_FULL)).toEqual({
      surface: "nomination",
      context: {
        podcast_id: "p1",
        podcast_name: "JRE",
        profile_id: "s1",
        profile_slug: "michael-saylor",
        x_handle: "@saylor",
        nominee_name: "Michael Saylor",
      },
    });
  });

  it("maps a speaker entity", () => {
    expect(modalContextFor(SPEAKER_FULL)).toEqual({
      surface: "speaker",
      context: {
        profile_id: "s1",
        profile_slug: "michael-saylor",
        speaker_name: "Michael Saylor",
        x_handle: "@saylor",
      },
    });
  });
});
