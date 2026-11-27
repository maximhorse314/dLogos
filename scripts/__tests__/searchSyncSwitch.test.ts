/** @jest-environment node */
import fs from "fs";
import path from "path";
import { SEARCH_SYNC_MODE_KEY, SyncStopped, allowsFull, allowsRun, parseSyncMode } from "../search-sync/switch.mjs";

describe("the search sync's switch (app_configs.search_sync_mode)", () => {
  test("a missing row is on; the three values as stored, any case", () => {
    expect(parseSyncMode(null)).toBe("on");
    expect(parseSyncMode(undefined)).toBe("on");
    expect(parseSyncMode("on")).toBe("on");
    expect(parseSyncMode(" Incremental ")).toBe("incremental");
    expect(parseSyncMode("OFF")).toBe("off");
  });

  test("an unknown value is off, so a typo never turns a full rebuild back on", () => {
    expect(parseSyncMode("of")).toBe("off");
    expect(parseSyncMode("")).toBe("off");
    expect(parseSyncMode("true")).toBe("off");
  });

  test("off stops every run; incremental allows runs but no full rebuild; on allows both", () => {
    expect([allowsRun("on"), allowsFull("on")]).toEqual([true, true]);
    expect([allowsRun("incremental"), allowsFull("incremental")]).toEqual([true, false]);
    expect([allowsRun("off"), allowsFull("off")]).toEqual([false, false]);
  });

  test("a stop is its own error, so the script exits 0 instead of reporting a failure", () => {
    expect(new SyncStopped("x")).toBeInstanceOf(Error);
    expect(new SyncStopped("x").name).toBe("SyncStopped");
  });

  test("the migration seeds the same key, off, without overwriting a value set by hand", () => {
    const dir = path.resolve(__dirname, "../../supabase/migrations");
    const file = fs.readdirSync(dir).find((f) => f.endsWith("_search_sync_mode_off.sql"));
    expect(file).toBeDefined();
    const sql = fs.readFileSync(path.join(dir, file!), "utf8");
    expect(sql).toContain(`VALUES ('${SEARCH_SYNC_MODE_KEY}', 'off')`);
    expect(sql).toContain("ON CONFLICT (key) DO NOTHING");
  });

  test("the script reads the switch at start, refuses a full rebuild, and re-checks during one", () => {
    const run = fs.readFileSync(path.resolve(__dirname, "../search-sync/run.mjs"), "utf8");
    expect(run).toMatch(/options\.syncMode = await readSyncMode\(\)/);
    expect(run.match(/mode === "full" && !allowsFull\(options\.syncMode\)/g)).toHaveLength(2);
    expect(run).toMatch(/for await \(const rows of createRowStream\(range\)\)[^]*?await assertFullAllowed\(\)/);
    expect(run).toMatch(/error instanceof SyncStopped/);
  });
});
