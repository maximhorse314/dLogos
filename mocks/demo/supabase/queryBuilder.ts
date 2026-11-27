// Generic postgrest-js fake over the demo store. The one-time cost that makes
// every direct .from() table op in the app work for free in demo mode.
//
// Semantics mirrored from postgrest-js where routes depend on them:
//   - builders are thenables; awaiting resolves { data, error, count, status }
//   - single() with 0 or >1 rows returns error code PGRST116 (routes branch on it)
//   - maybeSingle() with 0 rows returns data null, no error
//   - select("*", { count: "exact", head: true }) returns count only
//   - .select() AFTER insert/update/upsert/delete = "returning" mode
// Anything not implemented throws loudly via the Proxy (fail-closed), never
// silently no-ops.
import type { DemoStore, Row } from "../store";
import { demoIo } from "./io";
import type { RelationsMap } from "./relations";

export interface DemoError {
  message: string;
  code: string;
  details?: string;
}

export interface DemoResponse<T = unknown> {
  data: T | null;
  error: DemoError | null;
  count: number | null;
  status: number;
  statusText: string;
}

// Props that test runners / util.inspect probe on arbitrary objects. Returning
// undefined for these instead of throwing keeps jest matchers and console.log
// from tripping the fail-closed Proxy.
export const SAFE_PROBES = new Set([
  "$$typeof",
  "asymmetricMatch",
  "nodeType",
  "toJSON",
  "inspect",
]);

// ---------------------------------------------------------------------------
// value helpers
// ---------------------------------------------------------------------------

// Postgrest coerces query params to column types ("5" matches 5, "true"
// matches true). String-compare fallback approximates that.
function valEq(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a == null || b == null) return false;
  return String(a) === String(b);
}

// jsonb `@>` (postgrest `cs`): every key of an object, every element of an array, contained;
// scalars are equal as JSON (true is not "true").
function jsonContains(a: unknown, b: unknown): boolean {
  if (Array.isArray(b)) return Array.isArray(a) && b.every((item) => a.some((have) => jsonContains(have, item)));
  if (b !== null && typeof b === "object") {
    return a !== null && typeof a === "object" && !Array.isArray(a) && Object.entries(b).every(([key, value]) => jsonContains((a as Row)[key], value));
  }
  return a === b;
}

// Numeric compare when both sides are numeric, else string compare
// (ISO timestamps order correctly as strings).
function cmp(a: unknown, b: unknown): number {
  if (typeof a === "number" && typeof b === "number") return a < b ? -1 : a > b ? 1 : 0;
  const as = String(a);
  const bs = String(b);
  const an = Number(as);
  const bn = Number(bs);
  if (as.trim() !== "" && bs.trim() !== "" && !Number.isNaN(an) && !Number.isNaN(bn)) {
    return an < bn ? -1 : an > bn ? 1 : 0;
  }
  return as < bs ? -1 : as > bs ? 1 : 0;
}

// PostgREST in.(...) value list: comma-separated, each value optionally
// double-quoted with "" as the escape for an embedded quote (inList() in
// lib/nomination/nominationActivity.ts writes exactly this shape).
function parseInList(raw: string): string[] {
  const trimmed = raw.trim();
  const inner = trimmed.startsWith("(") && trimmed.endsWith(")") ? trimmed.slice(1, -1) : trimmed;
  if (inner.trim() === "") return [];
  const out: string[] = [];
  let i = 0;
  while (i < inner.length) {
    if (inner[i] === "\"") {
      let j = i + 1;
      let val = "";
      while (j < inner.length) {
        if (inner[j] === "\"" && inner[j + 1] === "\"") {
          val += "\"";
          j += 2;
        } else if (inner[j] === "\"") {
          break;
        } else {
          val += inner[j];
          j++;
        }
      }
      out.push(val);
      i = j + 2; // skip closing quote + following comma
    } else {
      const next = inner.indexOf(",", i);
      const end = next === -1 ? inner.length : next;
      out.push(inner.slice(i, end));
      i = end + 1;
    }
  }
  return out;
}

// SQL LIKE pattern -> regex: % = any run, _ = any single char, \ escapes the next character
// (Postgres' default escape), case-insensitive for ilike.
function likeToRegex(pattern: string, caseInsensitive: boolean): RegExp {
  const literal = (ch: string) => ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  let source = "";
  for (let i = 0; i < pattern.length; i++) {
    const ch = pattern[i];
    if (ch === "\\" && i + 1 < pattern.length) source += literal(pattern[++i]);
    else if (ch === "%") source += ".*";
    else if (ch === "_") source += ".";
    else source += literal(ch);
  }
  return new RegExp("^" + source + "$", caseInsensitive ? "i" : "");
}

function makeId(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  // jsdom without webcrypto: good-enough v4 shape (generated ids round-trip
  // through zod .uuid() validation in API routes, so the format matters)
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    const v = ch === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

// ---------------------------------------------------------------------------
// select-string parsing
// ---------------------------------------------------------------------------

type SelectSeg =
  | { kind: "star" }
  | { kind: "col"; name: string; alias: string }
  | { kind: "embed"; alias: string; table: string; fkHint: string | null; inner: string };

// Split on commas at paren depth 0 (embed segments contain commas).
function splitTopLevel(s: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of s) {
    if (ch === "(") depth++;
    else if (ch === ")") depth--;
    if (ch === "," && depth === 0) {
      parts.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  parts.push(cur);
  return parts.map((p) => p.trim()).filter(Boolean);
}

function parseSelect(selectStr: string): SelectSeg[] {
  return splitTopLevel(selectStr).map((seg): SelectSeg => {
    if (seg === "*") return { kind: "star" };
    if (seg.includes("(")) {
      // alias:table!fkHint(inner) with alias and hint optional. Real call
      // sites put whitespace/newlines before the paren ("table!fk (\n...")
      // so the regex tolerates \s* at both joints.
      const m = seg.match(/^(?:([\w$]+)\s*:\s*)?([\w$]+)(?:!([\w$]+))?\s*\(([\s\S]*)\)$/);
      if (!m) throw new Error(`[demo] unparsed select segment: "${seg}"`);
      const [, alias, table, fkHint, inner] = m;
      // Nested embeds recurse naturally: projectRow -> resolveEmbed ->
      // projectRow, and splitTopLevel is paren-depth aware, so inner "(" is
      // just another level, not an error.
      return { kind: "embed", alias: alias || table, table, fkHint: fkHint || null, inner };
    }
    if (seg.includes(":")) {
      const [alias, name] = seg.split(":").map((p) => p.trim());
      if (!/^[\w$]+$/.test(alias) || !/^[\w$]+$/.test(name)) {
        throw new Error(`[demo] unparsed select segment: "${seg}"`);
      }
      return { kind: "col", name, alias };
    }
    if (/^[\w$]+$/.test(seg)) return { kind: "col", name: seg, alias: seg };
    throw new Error(`[demo] unparsed select segment: "${seg}"`);
  });
}

// ---------------------------------------------------------------------------
// projection + embeds
// ---------------------------------------------------------------------------

function projectRow(
  row: Row,
  segs: SelectSeg[],
  table: string,
  relations: RelationsMap,
  store: DemoStore,
): Row {
  const out: Row = {};
  for (const seg of segs) {
    if (seg.kind === "star") {
      Object.assign(out, row);
    } else if (seg.kind === "col") {
      out[seg.alias] = row[seg.name];
    } else {
      out[seg.alias] = resolveEmbed(row, seg, table, relations, store);
    }
  }
  return out;
}

// Postgrest also accepts the FK CONSTRAINT name as a hint
// ("profiles!nomination_signatures_signer_id_fkey"). Standard naming is
// <table>_<column>_fkey - map it back to the column.
function hintToColumn(hint: string, table: string, rel: Record<string, unknown>): string | null {
  if (rel[hint]) return hint; // plain column-name hint
  const m = hint.match(new RegExp(`^${table}_(.+)_fkey$`));
  if (m && rel[m[1]]) return m[1];
  return null;
}

function resolveEmbed(
  row: Row,
  seg: Extract<SelectSeg, { kind: "embed" }>,
  table: string,
  relations: RelationsMap,
  store: DemoStore,
): unknown {
  // empty inner "()" -> all columns
  const innerSegs = seg.inner.trim() ? parseSelect(seg.inner) : parseSelect("*");
  const rel = relations[table] ?? {};

  // Postgrest also allows embedding by the FK COLUMN name directly
  // ("profile_id(...)"): forward through that column to its target table.
  const byColumn = rel[seg.table];
  if (byColumn) {
    const match = store
      .table(byColumn.references)
      .find((t) => valEq(t[byColumn.column], row[seg.table]));
    return match ? projectRow(match, innerSegs, byColumn.references, relations, store) : null;
  }

  // forward (to-one): an FK on THIS table pointing at the embed target
  let forward = Object.entries(rel).filter(([, fk]) => fk.references === seg.table);
  if (seg.fkHint) {
    const col = hintToColumn(seg.fkHint, table, rel);
    const hinted = col ? rel[col] : undefined;
    forward = col && hinted && hinted.references === seg.table ? [[col, hinted]] : [];
  }
  if (forward.length > 1) {
    throw new Error(
      `[demo] ambiguous embed "${seg.table}" from "${table}" ` +
        `(FKs: ${forward.map(([c]) => c).join(", ")}). Use the !fk hint like postgrest.`,
    );
  }
  if (forward.length === 1) {
    const [fkCol, fk] = forward[0];
    const match = store.table(seg.table).find((t) => valEq(t[fk.column], row[fkCol]));
    return match ? projectRow(match, innerSegs, seg.table, relations, store) : null;
  }

  // reverse (to-many): an FK on the TARGET table pointing back at this table
  const targetRel = relations[seg.table] ?? {};
  let reverse = Object.entries(targetRel).filter(([, fk]) => fk.references === table);
  if (seg.fkHint) {
    const col = hintToColumn(seg.fkHint, seg.table, targetRel);
    const hinted = col ? targetRel[col] : undefined;
    reverse = col && hinted && hinted.references === table ? [[col, hinted]] : [];
  }
  if (reverse.length > 1) {
    throw new Error(
      `[demo] ambiguous reverse embed "${seg.table}" from "${table}". Use the !fk hint.`,
    );
  }
  if (reverse.length === 1) {
    const [fkCol, fk] = reverse[0];
    return store
      .table(seg.table)
      .filter((t) => valEq(t[fkCol], row[fk.column]))
      .map((t) => projectRow(t, innerSegs, seg.table, relations, store));
  }

  throw new Error(
    `[demo] no relation between "${table}" and "${seg.table}". ` +
      "Add the FK to mocks/demo/supabase/relations.ts.",
  );
}

// ---------------------------------------------------------------------------
// the builder
// ---------------------------------------------------------------------------

type Op = "select" | "insert" | "update" | "upsert" | "delete";
type Predicate = (row: Row) => boolean;

export class DemoQueryBuilder {
  private op: Op = "select";
  private opSet = false;
  private selectStr = "*";
  private returning = false;
  private countMode: "exact" | "planned" | "estimated" | null = null;
  private headMode = false;
  private predicates: Predicate[] = [];
  private orderBys: Array<{ col: string; ascending: boolean }> = [];
  private rangeFrom: number | null = null;
  private rangeTo: number | null = null;
  private limitN: number | null = null;
  private singleMode: "single" | "maybeSingle" | null = null;
  private throwOnErr = false;
  private writeRows: Row[] = [];
  private updateValues: Row = {};
  private conflictCols: string[] | null = null;
  // Memoized result: a builder executes exactly once even if awaited twice,
  // so a double-await can never double-insert.
  private result: DemoResponse | null = null;
  /** The rows a write touched, and their copy into PGlite (the store's write mirror). */
  private written: { rows: Row[]; deleted: boolean } = { rows: [], deleted: false };
  private mirrored: Promise<void> = Promise.resolve();

  constructor(
    private readonly store: DemoStore,
    private readonly tableName: string,
    private readonly relations: RelationsMap,
  ) {}

  // -- op selection ---------------------------------------------------------

  select(
    cols?: string,
    opts?: { count?: "exact" | "planned" | "estimated"; head?: boolean },
  ): this {
    if (!this.opSet) {
      this.op = "select";
      this.opSet = true;
      this.selectStr = cols ?? "*";
    } else {
      // .select() after a write = returning mode
      this.returning = true;
      this.selectStr = cols ?? "*";
    }
    if (opts?.count) this.countMode = opts.count;
    if (opts?.head) this.headMode = true;
    return this;
  }

  insert(rows: Row | Row[]): this {
    this.op = "insert";
    this.opSet = true;
    this.writeRows = Array.isArray(rows) ? rows : [rows];
    return this;
  }

  upsert(rows: Row | Row[], opts?: { onConflict?: string }): this {
    this.op = "upsert";
    this.opSet = true;
    this.writeRows = Array.isArray(rows) ? rows : [rows];
    this.conflictCols = opts?.onConflict
      ? opts.onConflict.split(",").map((s) => s.trim())
      : ["id"];
    return this;
  }

  update(values: Row): this {
    this.op = "update";
    this.opSet = true;
    this.updateValues = values;
    return this;
  }

  delete(): this {
    this.op = "delete";
    this.opSet = true;
    return this;
  }

  // -- filters --------------------------------------------------------------

  eq(col: string, val: unknown): this {
    this.predicates.push((r) => valEq(r[col], val));
    return this;
  }

  neq(col: string, val: unknown): this {
    this.predicates.push((r) => !valEq(r[col], val));
    return this;
  }

  in(col: string, vals: unknown[]): this {
    this.predicates.push((r) => vals.some((v) => valEq(r[col], v)));
    return this;
  }

  is(col: string, val: unknown): this {
    this.predicates.push((r) => (val === null ? r[col] == null : r[col] === val));
    return this;
  }

  gt(col: string, val: unknown): this {
    this.predicates.push((r) => r[col] != null && cmp(r[col], val) > 0);
    return this;
  }

  gte(col: string, val: unknown): this {
    this.predicates.push((r) => r[col] != null && cmp(r[col], val) >= 0);
    return this;
  }

  lt(col: string, val: unknown): this {
    this.predicates.push((r) => r[col] != null && cmp(r[col], val) < 0);
    return this;
  }

  lte(col: string, val: unknown): this {
    this.predicates.push((r) => r[col] != null && cmp(r[col], val) <= 0);
    return this;
  }

  like(col: string, pattern: string): this {
    const re = likeToRegex(pattern, false);
    this.predicates.push((r) => r[col] != null && re.test(String(r[col])));
    return this;
  }

  ilike(col: string, pattern: string): this {
    const re = likeToRegex(pattern, true);
    this.predicates.push((r) => r[col] != null && re.test(String(r[col])));
    return this;
  }

  /** not("col","is",null), not("col","eq",v), not("col","in","(a,b,c)"|[...]) — the forms the app uses. */
  not(col: string, op: string, val: unknown): this {
    if (op === "is") {
      this.predicates.push((r) => (val === null ? r[col] != null : r[col] !== val));
    } else if (op === "eq") {
      this.predicates.push((r) => !valEq(r[col], val));
    } else if (op === "in") {
      // postgrest passes "(a,b,c)"; also accept a plain array.
      const list = Array.isArray(val)
        ? val
        : String(val).replace(/^\(|\)$/g, "").split(",").map((s) => s.trim()).filter(Boolean);
      this.predicates.push((r) => !list.some((v) => valEq(r[col], v)));
    } else {
      throw new Error(`[demo] not("${op}") not supported - extend the builder if the app needs it`);
    }
    return this;
  }

  /** contains("page_config", { hidden: true }): jsonb containment, as postgrest's `cs`. */
  contains(col: string, val: unknown): this {
    this.predicates.push((r) => jsonContains(r[col], val));
    return this;
  }

  match(query: Row): this {
    for (const [col, val] of Object.entries(query)) this.eq(col, val);
    return this;
  }

  /**
   * or("col.eq.v,col2.ilike.%v%,col3.in.(\"a\",\"b\")"): eq/ilike/is/in
   * segments, no nested and() (that throws; extend if the app needs it).
   * Top-level commas split segments; an in.(...) list's own commas (inside
   * its parens) are not top-level and must not split there too, which is
   * why this can't just be expr.split(",").
   */
  or(expr: string): this {
    const segments = splitTopLevel(expr);
    const preds = segments.map((raw): Predicate => {
      const seg = raw.trim();
      if (/^(and|or)\(/.test(seg)) {
        throw new Error(`[demo] nested or() not supported: "${seg}"`);
      }
      const m = seg.match(/^([\w$]+)\.(eq|neq|ilike|is|in)\.([\s\S]*)$/);
      if (!m) throw new Error(`[demo] unparsed or() segment: "${raw}"`);
      const [, col, op, valRaw] = m;
      if (op === "in") {
        const vals = parseInList(valRaw);
        return (r) => vals.some((v) => valEq(r[col], v));
      }
      const val = valRaw === "null" ? null : valRaw;
      if (op === "eq") return (r) => valEq(r[col], val);
      // SQL `<>`: a NULL column matches neither eq nor neq.
      if (op === "neq") return (r) => r[col] != null && !valEq(r[col], val);
      if (op === "ilike") {
        const re = likeToRegex(String(val), true);
        return (r) => r[col] != null && re.test(String(r[col]));
      }
      return (r) => (val === null ? r[col] == null : valEq(r[col], val));
    });
    this.predicates.push((r) => preds.some((p) => p(r)));
    return this;
  }

  // -- modifiers ------------------------------------------------------------

  order(col: string, opts?: { ascending?: boolean }): this {
    this.orderBys.push({ col, ascending: opts?.ascending ?? true });
    return this;
  }

  range(from: number, to: number): this {
    this.rangeFrom = from;
    this.rangeTo = to;
    return this;
  }

  limit(n: number): this {
    this.limitN = n;
    return this;
  }

  single(): this {
    this.singleMode = "single";
    return this;
  }

  maybeSingle(): this {
    this.singleMode = "maybeSingle";
    return this;
  }

  throwOnError(): this {
    this.throwOnErr = true;
    return this;
  }

  /** No-op: demo queries are synchronous, there is nothing to abort. */
  abortSignal(_signal: unknown): this {
    return this;
  }

  // -- execution ------------------------------------------------------------

  then<TResult1 = DemoResponse, TResult2 = never>(
    onfulfilled?: ((value: DemoResponse) => TResult1 | PromiseLike<TResult1>) | null,
    onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
  ): Promise<TResult1 | TResult2> {
    if (process.env.NEXT_RUNTIME) return demoIo().then(() => this.settle()).then(onfulfilled, onrejected);
    return this.settle().then(onfulfilled, onrejected);
  }

  private settle(): Promise<DemoResponse> {
    try {
      if (!this.result) {
        this.result = this.execute();
        this.mirrored = this.store.mirrorWrite(this.tableName, this.written.rows, this.written.deleted);
      }
      const result = this.result;
      if (this.throwOnErr && result.error) return Promise.reject(new Error(result.error.message));
      return this.mirrored.then(() => result);
    } catch (e) {
      return Promise.reject(e);
    }
  }

  private execute(): DemoResponse {
    switch (this.op) {
      case "select":
        return this.execSelect();
      case "insert":
        return this.execInsert();
      case "upsert":
        return this.execUpsert();
      case "update":
        return this.execUpdate();
      case "delete":
        return this.execDelete();
    }
  }

  private matchedRows(): Row[] {
    return this.store.table(this.tableName).filter((r) => this.predicates.every((p) => p(r)));
  }

  private execSelect(): DemoResponse {
    const filtered = this.matchedRows();
    // count is of the full filtered set, before range/limit (postgrest semantics)
    const count = this.countMode ? filtered.length : null;
    if (this.headMode) {
      return { data: null, error: null, count, status: 200, statusText: "OK" };
    }
    let out = [...filtered];
    // Multi-key ordering: apply sorts in reverse with a stable sort so the
    // first .order() call has the highest precedence.
    for (const ob of [...this.orderBys].reverse()) {
      out.sort((a, b) => {
        const av = a[ob.col];
        const bv = b[ob.col];
        if (av == null && bv == null) return 0;
        if (av == null) return 1; // nulls last in both directions (approximation)
        if (bv == null) return -1;
        const c = cmp(av, bv);
        return ob.ascending ? c : -c;
      });
    }
    if (this.rangeFrom != null) {
      out = out.slice(this.rangeFrom, (this.rangeTo ?? out.length - 1) + 1);
    }
    if (this.limitN != null) out = out.slice(0, this.limitN);
    const segs = parseSelect(this.selectStr);
    const projected = out.map((r) => projectRow(r, segs, this.tableName, this.relations, this.store));
    return this.finishRows(projected, count, 200);
  }

  private withDefaults(row: Row): Row {
    const out: Row = { ...row };
    // A real insert payload crosses the wire as JSON, which drops `undefined`
    // keys entirely (the column then just gets its DB default/NULL). Rows
    // built in-process keep them, e.g. app/api/v2/auth's deep_login_email
    // passes `first_name: data.user.user_metadata?.first_name` verbatim,
    // undefined for the demo's plain-email OTP identity - which crashed
    // getStaticProps ("`first_name` cannot be serialized, use null") on the
    // very "your profile" page this fix (#469) sends new sign-ins to.
    for (const k of Object.keys(out)) {
      if (out[k] === undefined) delete out[k];
    }
    // Routes rely on DB defaults for these; tables without the columns just
    // carry harmless extra fields in demo.
    if (out.id === undefined) out.id = makeId();
    if (out.created_at === undefined) out.created_at = new Date().toISOString();
    if (this.tableName === "profiles" && !out.username) {
      out.username = this.generateUniqueUsername(out.x_handle as string | null, out.first_name as string | null, out.last_name as string | null);
    }
    return out;
  }

  // Mirrors the real update_profiles_username / generate_unique_username
  // trigger pair (supabase/migrations/20250723213657_*.sql): profiles.username
  // is DB-generated, never client-supplied, so a demo insert with no trigger
  // left every new profile (e.g. a fresh email sign-in) with username null -
  // which 404s the "your profile" link (Relay #469 / QA-14).
  private generateUniqueUsername(xHandle: string | null | undefined, firstName: string | null | undefined, lastName: string | null | undefined): string {
    let base: string;
    if (xHandle && xHandle.trim()) {
      base = xHandle.trim().replace(/^@/, "").toLowerCase();
    } else {
      const first = (firstName || "").trim();
      const last = (lastName || "").trim();
      base = first && last ? `${first}_${last}` : (first || last || "anonymous");
      base = base.toLowerCase().replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "") || "anonymous";
    }
    const existing = new Set(this.store.table("profiles").map((r) => r.username as string | undefined));
    if (!existing.has(base)) return base;
    let n = 1;
    while (existing.has(`${base}${n}`)) n++;
    return `${base}${n}`;
  }

  private execInsert(): DemoResponse {
    const table = this.store.table(this.tableName);
    const inserted = this.writeRows.map((r) => this.withDefaults(r));
    table.push(...inserted);
    this.written = { rows: inserted, deleted: false };
    return this.finishWrite(inserted, 201, "Created");
  }

  private execUpsert(): DemoResponse {
    const table = this.store.table(this.tableName);
    const cols = this.conflictCols ?? ["id"];
    const results: Row[] = [];
    for (const incoming of this.writeRows) {
      const existing = table.find((t) => cols.every((c) => valEq(t[c], incoming[c])));
      if (existing) {
        Object.assign(existing, incoming);
        results.push(existing);
      } else {
        const created = this.withDefaults(incoming);
        table.push(created);
        results.push(created);
      }
    }
    this.written = { rows: results, deleted: false };
    return this.finishWrite(results, 201, "Created");
  }

  private execUpdate(): DemoResponse {
    const matched = this.matchedRows();
    for (const row of matched) Object.assign(row, this.updateValues);
    this.written = { rows: matched, deleted: false };
    return this.finishWrite(matched, 200, "OK");
  }

  private execDelete(): DemoResponse {
    const rows = this.store.table(this.tableName);
    const removed = rows.filter((r) => this.predicates.every((p) => p(r)));
    this.store.replaceTable(
      this.tableName,
      rows.filter((r) => !removed.includes(r)),
    );
    this.written = { rows: removed, deleted: true };
    return this.finishWrite(removed, 204, "No Content");
  }

  private finishWrite(rows: Row[], status: number, statusText: string): DemoResponse {
    if (!this.returning) {
      return { data: null, error: null, count: null, status, statusText };
    }
    const segs = parseSelect(this.selectStr);
    const projected = rows.map((r) => projectRow(r, segs, this.tableName, this.relations, this.store));
    return this.finishRows(projected, null, status === 204 ? 200 : status);
  }

  private finishRows(rows: Row[], count: number | null, status: number): DemoResponse {
    if (this.singleMode === "single" || this.singleMode === "maybeSingle") {
      if (rows.length === 1) {
        return { data: rows[0], error: null, count, status, statusText: "OK" };
      }
      if (rows.length === 0 && this.singleMode === "maybeSingle") {
        return { data: null, error: null, count, status, statusText: "OK" };
      }
      return {
        data: null,
        error: {
          code: "PGRST116",
          message: `JSON object requested, multiple (or no) rows returned (got ${rows.length})`,
        },
        count,
        status: 406,
        statusText: "Not Acceptable",
      };
    }
    return { data: rows, error: null, count, status, statusText: "OK" };
  }
}

/**
 * Builder factory. The Proxy is the fail-closed layer: any postgrest method we
 * did not implement throws with a pointer here instead of silently no-oping.
 * Methods are bound to the proxy (receiver) so `return this` keeps the chain
 * inside the proxy.
 */
export function createDemoQueryBuilder(
  store: DemoStore,
  table: string,
  relations: RelationsMap,
): DemoQueryBuilder {
  const builder = new DemoQueryBuilder(store, table, relations);
  return new Proxy(builder, {
    get(target, prop, receiver) {
      if (typeof prop === "symbol") return Reflect.get(target, prop);
      if (prop in target) {
        const v = Reflect.get(target, prop);
        return typeof v === "function" ? v.bind(receiver) : v;
      }
      if (SAFE_PROBES.has(prop)) return undefined;
      throw new Error(
        `[demo] unmocked builder method: .${prop}() on "${table}". ` +
          "Implement it in mocks/demo/supabase/queryBuilder.ts.",
      );
    },
  }) as DemoQueryBuilder;
}
