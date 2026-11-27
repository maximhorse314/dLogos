// Boots the dLogos Next app in DEMO_MODE (zero backend, in-memory fixtures) so the
// profiler is deterministic and needs no creds. Prod build (next start) is the default
// because dev-mode perf (unminified, React dev checks, HMR) is NOT representative.

import { spawn } from "node:child_process";
import http from "node:http";

const DEMO_ENV = {
  DEMO_MODE: "1",
  NEXT_PUBLIC_DEMO_MODE: "1",
  DLOGOS_USER_COOKIE_SECRET: "profiler-demo-cookie-secret-0123456789",
  NEXT_PUBLIC_SUPABASE_URL: "https://demo.invalid",
};

function run(cmd, args, opts) {
  return new Promise((resolve, reject) => {
    const c = spawn(cmd, args, { stdio: "inherit", shell: true, ...opts });
    c.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`${cmd} exited ${code}`))));
    c.on("error", reject);
  });
}

function waitForPort(port, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve, reject) => {
    const tick = () => {
      const req = http.get({ host: "127.0.0.1", port, path: "/", timeout: 3000 }, (res) => {
        res.destroy();
        resolve();
      });
      req.on("error", () => (Date.now() > deadline ? reject(new Error("server never came up")) : setTimeout(tick, 1000)));
      req.on("timeout", () => { req.destroy(); Date.now() > deadline ? reject(new Error("timeout")) : setTimeout(tick, 1000); });
    };
    tick();
  });
}

export async function startDemoServer({ cwd, port, build, dev }) {
  const env = { ...process.env, ...DEMO_ENV, PORT: String(port) };

  if (build) {
    console.log("[server] next build (DEMO_MODE, build-time flags baked in)...");
    await run("npx", ["next", "build"], { cwd, env });
  }

  const startArgs = dev ? ["next", "dev", "-p", String(port)] : ["next", "start", "-p", String(port)];
  console.log(`[server] starting: npx ${startArgs.join(" ")}`);
  const child = spawn("npx", startArgs, { cwd, env, shell: true, stdio: "ignore" });

  await waitForPort(port, 120000);
  console.log(`[server] up on http://localhost:${port}`);

  return {
    baseUrl: `http://localhost:${port}`,
    async stop() {
      if (process.platform === "win32") {
        // next spawns a child process tree; /T kills the whole tree.
        await new Promise((r) => spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], { shell: true }).on("exit", r));
      } else {
        try { process.kill(-child.pid, "SIGKILL"); } catch { child.kill("SIGKILL"); }
      }
    },
  };
}
