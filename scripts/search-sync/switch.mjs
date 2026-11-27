// The search sync's switch: `app_configs.search_sync_mode`, flipped in the SQL editor to stop the
// sync's table reads without touching the machine that runs it (the 2026-10-29 incident: a full
// `podcasts` rebuild read 2.8M rows from a saturated disk).
//   on          every mode runs (a missing row too)
//   incremental changed rows only: a full rebuild, asked for or fallen back to, is refused
//   off         every run exits at once
// An unknown value is `off`: a typo must not turn a full rebuild back on.

export const SEARCH_SYNC_MODE_KEY = "search_sync_mode";

/** The switch's mode for a stored value (`null` when the row is missing). */
export function parseSyncMode(value) {
  if (value === null || value === undefined) return "on";
  const mode = String(value).trim().toLowerCase();
  return mode === "on" || mode === "incremental" || mode === "off" ? mode : "off";
}

/** Whether a run may start at all. */
export const allowsRun = (syncMode) => syncMode !== "off";

/** Whether a full rebuild (a whole-table read) may run or keep running. */
export const allowsFull = (syncMode) => syncMode === "on";

/** A run the switch stopped: logged and exited with 0, never reported as a failure. */
export class SyncStopped extends Error {
  constructor(message) {
    super(message);
    this.name = "SyncStopped";
  }
}
