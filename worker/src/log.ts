type Meta = Record<string, unknown>;

function write(level: "info" | "warn" | "error", msg: string, meta?: Meta): void {
  process.stdout.write(
    JSON.stringify({ level, msg, ...meta, ts: new Date().toISOString() }) + "\n"
  );
}

export const log = {
  info(msg: string, meta?: Meta): void { write("info", msg, meta); },
  warn(msg: string, meta?: Meta): void { write("warn", msg, meta); },
  error(msg: string, meta?: Meta): void { write("error", msg, meta); },
};
