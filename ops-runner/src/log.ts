type Meta = Record<string, unknown>;

// PM2 splits a process's stdout/stderr into separate log files (ops-runner-out-*.log /
// ops-runner-error-*.log) based on which STREAM a line is written to, not its JSON
// content — so "error"/"warn" must actually go to stderr, or they're invisible in the
// error log and only ever show up mixed into the (much noisier) out log.
function write(level: "info" | "warn" | "error", msg: string, meta?: Meta): void {
  const line = JSON.stringify({ level, msg, ...meta, ts: new Date().toISOString() }) + "\n";
  if (level === "info") process.stdout.write(line);
  else process.stderr.write(line);
}

export const log = {
  info(msg: string, meta?: Meta): void { write("info", msg, meta); },
  warn(msg: string, meta?: Meta): void { write("warn", msg, meta); },
  error(msg: string, meta?: Meta): void { write("error", msg, meta); },
};

