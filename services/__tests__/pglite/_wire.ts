// A PGlite database on a local TCP port, so the live client (node-postgres, `db/client.ts`) can be
// tested against real SQL over the real wire protocol: each frontend message is handed to
// PGlite's protocol handler in order and its answer written back.
//
// PGlite is ONE session, so the server runs one connection's work at a time: a connection holds
// the session from its statement's first message to the ReadyForQuery that ends it, and through a
// whole transaction (until ReadyForQuery says idle again). Without that, two pooled connections'
// extended-protocol messages interleave (one's Bind runs the other's unnamed Parse) and a statement
// lands inside another connection's transaction.
//
// `latencyMs` is each statement's round trip (its answers return that long after it arrived, all
// at once, so statements in flight together answer together; `latencyFor(sql)` overrides it per
// statement, to make one read slower than another); `record(work)` lists each
// statement `work` sends with its send and complete times and counts its waves (`assignWaves`).
import { createServer, type Socket } from "node:net";
import { performance } from "node:perf_hooks";
import type { PGlite } from "@electric-sql/pglite";

const SSL_REQUEST = 80877103;

/** The transaction status a backend answer ends on (its last ReadyForQuery: I idle, T in a transaction, E failed one), if any. */
function readyStatus(answer: Uint8Array): string | null {
  const n = answer.length;
  return n >= 6 && answer[n - 6] === 0x5a && answer[n - 2] === 5 ? String.fromCharCode(answer[n - 1]) : null;
}

/** The SQL a Query ('Q') or Parse ('P': a statement name, then the SQL) message carries. */
function sqlOf(message: Uint8Array): string | null {
  const type = String.fromCharCode(message[0]);
  if (type !== "Q" && type !== "P") return null;
  const start = type === "P" ? message.indexOf(0, 5) + 1 : 5;
  const end = message.indexOf(0, start);
  return Buffer.from(message.subarray(start, end < 0 ? message.length : end)).toString("utf8");
}

/** One round trip a client made: a simple query, or an extended-protocol flight up to its Sync. */
export interface WireStatement {
  /** The server's connection number (1, 2, …, in accept order). */
  connection: number;
  sql: string;
  /** ms (`performance.now()`) when its first message reached the server; a connection's first statement: when its startup did. */
  sentAt: number;
  /** ms when the answer that ends it (its ReadyForQuery) was written back. */
  doneAt: number;
  /** Its wave, from 1 (`assignWaves`). */
  wave: number;
}

export interface WaveReport {
  statements: WireStatement[];
  /** Sequential round trips on the critical path: the longest chain of statements each sent after the one before it completed. */
  waves: number;
  /** Statements per wave: `perWave[0]` is wave 1. */
  perWave: number[];
}

/**
 * Each statement's wave: 1 + the highest wave among the statements that completed before it was
 * sent (1 when none had). A statement sent after another completed may depend on it (its input
 * came from that answer); statements in flight together cannot depend on each other. So the
 * highest wave is the length of the longest such chain: the number of sequential round trips on
 * the request's critical path. A network delay (`latencyMs`) longer than the app's own work
 * between an answer and its next send keeps reads that start together in one wave.
 */
export function assignWaves<S extends { sentAt: number; doneAt: number }>(statements: readonly S[]): Array<S & { wave: number }> {
  const out: Array<S & { wave: number }> = [];
  for (const s of [...statements].sort((a, b) => a.sentAt - b.sentAt)) {
    let wave = 1;
    for (const t of out) if (t.doneAt <= s.sentAt && t.wave >= wave) wave = t.wave + 1;
    out.push({ ...s, wave });
  }
  return out;
}

export function waveReport(statements: readonly Omit<WireStatement, "wave">[]): WaveReport {
  const waved = assignWaves(statements);
  const waves = waved.reduce((max, s) => Math.max(max, s.wave), 0);
  const perWave = Array.from({ length: waves }, (_, i) => waved.filter((s) => s.wave === i + 1).length);
  return { statements: waved, waves, perWave };
}

/**
 * The SQL texts `reads` send, each run alone and in turn (outside a render, `cache()` runs it afresh and no
 * page has started a wave, so nothing waits: `app/_shared/lib/waves.ts`), added to `into`: how a waves test
 * tells the top of the page's statements (wave 1) from the rest.
 */
export async function sqlSentBy(served: Pick<ServedPglite, "record">, reads: ReadonlyArray<() => Promise<unknown>>, into = new Set<string>()): Promise<Set<string>> {
  const log = console.log;
  console.log = () => undefined; // the loaders' per-query timing lines
  try {
    for (const read of reads) for (const s of (await served.record(read)).statements) into.add(s.sql);
  } finally {
    console.log = log;
  }
  return into;
}

/** The report as text: one block per wave, each statement as its connection, its times and its SQL's first `width` characters. */
export function formatWaves(report: WaveReport, { width = 90, callerOf }: { width?: number; callerOf?: (sql: string) => string | null } = {}): string {
  const t0 = report.statements[0]?.sentAt ?? 0;
  const lines = [`${report.waves} wave(s), ${report.statements.length} statement(s), [${report.perWave.join(", ")}] per wave`];
  for (let w = 1; w <= report.waves; w++) {
    lines.push(`  wave ${w}:`);
    for (const s of report.statements.filter((x) => x.wave === w)) {
      const ms = `${(s.sentAt - t0).toFixed(0)}-${(s.doneAt - t0).toFixed(0)} ms`;
      const caller = callerOf?.(s.sql);
      lines.push(`    #${String(s.connection).padEnd(3)} ${ms.padEnd(12)} ${caller ? `${caller}  ` : ""}${s.sql.replace(/\s+/g, " ").trim().slice(0, width)}`);
    }
  }
  return lines.join("\n");
}

/**
 * Who sends each SQL text through `pool` (a node-postgres Pool, `db.$client`): wraps its `query` to
 * keep, per SQL, what `context()` says at the call (e.g. `_render.ts` `renderPath()`: the server
 * components rendering), for `formatWaves({ callerOf })`.
 */
export function traceCallers(pool: { query: (...args: never[]) => unknown }, context: () => string | null): (sql: string) => string | null {
  const callers = new Map<string, Set<string>>();
  const query = pool.query.bind(pool) as (...args: unknown[]) => unknown;
  (pool as { query: unknown }).query = (...args: unknown[]) => {
    const first = args[0] as string | { text?: string } | undefined;
    const text = typeof first === "string" ? first : first?.text;
    if (text) {
      const set = callers.get(text) ?? new Set<string>();
      set.add(context() ?? "?");
      callers.set(text, set);
    }
    return query(...args);
  };
  return (sql) => (callers.has(sql) ? Array.from(callers.get(sql)!).join(" | ") : null);
}

export interface ServedPglite {
  url: string;
  close: () => Promise<void>;
  /** Every open connection dropped at once (the network, a pooler restart); the server keeps accepting. */
  dropAll: () => void;
  /**
   * Runs `work`, waits until the wire is quiet, and returns its result with every statement it sent,
   * in waves. `lateMs`: how far past its round trip the slowest answer came back (PGlite still busy
   * with the wave). Waves are exact while it stays well under `latencyMs`; past that, a statement
   * sent after a late answer may be counted a wave later than it is.
   */
  record: <T>(work: () => Promise<T>) => Promise<{ result: T; lateMs: number } & WaveReport>;
}

export async function serveOverTcp(
  pg: PGlite,
  { latencyMs = 0, latencyFor }: { latencyMs?: number; latencyFor?: (sql: string) => number | undefined } = {},
): Promise<ServedPglite> {
  /** A statement's round trip: `latencyFor(sql)` when it names one, else `latencyMs`. */
  const latencyOf = (sql: string | null) => (sql === null ? undefined : latencyFor?.(sql)) ?? latencyMs;
  const sockets = new Set<Socket>();
  // The session's holder: the socket whose statement or transaction PGlite is in; the rest queue.
  let holder: Socket | null = null;
  const waiting: Array<() => void> = [];
  const acquire = (socket: Socket) => {
    if (holder === null || holder === socket) {
      holder = socket;
      return Promise.resolve();
    }
    return new Promise<void>((go) => waiting.push(() => ((holder = socket), go())));
  };
  const release = (socket: Socket) => {
    if (holder !== socket) return;
    holder = null;
    waiting.shift()?.();
  };

  let recording: Omit<WireStatement, "wave">[] | null = null;
  let lateMs = 0;
  let inFlight = 0;
  let connections = 0;

  const server = createServer((socket) => {
    sockets.add(socket);
    const connection = ++connections;
    let pending = Buffer.alloc(0);
    let chain = Promise.resolve();
    // Before its startup message a connection sends untyped messages (an SSL request, the startup).
    let started = false;
    let inTransaction = false;
    let closed = false;
    // The statement whose messages are arriving: when its first one did, and its SQL.
    let open: { sentAt: number; arrivedAt: number; sql: string | null } | null = null;
    // When the startup message arrived, until the connection's first statement takes it as its send time.
    let connectedAt: number | null = null;
    // With a latency, a statement's answers go back together, `latencyMs` after its first message
    // arrived (or once PGlite is done, if later): the wave's answers land together, as from a database
    // that runs them side by side, though PGlite runs one at a time.
    let outbox: Buffer[] = [];
    const answer = (raw: Uint8Array, due: number | null, done?: () => void) => {
      // A copy now: PGlite answers in a view of its own output buffer, which the next message overwrites.
      const bytes = Buffer.from(raw);
      if (latencyMs <= 0 && !latencyFor) {
        if (bytes.length && socket.writable) socket.write(bytes);
        return done?.();
      }
      outbox.push(bytes);
      if (due === null) return; // more to come: the statement's ReadyForQuery sends it all
      const all = Buffer.concat(outbox);
      outbox = [];
      setTimeout(() => {
        if (all.length && socket.writable) socket.write(all);
        done?.();
      }, Math.max(0, due - performance.now()));
    };
    socket.on("close", () => {
      closed = true;
      sockets.delete(socket);
      if (open) {
        inFlight--;
        open = null;
      }
      // A backend whose client vanished ends its session; PGlite's one session must not stay inside that transaction.
      chain = chain
        .then(async () => {
          if (inTransaction && holder === socket) await pg.exec("rollback");
        })
        .catch(() => undefined)
        .then(() => release(socket));
    });
    socket.on("data", (data) => {
      pending = Buffer.concat([pending, data]);
      for (;;) {
        if (!started && pending.length >= 8 && pending.readInt32BE(4) === SSL_REQUEST) {
          socket.write("N");
          pending = pending.subarray(8);
          continue;
        }
        // The startup message has no type byte; every later message is a type byte, then its length.
        const length = !started ? (pending.length >= 8 ? pending.readInt32BE(0) : 0) : pending.length >= 5 ? 1 + pending.readInt32BE(1) : 0;
        if (!length || pending.length < length) return;
        const message = new Uint8Array(pending.subarray(0, length));
        const startup = !started;
        pending = pending.subarray(length);
        started = true;
        const arrivedAt = performance.now();
        if (startup) connectedAt = arrivedAt;
        else {
          if (open === null) {
            // A connection's first statement went out when the client opened the connection for it.
            open = { sentAt: connectedAt ?? arrivedAt, arrivedAt, sql: null };
            connectedAt = null;
            inFlight++;
          }
          open.sql ??= sqlOf(message);
        }
        const statement = startup ? null : open;
        chain = chain
          .then(async () => {
            if (closed) return;
            await acquire(socket);
            if (closed) return;
            const bytes = await pg.execProtocolRaw(message);
            const status = readyStatus(bytes);
            if (status) inTransaction = status !== "I";
            if (closed) return;
            if (!status) return answer(bytes, null);
            if (!inTransaction) release(socket);
            if (!statement) return answer(bytes, arrivedAt + latencyMs);
            open = null;
            const log = recording;
            const latency = latencyOf(statement.sql);
            answer(bytes, statement.arrivedAt + latency, () => {
              inFlight--;
              const doneAt = performance.now();
              if (!log || statement.sql === null) return;
              log.push({ connection, sql: statement.sql, sentAt: statement.sentAt, doneAt });
              if (latency > 0) lateMs = Math.max(lateMs, doneAt - statement.arrivedAt - latency);
            });
          })
          // A message PGlite could not take: end the connection, as a backend would, instead of stalling it.
          .catch(() => {
            socket.destroy();
          });
      }
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as { port: number };

  /** Resolves once no statement has been in flight for two timer turns (a read nobody awaits included). */
  const quiet = async () => {
    for (let idle = 0; idle < 2; ) {
      await new Promise((r) => setTimeout(r, Math.max(5, latencyMs)));
      idle = inFlight === 0 ? idle + 1 : 0;
    }
  };

  return {
    url: `postgres://postgres@127.0.0.1:${port}/postgres`,
    close: async () => {
      sockets.forEach((s) => s.destroy());
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
    dropAll: () => sockets.forEach((s) => s.destroy()),
    record: async (work) => {
      await quiet();
      const log: Omit<WireStatement, "wave">[] = [];
      recording = log;
      lateMs = 0;
      try {
        const result = await work();
        await quiet();
        return { result, lateMs, ...waveReport(log) };
      } finally {
        recording = null;
      }
    },
  };
}
