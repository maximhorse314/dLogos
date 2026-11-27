// ops-runner/src/__tests__/podcastIndexAudio.test.ts
import { mkdtempSync, readdirSync, readFileSync, existsSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { downloadAudio } from "../podcastIndex/transcription/audio";
import { postFile } from "../podcastIndex/transcription/deepgram";
import { JobFailure } from "../podcastIndex/jobs/failure";

let server: Server;
let base = "";
let lastUa = "";

beforeAll(async () => {
  server = createServer((req, res) => {
    lastUa = String(req.headers["user-agent"] ?? "");
    if (req.url === "/ok.mp3") return void (res.writeHead(200, { "content-type": "audio/mpeg; charset=x" }), res.end(Buffer.alloc(5000, 7)));
    if (req.url === "/big.mp3") return void (res.writeHead(200, { "content-type": "audio/mpeg" }), res.end(Buffer.alloc(20_000, 1)));
    if (req.url === "/gone.mp3") return void (res.writeHead(404), res.end());
    if (req.url === "/oops.mp3") return void (res.writeHead(503), res.end());
    if (req.url === "/empty.mp3") return void (res.writeHead(200, { "content-type": "audio/mpeg" }), res.end());
    if (req.url === "/drip.mp3") {
      // Slow but never stalled: a byte trickle that would outlive any idle timeout.
      res.writeHead(200, { "content-type": "audio/mpeg" });
      const timer = setInterval(() => res.write(Buffer.alloc(100, 3)), 20);
      res.on("close", () => clearInterval(timer));
      return;
    }
    if (req.url?.startsWith("/upload")) {
      let n = 0;
      req.on("data", (c: Buffer) => (n += c.length));
      req.on("end", () => {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ received: n, length: req.headers["content-length"], type: req.headers["content-type"], auth: req.headers.authorization }));
      });
      return;
    }
    res.writeHead(500);
    res.end();
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterAll(() => new Promise<void>((r) => (server.closeAllConnections(), server.close(() => r()))));

describe("downloadAudio", () => {
  it("streams to a temp file with the bot User-Agent; cleanup removes it", async () => {
    const audio = await downloadAudio(`${base}/ok.mp3`);
    expect(lastUa).toMatch(/^dLogosIndexer\/1\.0/);
    expect(audio.bytes).toBe(5000);
    expect(audio.contentType).toBe("audio/mpeg");
    expect(readFileSync(audio.path).length).toBe(5000);
    await audio.cleanup();
    expect(existsSync(audio.path)).toBe(false);
  });

  it("a slow-but-flowing download stops at its deadline, retryably, and leaves no file behind", async () => {
    const dir = mkdtempSync(join(tmpdir(), "dlg-test-"));
    const err = await downloadAudio(`${base}/drip.mp3`, { dir, deadlineMs: 300 }).catch((e) => e);
    expect(err).toBeInstanceOf(JobFailure);
    expect(err).toMatchObject({ code: "download_failed", permanent: false });
    expect(readdirSync(dir)).toEqual([]);
  }, 5_000);

  it("a 404 fails permanently with download_failed", async () => {
    const err = await downloadAudio(`${base}/gone.mp3`).catch((e) => e);
    expect(err).toBeInstanceOf(JobFailure);
    expect(err).toMatchObject({ code: "download_failed", permanent: true });
  });

  it("a 503 fails retryably", async () => {
    await expect(downloadAudio(`${base}/oops.mp3`)).rejects.toMatchObject({ code: "download_failed", permanent: false });
  });

  it("over the size cap fails permanently and leaves no file behind", async () => {
    const dir = mkdtempSync(join(tmpdir(), "dlg-cap-"));
    await expect(downloadAudio(`${base}/big.mp3`, { maxBytes: 10_000, dir })).rejects.toMatchObject({ code: "download_failed", permanent: true });
    expect(readdirSync(dir)).toEqual([]);
  });

  it("an empty body is no_audio", async () => {
    const dir = mkdtempSync(join(tmpdir(), "dlg-empty-"));
    await expect(downloadAudio(`${base}/empty.mp3`, { dir })).rejects.toMatchObject({ code: "no_audio", permanent: true });
    expect(readdirSync(dir)).toEqual([]);
  });
});

describe("postFile", () => {
  it("streams the file with Content-Length and the caller's headers", async () => {
    const audio = await downloadAudio(`${base}/ok.mp3`);
    const res = await postFile(`${base}/upload?model=x`, audio, { Authorization: "Token k" }, { timeoutMs: 5_000 });
    await audio.cleanup();
    expect(res.status).toBe(200);
    expect(JSON.parse(res.body)).toEqual({ received: 5000, length: "5000", type: "audio/mpeg", auth: "Token k" });
  });
});
