// In-memory table store for demo mode. One store per process, held on
// globalThis: Next dev compiles routes into separate bundles and hot-reloads
// modules, so a plain module-level singleton would give each route its own
// copy and writes would "disappear" between requests. Never use instanceof
// on the store for the same reason (bundle copies have distinct classes).
import { isDemoStrict } from "./flags";

export type Row = Record<string, unknown>;
export type FixtureSet = Record<string, Row[]>;
/** Copies a write into the Drizzle side's database (PGlite), so both halves of the demo agree. */
export type WriteMirror = (table: string, rows: Row[], deleted: boolean) => Promise<void>;

const GLOBAL_KEY = "__dlogosDemoStore";

// Fixtures are plain JSON, so a JSON round-trip is a complete deep clone.
function deepClone(rows: Row[]): Row[] {
  return JSON.parse(JSON.stringify(rows)) as Row[];
}

export class DemoStore {
  private tables = new Map<string, Row[]>();
  private fixtures: FixtureSet = {};
  private warned = new Set<string>();
  private seededOnce = false;
  private mirror: WriteMirror | null = null;

  /** Load fixtures and reset to them. Keeps the fixture set for later reset(). */
  seed(fixtures: FixtureSet): void {
    this.fixtures = fixtures;
    this.seededOnce = true;
    this.reset();
  }

  /** True after the first seed(). The app seam boot-seeds exactly once per process. */
  isSeeded(): boolean {
    return this.seededOnce;
  }

  /** Restore every table to its fixture baseline. The agent's "new game" button. */
  reset(): void {
    this.tables.clear();
    for (const [name, rows] of Object.entries(this.fixtures)) {
      this.tables.set(name, deepClone(rows));
    }
  }

  /** Set by the app seam (`appClient.ts`): every write is copied to PGlite (demo-mode playbook). */
  setWriteMirror(mirror: WriteMirror | null): void {
    this.mirror = mirror;
  }

  /** Resolves once the write is copied; a row PGlite rejects is reported, never thrown. */
  mirrorWrite(table: string, rows: Row[], deleted: boolean): Promise<void> {
    if (!this.mirror || rows.length === 0) return Promise.resolve();
    return this.mirror(table, rows, deleted).catch((e: unknown) => {
      console.warn(`[demo] write to "${table}" not copied to PGlite: ${String(e).slice(0, 160)}`);
    });
  }

  hasTable(name: string): boolean {
    return this.tables.has(name);
  }

  /**
   * Live row array for a table (mutations persist). Un-fixtured table:
   * warn once + auto-create empty in loose mode, throw in DEMO_STRICT.
   * Auto-create (not a fresh [] per call) so a write to a table nobody
   * fixtured still sticks and the demo stays coherent.
   */
  table(name: string): Row[] {
    let rows = this.tables.get(name);
    if (rows === undefined) {
      this.reportMissing(name);
      rows = [];
      this.tables.set(name, rows);
    }
    return rows;
  }

  /** Replace a table's rows wholesale (delete implementation uses this). */
  replaceTable(name: string, rows: Row[]): void {
    this.tables.set(name, rows);
  }

  /** Deep copy of a table for test assertions; never hands out live refs. */
  snapshot(name: string): Row[] {
    return deepClone(this.tables.get(name) ?? []);
  }

  private reportMissing(name: string): void {
    if (isDemoStrict()) {
      throw new Error(
        `[demo] un-fixtured table "${name}". Add mocks/demo/fixtures/${name}.json ` +
          "or register it in OUT_OF_DEMO_SCOPE.ts with a reason.",
      );
    }
    if (!this.warned.has(name)) {
      this.warned.add(name);
      console.warn(`[demo] un-fixtured table: ${name} (serving empty)`);
    }
  }
}

/** Process-wide store singleton, shared across Next's per-route bundles. */
export function getDemoStore(): DemoStore {
  const g = globalThis as Record<string, unknown>;
  if (!g[GLOBAL_KEY]) g[GLOBAL_KEY] = new DemoStore();
  return g[GLOBAL_KEY] as DemoStore;
}
