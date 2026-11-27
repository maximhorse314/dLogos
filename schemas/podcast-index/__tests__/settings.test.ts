// schemas/podcast-index/__tests__/settings.test.ts
import {
  DISABLED_PODCAST_INDEX_SETTINGS,
  detectionActive,
  laneBudgetUsd,
  laneEnabled,
  parsePodcastIndexSettings,
  websubActive,
} from "../settings";

const valid = {
  enabled: true,
  detection: { enabled: true, maxChecksPerMinute: 120, batchSize: 10, websub: true },
};

describe("parsePodcastIndexSettings", () => {
  it("parses a JSON string (app_configs.value is TEXT)", () => {
    expect(parsePodcastIndexSettings(JSON.stringify(valid))).toEqual(valid);
  });

  it("ignores keys later phases add", () => {
    expect(parsePodcastIndexSettings({ ...valid, speakers: { enabled: true } })).toEqual(valid);
  });

  it.each([
    ["missing", undefined],
    ["unparseable", "{not json"],
    ["wrong type", { enabled: "yes" }],
    ["out of range", { ...valid, detection: { ...valid.detection, batchSize: 0 } }],
  ])("fails closed when %s", (_label, raw) => {
    expect(parsePodcastIndexSettings(raw)).toEqual(DISABLED_PODCAST_INDEX_SETTINGS);
  });
});

describe("activity switches", () => {
  it("needs both the master switch and the detection switch", () => {
    expect(detectionActive(valid)).toBe(true);
    expect(detectionActive({ ...valid, enabled: false })).toBe(false);
    expect(detectionActive({ ...valid, detection: { ...valid.detection, enabled: false } })).toBe(false);
  });

  it("websub also needs detection on", () => {
    expect(websubActive(valid)).toBe(true);
    expect(websubActive({ ...valid, detection: { ...valid.detection, enabled: false } })).toBe(false);
  });
});

const transcription = {
  enabled: true,
  vendor: "deepgram" as const,
  model: "nova-3",
  keyterms: true,
  concurrency: 4,
  dailyBudgetUsd: 16,
  onDemandDailyBudgetUsd: 10,
  backfillEnabled: false,
  backfillDailyBudgetUsd: 120,
  ratesUsdPerMin: { deepgram: 0.0043, deepgramKeyterms: 0.0013 },
};

describe("transcription settings", () => {
  it("parses a valid transcription section", () => {
    expect(parsePodcastIndexSettings({ ...valid, transcription }).transcription).toEqual(transcription);
  });

  it("a broken transcription section turns transcription off and leaves detection on", () => {
    const s = parsePodcastIndexSettings({ ...valid, transcription: { enabled: true } });
    expect(s.transcription).toBeUndefined();
    expect(detectionActive(s)).toBe(true);
  });

  it("on_demand runs with transcription enabled even when the index master switch is off", () => {
    const s = parsePodcastIndexSettings({ ...valid, enabled: false, transcription });
    expect(laneEnabled(s, "on_demand")).toBe(true);
    expect(laneEnabled(s, "realtime")).toBe(false);
  });

  it("backfill needs backfillEnabled; nothing runs with transcription off", () => {
    const on = parsePodcastIndexSettings({ ...valid, transcription });
    expect(laneEnabled(on, "realtime")).toBe(true);
    expect(laneEnabled(on, "backfill")).toBe(false);
    const off = parsePodcastIndexSettings({ ...valid, transcription: { ...transcription, enabled: false } });
    expect(laneEnabled(off, "on_demand")).toBe(false);
    expect(laneEnabled(DISABLED_PODCAST_INDEX_SETTINGS, "on_demand")).toBe(false);
  });

  it("each lane has its own cap", () => {
    expect(laneBudgetUsd(transcription, "realtime")).toBe(16);
    expect(laneBudgetUsd(transcription, "on_demand")).toBe(10);
    expect(laneBudgetUsd(transcription, "backfill")).toBe(120);
  });
});
