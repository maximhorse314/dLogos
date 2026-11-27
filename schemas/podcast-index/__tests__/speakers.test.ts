// schemas/podcast-index/__tests__/speakers.test.ts
import {
  APPEARANCE_ROLES,
  DEFAULT_SPEAKER_SETTINGS,
  IdentifyPickSchema,
  SPEAKER_ROLES,
  SpeakerNamingSchema,
  SpeakerTiebreakSchema,
  identifyDailyCap,
  parsePodcastIndexSettings,
  speakersLaneEnabled,
} from "../index";

const base = {
  enabled: true,
  detection: { enabled: true, maxChecksPerMinute: 120, batchSize: 10, websub: false },
};

describe("speaker vocabulary", () => {
  it("appearance roles are a subset of the roles", () => {
    expect(APPEARANCE_ROLES.every((r) => (SPEAKER_ROLES as readonly string[]).includes(r))).toBe(true);
    expect(APPEARANCE_ROLES).not.toContain("host");
  });
});

describe("prompt outputs", () => {
  it("accepts a naming reply with a candidate key, a free name and an unnamed label", () => {
    const ok = SpeakerNamingSchema.safeParse({
      speakers: [
        { label: "S0", candidate_key: "c1", name: null, role: "host", confidence: 0.9, descriptor: "", evidence: "I'm Joe Rogan" },
        { label: "S1", candidate_key: null, name: "Dan McClellan", role: "guest", confidence: 0.8, descriptor: "Bible scholar", evidence: "with Dan McClellan" },
        { label: "S2", candidate_key: null, name: null, role: "unknown", confidence: 0, descriptor: "", evidence: "" },
      ],
    });
    expect(ok.success).toBe(true);
  });

  it("rejects a role outside the closed set", () => {
    const bad = SpeakerNamingSchema.safeParse({
      speakers: [{ label: "S0", candidate_key: null, name: "Joe", role: "cohost", confidence: 1, descriptor: "", evidence: "" }],
    });
    expect(bad.success).toBe(false);
  });

  it("a tiebreak answers A, B or null", () => {
    expect(SpeakerTiebreakSchema.safeParse({ choice: "B", reason: "bio fits" }).success).toBe(true);
    expect(SpeakerTiebreakSchema.safeParse({ choice: null, reason: "neither" }).success).toBe(true);
    expect(SpeakerTiebreakSchema.safeParse({ choice: "C", reason: "" }).success).toBe(false);
  });

  it("an identification pick carries a key and a phrase, or a null key", () => {
    expect(IdentifyPickSchema.safeParse({ key: "p2", phrase: "former CIA officer" }).success).toBe(true);
    expect(IdentifyPickSchema.safeParse({ key: null, phrase: "" }).success).toBe(true);
  });
});

describe("speakers settings", () => {
  it("parses a speakers section", () => {
    expect(parsePodcastIndexSettings({ ...base, speakers: DEFAULT_SPEAKER_SETTINGS }).speakers).toEqual(DEFAULT_SPEAKER_SETTINGS);
  });

  it("a broken speakers section turns speakers off and keeps detection on", () => {
    const s = parsePodcastIndexSettings({ ...base, speakers: { enabled: "yes" } });
    expect(s.speakers).toBeUndefined();
    expect(s.detection.enabled).toBe(true);
  });

  it("on_demand runs with the index off; realtime and backfill need the index on", () => {
    const off = parsePodcastIndexSettings({ ...base, enabled: false, speakers: DEFAULT_SPEAKER_SETTINGS });
    expect(speakersLaneEnabled(off, "on_demand")).toBe(true);
    expect(speakersLaneEnabled(off, "realtime")).toBe(false);
    expect(speakersLaneEnabled(off, "backfill")).toBe(false);
    const on = parsePodcastIndexSettings({ ...base, speakers: DEFAULT_SPEAKER_SETTINGS });
    expect(speakersLaneEnabled(on, "realtime")).toBe(true);
    expect(speakersLaneEnabled(parsePodcastIndexSettings(base), "on_demand")).toBe(false);
  });

  it("backfill identifications have their own cap", () => {
    expect(identifyDailyCap(DEFAULT_SPEAKER_SETTINGS, "backfill")).toBe(150);
    expect(identifyDailyCap(DEFAULT_SPEAKER_SETTINGS, "realtime")).toBe(60);
    expect(identifyDailyCap(DEFAULT_SPEAKER_SETTINGS, "on_demand")).toBe(60);
  });

  it("ships with creation on from the appearance floor (every named guest is linked or created) and the spec's link bar (the migration seeds the same values)", () => {
    expect(DEFAULT_SPEAKER_SETTINGS.creation.enabled).toBe(true);
    expect(DEFAULT_SPEAKER_SETTINGS.creation.minSpeakingMs).toBe(120_000);
    expect(DEFAULT_SPEAKER_SETTINGS.linkThreshold).toBe(0.85);
    expect(DEFAULT_SPEAKER_SETTINGS.linkMargin).toBe(0.15);
  });
});
