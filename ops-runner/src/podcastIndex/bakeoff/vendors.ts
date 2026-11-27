// ops-runner/src/podcastIndex/bakeoff/vendors.ts
// Minimal vendor adapters for the P0 bake-off only (P2 builds the production
// client for whichever vendor wins). Model ids are flags because vendors rename
// them; Step 7 verifies every adapter on one short clip before the full run.
import type { Utterance } from "./score";

export interface VendorResult {
  vendor: string;
  text: string;
  utterances: Utterance[];
  elapsedMs: number;
}

export async function deepgram(audio: Buffer, opts: { apiKey: string; keyterms: string[] }): Promise<VendorResult> {
  const params = new URLSearchParams({ model: "nova-3", diarize: "true", smart_format: "true", paragraphs: "true", utterances: "true" });
  for (const k of opts.keyterms) params.append("keyterm", k);
  const t0 = Date.now();
  const res = await fetch(`https://api.deepgram.com/v1/listen?${params}`, {
    method: "POST",
    headers: { Authorization: `Token ${opts.apiKey}`, "Content-Type": "audio/mpeg" },
    body: new Uint8Array(audio),
  });
  if (!res.ok) throw new Error(`deepgram HTTP ${res.status}`);
  const json = (await res.json()) as {
    results?: { utterances?: Array<{ speaker: number; start: number; end: number; transcript: string }>; channels?: Array<{ alternatives?: Array<{ transcript?: string }> }> };
  };
  return {
    vendor: opts.keyterms.length ? "deepgram+keyterms" : "deepgram",
    text: json.results?.channels?.[0]?.alternatives?.[0]?.transcript ?? "",
    utterances: (json.results?.utterances ?? []).map((u) => ({ speaker: `S${u.speaker}`, start: u.start, end: u.end, text: u.transcript })),
    elapsedMs: Date.now() - t0,
  };
}

export async function assemblyai(audio: Buffer, opts: { apiKey: string; model: string; keyterms: string[] }): Promise<VendorResult> {
  const t0 = Date.now();
  const up = await fetch("https://api.assemblyai.com/v2/upload", { method: "POST", headers: { authorization: opts.apiKey }, body: new Uint8Array(audio) });
  if (!up.ok) throw new Error(`assemblyai upload HTTP ${up.status}`);
  const { upload_url } = (await up.json()) as { upload_url: string };
  const create = await fetch("https://api.assemblyai.com/v2/transcript", {
    method: "POST",
    headers: { authorization: opts.apiKey, "content-type": "application/json" },
    body: JSON.stringify({ audio_url: upload_url, speaker_labels: true, speech_model: opts.model, keyterms_prompt: opts.keyterms }),
  });
  if (!create.ok) throw new Error(`assemblyai create HTTP ${create.status}: ${(await create.text()).slice(0, 200)}`);
  const { id } = (await create.json()) as { id: string };
  for (;;) {
    await new Promise((r) => setTimeout(r, 3000));
    const poll = await fetch(`https://api.assemblyai.com/v2/transcript/${id}`, { headers: { authorization: opts.apiKey } });
    const json = (await poll.json()) as { status: string; text?: string; error?: string; utterances?: Array<{ speaker: string; start: number; end: number; text: string }> };
    if (json.status === "error") throw new Error(`assemblyai: ${json.error ?? "error"}`);
    if (json.status === "completed") {
      return {
        vendor: `assemblyai:${opts.model}`,
        text: json.text ?? "",
        utterances: (json.utterances ?? []).map((u) => ({ speaker: u.speaker, start: u.start / 1000, end: u.end / 1000, text: u.text })),
        elapsedMs: Date.now() - t0,
      };
    }
  }
}

export async function elevenlabs(audio: Buffer, opts: { apiKey: string; model: string }): Promise<VendorResult> {
  const t0 = Date.now();
  const form = new FormData();
  form.append("model_id", opts.model);
  form.append("diarize", "true");
  form.append("file", new Blob([new Uint8Array(audio)], { type: "audio/mpeg" }), "audio.mp3");
  const res = await fetch("https://api.elevenlabs.io/v1/speech-to-text", { method: "POST", headers: { "xi-api-key": opts.apiKey }, body: form });
  if (!res.ok) throw new Error(`elevenlabs HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const json = (await res.json()) as { text?: string; words?: Array<{ text: string; start: number; end: number; speaker_id?: string; type?: string }> };
  const utterances: Utterance[] = [];
  for (const w of json.words ?? []) {
    if (w.type && w.type !== "word") continue;
    const speaker = w.speaker_id ?? "unknown";
    const last = utterances[utterances.length - 1];
    if (last && last.speaker === speaker) {
      last.end = w.end;
      last.text += ` ${w.text}`;
    } else {
      utterances.push({ speaker, start: w.start, end: w.end, text: w.text });
    }
  }
  return { vendor: `elevenlabs:${opts.model}`, text: json.text ?? "", utterances, elapsedMs: Date.now() - t0 };
}
